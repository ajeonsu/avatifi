/**
 * Shared CSV parse + sheet→Supabase field maps (Phase 3 prep).
 * Used by import-csv-dry-run / import-csv-apply. Keep Japanese headers aligned
 * with 依頼台帳 tab exports and fixtures/preview-seed-csv.
 */
const fs = require('fs');
const path = require('path');

/** @type {Record<string, Record<string, string>>} */
const FIELD_MAPS = {
  deal: {
    商談ID: 'id',
    リード獲得日: 'lead_date',
    お名前: 'name',
    会社名: 'company',
    業種: 'industry',
    連絡手段: 'channel',
    メールアドレス: 'email',
    SNSのURL: 'sns',
    フォロワー数: 'followers',
    経路: 'source',
    経路の詳細: 'source_detail',
    リード獲得者: 'lead_owner',
    アポ獲得者: 'apo_owner',
    アポ獲得日: 'apo_date',
    商談者: 'closer',
    商談予定日: 'meet_plan',
    商談実施日: 'meet_date',
    商談結果: 'result',
    結果の理由: 'reason',
    受注した商材: 'won_service',
    '受注：初期費用（税込）': 'won_init',
    '受注：月額（税込）': 'won_fee',
    受注日: 'won_date',
    '顧客名（台帳）': 'customer',
    段階: 'stage',
    送った文面: 'sent_text',
    返ってきた文面: 'reply_text',
    提案する商材: 'proposal',
    次の連絡日: 'next_date',
    ヒアリングメモ: 'hearing',
    メモ: 'memo',
    結果を変えた日: 'result_date',
    役職: 'title',
    事業内容: 'business',
    '事前課題（参加背景）': 'background',
  },
  cust: {
    顧客名: 'name',
    会社名: 'company',
    読み: 'kana',
    業種: 'industry',
    契約サービス: 'service',
    契約状態: 'state',
    契約日: 'contract',
    担当営業: 'sales',
    CS担当: 'cs',
    紹介した代理店: 'agency',
    流入経路: 'source',
    商談ID: 'deal',
    '初期費用（税込）': 'init',
    '月額（税込）': 'fee',
    メールアドレス: 'email',
    avatar_id: 'avatar',
    voice_id: 'voice_id',
    プランの本数: 'plan',
    声の作り方: 'voice',
    契約の終わり: 'end',
    初期費用の入金日: 'paid',
    プランの種類: 'kind',
    開始日: 'start',
    連絡の手段: 'contact',
    'プラン名（自動）': 'plan_name',
    自動編集の本数: 'auto',
    解約の申し出日: 'notice',
    初期費用の支払い方法: 'init_pay',
    月額の支払い方法: 'fee_pay',
    月額の初回の決済日: 'first_charge',
    定期決済の登録: 'autopay',
    Googleフォーム: 'gform',
    顧客シート: 'csheet',
    顧客サイト: 'csite',
    メニューと料金表: 'materials',
    // 顧客フォルダ URL: keep as unknown until drive_links table
  },
  req: {
    依頼ID: 'id',
    受付日時: 'received',
    顧客名: 'cust',
    型: 'type',
    何の動画か: 'theme',
    担当営業: 'sales',
    状態: 'status',
    誰待ち: 'waiting',
    納品日: 'delivered',
    メモ: 'memo',
    声: 'voice',
    作り方: 'make',
    フォルダ: 'folder',
    状態を変えた日: 'status_date',
    そろった日: 'ready',
    台本OK日: 'ok',
    納品予定: 'due',
    'お客様待ち（営業日）': 'wait_days',
    修正回数: 'revisions',
    期間の何本目: 'count',
    '見込み HeyGen（$）': 'est_usd',
    '見込み ElevenLabs（cr）': 'est_cr',
    '実績 HeyGen（$）': 'act_usd',
    '実績 ElevenLabs（$）': 'act_el',
  },
  pay: {
    キー: 'pay_key',
    顧客名: 'customer',
    区分: 'status',
    予定日: 'due_date',
    入金予定日: 'due_date',
    金額: 'amount',
    '金額（税込）': 'amount',
    方法: 'method',
    支払い方法: 'method',
    入金日: 'paid_at',
    実際の入金日: 'paid_at',
    請求日: 'charge_date',
    変えた入金予定日: 'due_override',
    メモ: 'memo',
  },
  camp: {
    施策ID: 'id',
    施策名: 'name',
    区分: 'kind',
    種類: 'kind',
    日付: 'date',
    開催日: 'date',
    状態: 'state',
    開催の状態: 'state',
    テーマ: 'theme',
    場所: 'place',
    時間: 'time',
    形式: 'format',
    協業者: 'partner',
    講演者: 'speaker',
    PM: 'pm',
    参加費用: 'fee',
    参加者の管理: 'entry',
    参加予定人数: 'planned',
    タイムスケジュール: 'schedule',
    集客用画像: 'image',
    備考: 'memo',
    目標の参加者数: 'goal_people',
    目標のアポ: 'goal_apo',
    目標の契約: 'goal_won',
    目標の金額: 'goal_amount',
    '資料（URL）': 'material',
    '募集バナー（URL）': 'banner',
  },
  agency: {
    代理店名: 'name',
    区分: 'kind',
    状態: 'state',
    担当: 'owner',
    担当者: 'owner',
    連絡先: 'contact',
    メモ: 'memo',
    代理店契約日: 'start',
    終了日: 'end',
    関係: 'relation',
    定例MTG日: 'mtg',
    フィーの決め方: 'fee_rule',
  },
};

const TABLE = {
  deal: 'deals',
  cust: 'customers',
  req: 'requests',
  pay: 'payments',
  camp: 'campaigns',
  agency: 'agencies',
};

const PK = {
  deal: 'id',
  cust: 'name',
  req: 'id',
  pay: 'pay_key',
  camp: 'id',
  agency: 'name',
};

/** Columns that must map for a useful import (warn if missing). */
const REQUIRED_HEADERS = {
  deal: ['商談ID'],
  cust: ['顧客名'],
  req: ['依頼ID'],
  pay: ['キー'],
  camp: ['施策ID'],
  agency: ['代理店名'],
};

const FILE_ALIASES = {
  deal: ['商談.csv', 'deals.csv', 'deal.csv'],
  cust: ['顧客.csv', 'customers.csv', 'cust.csv'],
  req: ['依頼.csv', 'requests.csv', 'req.csv'],
  pay: ['入金.csv', 'payments.csv', 'pay.csv'],
  camp: ['施策.csv', 'campaigns.csv', 'camp.csv'],
  agency: ['代理店.csv', 'agencies.csv', 'agency.csv'],
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let i = 0;
  let inQ = false;
  const s = String(text).replace(/^\uFEFF/, '');
  while (i < s.length) {
    const c = s[i];
    if (inQ) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"';
        i += 2;
        continue;
      }
      if (c === '"') {
        inQ = false;
        i += 1;
        continue;
      }
      cell += c;
      i += 1;
      continue;
    }
    if (c === '"') {
      inQ = true;
      i += 1;
      continue;
    }
    if (c === ',') {
      row.push(cell);
      cell = '';
      i += 1;
      continue;
    }
    if (c === '\n' || (c === '\r' && s[i + 1] === '\n')) {
      row.push(cell);
      cell = '';
      if (row.some((x) => String(x).trim() !== '')) rows.push(row);
      row = [];
      i += c === '\r' ? 2 : 1;
      continue;
    }
    if (c === '\r') {
      row.push(cell);
      cell = '';
      if (row.some((x) => String(x).trim() !== '')) rows.push(row);
      row = [];
      i += 1;
      continue;
    }
    cell += c;
    i += 1;
  }
  row.push(cell);
  if (row.some((x) => String(x).trim() !== '')) rows.push(row);
  return rows;
}

function findInFolder(dir, entity) {
  for (const n of FILE_ALIASES[entity] || []) {
    const p = path.join(dir, n);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/** Columns that should land as Postgres date / numeric (rest stay text). */
const COLUMN_KIND = {
  deal: {
    lead_date: 'date',
    apo_date: 'date',
    meet_plan: 'date',
    meet_date: 'date',
    won_date: 'date',
    next_date: 'date',
    followers: 'number',
    won_init: 'number',
    won_fee: 'number',
  },
  cust: {
    contract: 'date',
    end: 'date',
    notice: 'date',
    start: 'date',
    paid: 'date',
    first_charge: 'date',
    init: 'number',
    fee: 'number',
    plan: 'number',
    auto: 'number',
  },
  req: {
    // request sheet datetimes are text in schema — normalize to readable ISO-ish text
    received: 'datetimeText',
    delivered: 'datetimeText',
    status_date: 'date',
    ready: 'date',
    ok: 'date',
    due: 'date',
    est_usd: 'numberText',
    est_cr: 'numberText',
    act_usd: 'numberText',
    act_el: 'numberText',
    revisions: 'numberText',
    count: 'numberText',
    wait_days: 'numberText',
  },
  pay: {
    due_date: 'date',
    paid_at: 'date',
    charge_date: 'date',
    due_override: 'date',
    amount: 'number',
  },
  camp: {
    date: 'date',
    goal_people: 'number',
    goal_apo: 'number',
    goal_won: 'number',
    goal_amount: 'number',
  },
  agency: {
    start: 'date',
    end: 'date',
    mtg: 'date',
  },
};

function toDateYmd(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  // 2026-11-04 00:00:00 / 2026/11/04 / 2026-11-04T00:00:00
  const m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
  if (!m) return null;
  const y = m[1];
  const mo = String(m[2]).padStart(2, '0');
  const d = String(m[3]).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function toNumber(raw) {
  const s = String(raw || '').trim().replace(/,/g, '');
  if (!s) return null;
  if (/^(true|false)$/i.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return n;
}

function normalizeCell(entity, key, raw) {
  const kind = (COLUMN_KIND[entity] || {})[key] || 'text';
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return { ok: true, value: undefined };

  if (kind === 'date') {
    const d = toDateYmd(s);
    if (!d) return { ok: false, value: s, warning: `bad date ${key}=${s}` };
    return { ok: true, value: d };
  }
  if (kind === 'datetimeText') {
    const d = toDateYmd(s);
    // keep time if present
    const tm = s.match(/\b(\d{2}:\d{2}:\d{2})/);
    if (d && tm) return { ok: true, value: `${d} ${tm[1]}` };
    if (d) return { ok: true, value: d };
    return { ok: true, value: s };
  }
  if (kind === 'number') {
    const n = toNumber(s);
    if (n == null) return { ok: false, value: s, warning: `bad number ${key}=${s}` };
    return { ok: true, value: n };
  }
  if (kind === 'numberText') {
    const n = toNumber(s);
    if (n == null) return { ok: true, value: s };
    return { ok: true, value: String(n) };
  }
  return { ok: true, value: s };
}

function mapFile(file, entity) {
  const map = FIELD_MAPS[entity];
  if (!map) throw new Error('Unknown entity: ' + entity + ' (deal|cust|req|pay|camp|agency)');
  const text = fs.readFileSync(file, 'utf8');
  const grid = parseCsv(text);
  if (!grid.length) throw new Error('Empty CSV: ' + file);
  const headers = grid[0].map((h) => String(h).trim());
  const mapped = headers.map((h) => map[h] || null);
  const unknownHeaders = headers.filter((h, i) => h && !mapped[i]);
  const missingRequired = (REQUIRED_HEADERS[entity] || []).filter((h) => !headers.includes(h));
  const pk = PK[entity];
  const warnings = [];
  const rows = grid
    .slice(1)
    .map((r, rowIdx) => {
      const o = {};
      headers.forEach((h, i) => {
        const k = mapped[i];
        if (!k) return;
        // First mapped header wins if sheet has duplicate column titles
        if (Object.prototype.hasOwnProperty.call(o, k)) return;
        const raw = r[i] == null ? '' : String(r[i]).trim();
        if (raw === '') return;
        const norm = normalizeCell(entity, k, raw);
        if (!norm.ok) {
          warnings.push({ row: rowIdx + 2, field: k, raw, warning: norm.warning });
          return;
        }
        if (norm.value !== undefined) o[k] = norm.value;
      });
      return o;
    })
    .filter((o) => o[pk]);
  const skippedNoPk = Math.max(0, grid.length - 1 - rows.length);

  return {
    file: path.resolve(file),
    entity,
    table: TABLE[entity],
    pk,
    headers,
    rows,
    unknownHeaders,
    missingRequired,
    mappedColumns: mapped.filter(Boolean).length,
    skippedNoPk,
    warnings: warnings.slice(0, 50),
    warningCount: warnings.length,
    sample: rows.slice(0, 3),
  };
}

function discoverJobs(target) {
  const jobs = [];
  const st = fs.statSync(target);
  if (st.isDirectory()) {
    for (const entity of Object.keys(FILE_ALIASES)) {
      const f = findInFolder(target, entity);
      if (f) jobs.push(mapFile(f, entity));
    }
    return jobs;
  }
  return null;
}

module.exports = {
  FIELD_MAPS,
  TABLE,
  PK,
  FILE_ALIASES,
  REQUIRED_HEADERS,
  COLUMN_KIND,
  parseCsv,
  findInFolder,
  mapFile,
  discoverJobs,
  normalizeCell,
  toDateYmd,
  toNumber,
};
