/**
 * Claude webhook core — mirrors 依頼台帳.gs apiHandle_ / doPost token gate.
 * Wired to Supabase requests when CRM_CLAUDE_API_TOKEN (+ Supabase) is set.
 * putFile stays deferred until Drive hybrid IDs are available.
 */
const sb = require('../supabaseClient');
const {
  CLAUDE_STATUSES,
  CLAUDE_API_FOLDERS,
  loadFeatureFlags,
  claudeToken,
  integrationEnvStatus,
} = require('../featureFlags');

function todayYmd() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function sameText(a, b) {
  return String(a || '') === String(b || '');
}

function rowPublic(r) {
  if (!r) return null;
  return {
    id: r.id,
    customer: r.cust,
    type: r.type,
    theme: r.theme,
    status: r.status,
    waiting: r.waiting,
    due: r.due,
    voice: r.voice,
  };
}

async function findRequest(id) {
  const want = String(id || '').trim();
  if (!want) throw new Error('依頼IDがありません');
  const rows = await sb.select('requests', `id=eq.${encodeURIComponent(want)}&select=*&limit=1`);
  const hit = Array.isArray(rows) ? rows[0] : null;
  if (!hit) throw new Error('依頼が見つかりません：' + want);
  return hit;
}

async function handleClaudeBody(body, env = process.env) {
  const flags = loadFeatureFlags(env);
  const status = integrationEnvStatus(env);

  if (!flags.hybridClaude) {
    return {
      http: 503,
      payload: { ok: false, error: 'Claude hybrid is disabled (CRM_HYBRID_CLAUDE=0)' },
    };
  }

  const expected = claudeToken(env);
  if (!expected) {
    return {
      http: 503,
      payload: {
        ok: false,
        error: 'Claude API_TOKEN not configured on Vercel yet (set CRM_CLAUDE_API_TOKEN)',
        meta: { ready: false, need: ['CRM_CLAUDE_API_TOKEN'], env: status },
      },
    };
  }

  if (!body || typeof body !== 'object') {
    return { http: 400, payload: { ok: false, error: 'JSON が読めません' } };
  }

  if (!sameText(body.token, expected)) {
    return { http: 401, payload: { ok: false, error: '合言葉が違います' } };
  }

  const action = String(body.action || '').trim();
  if (!action) {
    return { http: 400, payload: { ok: false, error: 'action がありません' } };
  }

  if (!status.supabase) {
    return {
      http: 503,
      payload: {
        ok: false,
        error: 'Supabase not configured',
        meta: { action, env: status },
      },
    };
  }

  try {
    const value = await dispatchAction(action, body);
    return { http: 200, payload: Object.assign({ ok: true }, value) };
  } catch (err) {
    return { http: 400, payload: { ok: false, error: err.message || String(err) } };
  }
}

async function dispatchAction(action, body) {
  switch (action) {
    case 'ping': {
      const rows = await sb.select('requests', 'select=id&limit=10000');
      const n = Array.isArray(rows) ? rows.length : 0;
      return { name: 'avatifi-supabase', requests: n };
    }
    case 'list': {
      let q = 'select=*&limit=5000';
      const want = body.status == null ? [] : [].concat(body.status).map((s) => String(s).trim()).filter(Boolean);
      if (want.length === 1) q = `status=eq.${encodeURIComponent(want[0])}&select=*&limit=5000`;
      let rows = await sb.select('requests', q);
      if (!Array.isArray(rows)) rows = [];
      if (!body.all) rows = rows.filter((r) => String(r.waiting || '').trim() !== '完了');
      if (want.length > 1) rows = rows.filter((r) => want.includes(String(r.status || '').trim()));
      return { requests: rows.map(rowPublic) };
    }
    case 'get': {
      const hit = await findRequest(body.id);
      let customer = null;
      if (hit.cust) {
        const custs = await sb.select(
          'customers',
          `name=eq.${encodeURIComponent(String(hit.cust).trim())}&select=*&limit=1`,
        );
        customer = Array.isArray(custs) && custs[0] ? custs[0] : null;
      }
      return {
        id: hit.id,
        request: hit,
        customer,
        folders: hit.folder ? { url: hit.folder } : {},
        requestText: '',
        meta: {
          note: 'Drive folder listing / 依頼内容.txt needs hybrid Drive (ROOT_FOLDER_ID)',
        },
      };
    }
    case 'setCustomerIds': {
      const name = String(body.customer || '').trim();
      if (!name) throw new Error('顧客名がありません');
      const rows = await sb.select('customers', `name=eq.${encodeURIComponent(name)}&select=*&limit=1`);
      const hit = Array.isArray(rows) ? rows[0] : null;
      if (!hit) throw new Error('顧客「' + name + '」が顧客シートにありません');
      const out = { customer: name };
      const patch = { updated_at: new Date().toISOString(), updated_by: 'claude' };
      for (const key of ['avatar_id', 'voice_id']) {
        if (body[key] == null || String(body[key]).trim() === '') continue;
        const value = String(body[key]).trim();
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(value)) throw new Error(key + ' の形が正しくありません：' + value);
        const col = key === 'avatar_id' ? 'avatar' : 'voice_id';
        const now = String(hit[col] || '').trim();
        if (now && now !== value && body.overwrite !== true) {
          throw new Error(key + ' はもう入っています（' + now + '）。書き換えるなら overwrite');
        }
        patch[col] = value;
        out[key] = { before: now, after: value };
      }
      await sb.update('customers', `name=eq.${encodeURIComponent(name)}`, patch);
      return out;
    }
    case 'setStatus': {
      const to = String(body.status || '').trim();
      if (CLAUDE_STATUSES.indexOf(to) < 0) {
        throw new Error('窓口から変えられる状態は ' + CLAUDE_STATUSES.join('・') + ' だけ（「' + to + '」は台帳で手で変える）');
      }
      const hit = await findRequest(body.id);
      const before = String(hit.status || '').trim();
      const patch = {
        status: to,
        status_date: todayYmd(),
        updated_at: new Date().toISOString(),
        updated_by: 'claude',
      };
      if (body.memo) {
        const line = `${todayYmd()} ${String(body.memo)}`;
        patch.memo = hit.memo ? `${hit.memo}\n${line}` : line;
      }
      await sb.update('requests', `id=eq.${encodeURIComponent(hit.id)}`, patch);
      return { id: hit.id, before, status: to };
    }
    case 'memo': {
      if (!String(body.text || '').trim()) throw new Error('メモが空です');
      const hit = await findRequest(body.id);
      const line = `${todayYmd()} ${String(body.text).trim()}`;
      await sb.update('requests', `id=eq.${encodeURIComponent(hit.id)}`, {
        memo: hit.memo ? `${hit.memo}\n${line}` : line,
        updated_at: new Date().toISOString(),
        updated_by: 'claude',
      });
      return { id: hit.id };
    }
    case 'setEstimate': {
      const hit = await findRequest(body.id);
      const patch = {
        updated_at: new Date().toISOString(),
        updated_by: 'claude',
      };
      if (body.usd != null) patch.est_usd = String(body.usd);
      if (body.cr != null) patch.est_cr = String(body.cr);
      await sb.update('requests', `id=eq.${encodeURIComponent(hit.id)}`, patch);
      return { id: hit.id };
    }
    case 'putFile': {
      const sub = String(body.folder || '');
      if (CLAUDE_API_FOLDERS.indexOf(sub) < 0) {
        throw new Error('置けるのは ' + CLAUDE_API_FOLDERS.join('・') + ' だけ');
      }
      // ROOT_FOLDER_ID is known; upload still needs Drive API credentials (keep on GAS for v1).
      const err = new Error(
        'putFile は Drive API 未接続です（ROOT_FOLDER_ID は設定済み。v1 は GAS 側 putFile を継続）',
      );
      err.code = 'DRIVE_API_PENDING';
      throw err;
    }
    default:
      throw new Error('知らない action です：' + action);
  }
}

module.exports = {
  handleClaudeBody,
  CLAUDE_STATUSES,
  CLAUDE_API_FOLDERS,
};
