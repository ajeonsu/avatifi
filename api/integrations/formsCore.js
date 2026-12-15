/**
 * Forms dual-write apply: GAS onFormSubmit posts the Sheet row → upsert Supabase requests.
 * Recording path: patch memo / optional status 録音待ち→制作中.
 */
const sb = require('../supabaseClient');

const WAITING_BY_STATUS = {
  受付: '制作',
  聞き返し中: 'お客様',
  台本づくり: '制作',
  社内確認待ち: '青柳',
  台本確認待ち: 'お客様',
  録音待ち: 'お客様',
  撮影待ち: 'お客様',
  制作中: '制作',
  納品済み: '完了',
  上限超過: '営業',
  保留: '完了',
  取消: '完了',
};

const REQUEST_COLS = [
  'id',
  'received',
  'cust',
  'type',
  'theme',
  'sales',
  'folder',
  'status',
  'waiting',
  'status_date',
  'ready',
  'ok',
  'due',
  'wait_days',
  'revisions',
  'count',
  'delivered',
  'memo',
  'voice',
  'make',
  'est_usd',
  'est_cr',
  'act_usd',
  'act_el',
];

function str(v) {
  if (v == null) return '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toISOString();
  }
  return String(v).trim();
}

function waitingFor(status) {
  const s = str(status);
  return WAITING_BY_STATUS[s] || '';
}

function normalizeRequestRow(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const col of REQUEST_COLS) {
    if (src[col] != null && str(src[col]) !== '') out[col] = str(src[col]);
  }
  // camelCase aliases from GAS helpers
  const aliases = {
    statusDate: 'status_date',
    waitDays: 'wait_days',
    estUsd: 'est_usd',
    estCr: 'est_cr',
    actUsd: 'act_usd',
    actEl: 'act_el',
  };
  for (const [from, to] of Object.entries(aliases)) {
    if (out[to] == null && src[from] != null && str(src[from]) !== '') out[to] = str(src[from]);
  }
  if (!out.id) return null;
  if (!out.status) out.status = '受付';
  if (!out.waiting) out.waiting = waitingFor(out.status);
  if (out.revisions == null || out.revisions === '') out.revisions = '0';
  out.updated_at = new Date().toISOString();
  out.updated_by = str(src.updated_by) || 'forms-dual-write';
  return out;
}

async function upsertRequest(row) {
  const normalized = normalizeRequestRow(row);
  if (!normalized) {
    return { ok: false, http: 400, error: 'row.id is required' };
  }
  if (!sb.configured()) {
    return { ok: false, http: 503, error: 'Supabase not configured' };
  }
  const data = await sb.rest('requests', {
    method: 'POST',
    query: 'on_conflict=id',
    body: [normalized],
    prefer: 'resolution=merge-duplicates,return=representation',
  });
  const saved = Array.isArray(data) ? data[0] : data;
  return { ok: true, http: 200, applied: true, kind: 'request', id: normalized.id, row: saved };
}

async function applyRecording(body) {
  const id = str(body.requestId || body.id || (body.row && body.row.id));
  if (!id) {
    return { ok: false, http: 400, error: 'recording requires requestId / id' };
  }
  if (!sb.configured()) {
    return { ok: false, http: 503, error: 'Supabase not configured' };
  }
  const rows = await sb.select('requests', `id=eq.${encodeURIComponent(id)}&select=*&limit=1`);
  const hit = Array.isArray(rows) ? rows[0] : null;
  if (!hit) {
    return { ok: false, http: 404, error: '依頼が見つかりません：' + id };
  }
  const today = new Date().toISOString().slice(0, 10);
  const memoLine = str(body.memo) || `${today} 録音が届いた（forms dual-write）`;
  const patch = {
    memo: hit.memo ? `${hit.memo}\n${memoLine}` : memoLine,
    updated_at: new Date().toISOString(),
    updated_by: 'forms-dual-write',
  };
  const advance = body.advanceToProduction !== false && str(hit.status) === '録音待ち';
  if (advance) {
    patch.status = '制作中';
    patch.waiting = waitingFor('制作中');
    patch.status_date = today;
  }
  const updated = await sb.update('requests', `id=eq.${encodeURIComponent(id)}`, patch);
  const saved = Array.isArray(updated) ? updated[0] : updated;
  return {
    ok: true,
    http: 200,
    applied: true,
    kind: 'recording',
    id,
    advanced: !!advance,
    row: saved,
  };
}

/**
 * @param {object} body
 * @returns {Promise<{ok:boolean,http:number,payload:object}>}
 */
async function handleFormsPost(body) {
  const kind = str(body.kind) || 'request';

  if (kind === 'recording') {
    const result = await applyRecording(body);
    if (!result.ok) {
      return { ok: false, http: result.http, payload: { ok: false, error: result.error } };
    }
    return {
      ok: true,
      http: result.http,
      payload: {
        ok: true,
        accepted: true,
        applied: true,
        kind: result.kind,
        id: result.id,
        advanced: result.advanced,
        row: result.row,
      },
    };
  }

  const row = body.row || body.request || null;
  if (!row || typeof row !== 'object') {
    return {
      ok: false,
      http: 400,
      payload: {
        ok: false,
        error: 'request dual-write needs body.row (Sheet values after onFormSubmit)',
        hint: 'GAS should POST { kind:"request", formId, row:{ id, cust, status, ... } }',
      },
    };
  }

  try {
    const result = await upsertRequest(row);
    if (!result.ok) {
      return { ok: false, http: result.http, payload: { ok: false, error: result.error } };
    }
    return {
      ok: true,
      http: result.http,
      payload: {
        ok: true,
        accepted: true,
        applied: true,
        kind: result.kind,
        id: result.id,
        row: result.row,
      },
    };
  } catch (err) {
    return {
      ok: false,
      http: err.status || 500,
      payload: { ok: false, error: err.message || String(err) },
    };
  }
}

module.exports = {
  WAITING_BY_STATUS,
  waitingFor,
  normalizeRequestRow,
  upsertRequest,
  applyRecording,
  handleFormsPost,
};
