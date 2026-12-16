/**
 * Phase 1 Supabase-backed app* handlers (growing subset).
 * Auth: SHA-256 hex of passphrase → app_users.passphrase_hash (GAS crmHash_ parity).
 * Rows mapped camelCase ↔ snake_case for Vue UI.
 */

const crypto = require('crypto');
const sb = require('./supabaseClient');
const { STAGES } = require('./mockStore');
const { rowToCamel, rowsToCamel, patchToSnake, paymentToUi } = require('./fieldMap');
const analytics = require('./analyticsHandlers');
const settings = require('./settingsHandlers');
const { buildAutoTasks } = require('./autoTasks');
const crmDefs = require('./crmDefs');
const paymentSchedule = require('./paymentSchedule');
const contractTerms = require('./contractTerms');
const { linkWonDeal, customerName: dealCustomerName } = require('./linkDealCustomer');

async function safeSelect(table, query) {
  try {
    const rows = await sb.select(table, query);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function loadCoreTables() {
  const [deals, custs, reqs, payRaw, camps, agencies, feeRows, plans] = await Promise.all([
    safeSelect('deals', 'select=*&limit=5000'),
    safeSelect('customers', 'select=*&limit=5000'),
    safeSelect('requests', 'select=*&limit=5000'),
    safeSelect('payments', 'select=*&limit=5000'),
    safeSelect('campaigns', 'select=*&limit=5000'),
    safeSelect('agencies', 'select=*&limit=5000'),
    safeSelect('fee_payouts', 'select=*&limit=5000'),
    safeSelect('revenue_plans', 'select=*&limit=500'),
  ]);
  return {
    deals: rowsToCamel(deals),
    custs: rowsToCamel(custs),
    reqs: rowsToCamel(reqs),
    pays: payRaw.map(paymentToUi),
    camps: rowsToCamel(camps),
    agencies: rowsToCamel(agencies),
    feeRows,
    plans,
  };
}

function sha256Hex(s) {
  return crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
}

async function authByPassphrase(passphrase) {
  const k = String(passphrase || '').trim();
  if (k.length < 20) throw new Error('合言葉がありません。青柳さんから届いた専用のリンクから開いてください');
  const hash = sha256Hex(k);
  const rows = await sb.select(
    'app_users',
    `passphrase_hash=eq.${encodeURIComponent(hash)}&active=eq.true&select=id,name,roles,active&limit=1`
  );
  const user = Array.isArray(rows) ? rows[0] : null;
  if (!user) throw new Error('合言葉が違います（作り直したときは、新しいリンクから開き直してください）');
  const roles = Array.isArray(user.roles) ? user.roles : [];
  const prodOnly = roles.length > 0 && roles.every((r) => r === '制作');
  return {
    id: user.id,
    name: user.name,
    roles,
    admin: roles.indexOf('管理') >= 0,
    prodOnly,
    active: !!user.active,
  };
}

function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ymNow() {
  return todayYmd().slice(0, 7);
}

const BOOT_LISTS = {
  連絡手段: ['メール', 'LINE', '電話'],
  経路: ['紹介', '施策', '名刺', 'その他'],
  サービス: ['アバター', '自動編集'],
  商談結果: ['見込みA', '見込みB', '見込みC', '申込書送付(受注)', '失注', '商談対象外（無効商談）'],
};

const BOOT_CATS = {
  見込みA: '見込み',
  見込みB: '見込み',
  見込みC: '見込み',
  '申込書送付(受注)': '受注',
  失注: '失注',
  '商談対象外（無効商談）': '無効',
};

const BOOT_FIELDS = {
  deal: [
    ['id', '商談ID'],
    ['leadDate', 'リード獲得日'],
    ['name', 'お名前'],
    ['company', '会社名'],
    ['stage', '段階'],
  ],
  camp: [['id', '施策ID'], ['name', '施策名']],
  agency: [['name', '代理店名']],
  cust: [['name', '顧客名'], ['service', '契約サービス']],
  req: [['id', '依頼ID'], ['cust', '顧客名'], ['status', '状態']],
  people: [['id', '参加者ID'], ['name', 'お名前']],
  card: [['id', '名刺ID'], ['name', 'お名前']],
};

const TABLE_OF = {
  deal: { table: 'deals', idKey: 'id' },
  cust: { table: 'customers', idKey: 'name' },
  req: { table: 'requests', idKey: 'id' },
  camp: { table: 'campaigns', idKey: 'id' },
  agency: { table: 'agencies', idKey: 'name' },
  people: { table: 'people', idKey: 'id' },
  card: { table: 'cards', idKey: 'id' },
  task: { table: 'tasks', idKey: 'id' },
};

const ENTITY_LABEL = {
  deal: '商談',
  cust: '顧客',
  req: '依頼',
  camp: '施策',
  agency: '代理店',
  people: '参加者',
  card: '名刺',
  task: 'タスク',
};

function historyTarget(entity, row, id) {
  const r = row || {};
  const name = r.name || r.customer || r.cust || '';
  const key = r.id || id || r.name || '';
  return String((key + (name && name !== key ? ' ' + name : '')).trim() || key || entity);
}

function historyDiffItems(beforeCamel, changes) {
  const items = [];
  const before = beforeCamel || {};
  const ch = changes || {};
  Object.keys(ch).forEach((k) => {
    if (k === 'updatedAt' || k === 'updatedBy') return;
    const after = ch[k] == null ? '' : String(ch[k]);
    const prev = before[k] == null ? '' : String(before[k]);
    if (after === prev) return;
    items.push({ label: k, before: prev, after });
  });
  return items;
}

async function loadRuntimeSettings() {
  const [services, sources, results, prices, costs, sales, options, rules, users, agencies] = await Promise.all([
    settings.getSetting('services', null),
    settings.getSetting('sources', null),
    settings.getSetting('results', null),
    settings.getSetting('prices', null),
    settings.getSetting('costs', null),
    settings.getSetting('sales', null),
    settings.getSetting('options', null),
    safeSelect('payment_rules', 'select=*&order=id.asc&limit=200'),
    safeSelect('app_users', 'select=name,roles,active&order=name.asc&limit=500'),
    safeSelect('agencies', 'select=name&order=name.asc&limit=500'),
  ]);
  const normServices = crmDefs.normalizeServices(services);
  const normSources =
    Array.isArray(sources) && sources.length
      ? sources.map((x) => String(x || '').trim()).filter(Boolean)
      : crmDefs.CRM_DEFAULT_SOURCES.slice();
  const normResults =
    Array.isArray(results) && results.length
      ? results
          .map((r) => ({ name: String(r.name || '').trim(), cat: String(r.cat || '').trim() }))
          .filter((r) => r.name)
      : crmDefs.CRM_DEFAULT_RESULTS.map((x) => Object.assign({}, x));
  const normPrices = Array.isArray(prices) && prices.length ? prices : crmDefs.DEFAULT_PRICES.map((x) => x.slice());
  const normCosts = Array.isArray(costs) && costs.length ? costs : crmDefs.DEFAULT_COSTS.map((x) => x.slice());
  const normSales = Array.isArray(sales)
    ? sales
        .map((s) =>
          Array.isArray(s)
            ? { name: String(s[0] || '').trim(), link: String(s[1] || '') }
            : { name: String((s && s.name) || '').trim(), link: String((s && s.link) || '') }
        )
        .filter((s) => s.name)
    : [];
  const opts = options && typeof options === 'object' ? options : {};
  return {
    services: normServices,
    sources: normSources,
    results: normResults,
    prices: normPrices,
    costs: normCosts,
    sales: normSales,
    options: opts,
    rules,
    users,
    agencies,
  };
}

async function appBoot(user) {
  const rs = await loadRuntimeSettings();
  const lists = {};
  Object.keys(crmDefs.CRM_FIXED_LISTS).forEach((k) => {
    lists[k] = crmDefs.CRM_FIXED_LISTS[k].slice();
  });
  lists['サービス'] = rs.services.map((s) => s.name);
  lists['経路'] = rs.sources.slice();
  lists['商談結果'] = rs.results.map((r) => r.name);
  const methods = [];
  rs.rules.forEach((r) => {
    const m = String(r.method || '').trim();
    if (m && methods.indexOf(m) < 0) methods.push(m);
  });
  lists['支払い方法'] = methods.concat(['なし']);
  lists['プランの本数'] = crmDefs.PLAN_CHOICES.slice();
  lists['契約状態'] = crmDefs.CONTRACT_STATES.slice();
  lists['声の作り方'] = crmDefs.VOICE_OPTIONS.slice();
  lists['プランの種類'] = crmDefs.PLAN_KINDS.slice();
  lists['連絡の手段'] = crmDefs.CONTACT_CHOICES.slice();
  lists['自動編集の本数'] = crmDefs.AUTO_CHOICES.slice();
  lists['代理店の状態'] = crmDefs.AGENCY_STATES.slice();
  lists['依頼の状態'] = crmDefs.REQ_STATUSES.slice();
  lists['代理店'] = rs.agencies.map((a) => String(a.name || '').trim()).filter(Boolean);

  const people = [];
  const staff = [];
  rs.users.forEach((u) => {
    if (!u || !u.name || !u.active) return;
    const n = String(u.name).trim();
    if (!n || n === 'preview') return;
    if (staff.indexOf(n) < 0) staff.push(n);
    const roles = Array.isArray(u.roles) ? u.roles : [];
    const prodOnly = roles.length > 0 && roles.every((r) => r === '制作');
    if (!prodOnly && people.indexOf(n) < 0) people.push(n);
  });
  rs.sales.forEach((s) => {
    if (people.indexOf(s.name) < 0) people.push(s.name);
    if (staff.indexOf(s.name) < 0) staff.push(s.name);
  });
  if (!people.length && user && user.name) people.push(user.name);
  lists['人'] = people;
  lists['社内'] = staff;

  const cats = {};
  rs.results.forEach((r) => {
    cats[r.name] = r.cat;
  });

  const costVal = (idx, def) => {
    const v = rs.costs[idx] && rs.costs[idx][1] !== '' && rs.costs[idx][1] != null ? Number(rs.costs[idx][1]) : def;
    return Number.isNaN(v) ? def : v;
  };
  const salesHit = rs.sales.find((s) => s.name === user.name);
  const formLink =
    (salesHit && salesHit.link) ||
    (rs.sales[0] && rs.sales[0].link) ||
    (process.env.CRM_FORM_ID ? `https://docs.google.com/forms/d/${process.env.CRM_FORM_ID}/viewform` : '');
  const ledgerUrl = process.env.CRM_SPREADSHEET_ID
    ? `https://docs.google.com/spreadsheets/d/${process.env.CRM_SPREADSHEET_ID}/edit`
    : '';

  return {
    user: {
      name: user.name,
      roles: user.roles,
      admin: user.admin,
      prodOnly: user.prodOnly,
    },
    lists,
    stages: crmDefs.CRM_STAGES,
    cats,
    fields: {
      deal: crmDefs.CRM_DEAL_FIELDS,
      camp: crmDefs.CRM_CAMP_FIELDS,
      agency: crmDefs.CRM_AGENCY_FIELDS,
      cust: crmDefs.CRM_CUST_FIELDS,
      req: crmDefs.CRM_REQ_FIELDS,
      people: crmDefs.CRM_PEOPLE_FIELDS,
      card: crmDefs.CRM_CARD_FIELDS,
    },
    today: todayYmd(),
    formLink,
    ledgerUrl,
    options: {
      kpiMonths: Number(rs.options.kpiMonths) || 3,
      recordStart: String(rs.options.recordStart || '2026-11').slice(0, 7),
      idleWarn: costVal(2, 7),
      idleLate: costVal(3, 14),
    },
    meta: { backend: 'supabase', project: 'qxzftftbvgysgzhqgfoz' },
  };
}

async function appList(user, entity) {
  const e = String(entity || '').trim();
  if (user.prodOnly && e !== 'req') {
    throw new Error(`${user.name}さんは「制作」の役割なので、制作（依頼・月の本数・フォームの回答）だけが見られます`);
  }
  const meta = TABLE_OF[e];
  if (!meta) throw new Error('知らない一覧です：' + e);
  const rows = await sb.select(meta.table, 'select=*&limit=5000');
  return rowsToCamel(Array.isArray(rows) ? rows : []);
}

function ymdPlus(ymd, days) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function monthBounds(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  const from = `${y}-${String(m).padStart(2, '0')}-01`;
  const last = new Date(y, m, 0).getDate();
  const to = `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
  return { from, to, y, m };
}

function inRange(d, from, to) {
  return !!d && String(d) >= from && String(d) <= to;
}

function metric(actual, target) {
  const t = target === '' || target == null || Number.isNaN(Number(target)) ? '' : Number(target);
  return {
    actual: actual || 0,
    target: t,
    reach: t ? (actual || 0) / t : '',
    due: '',
    pace: '',
    fromRoutes: false,
  };
}

async function loadKpiTargets(ym) {
  try {
    const rows = await sb.select(
      'kpi_targets',
      `ym=eq.${encodeURIComponent(ym)}&select=*&order=id.asc&limit=500`
    );
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function appHome(user, mineOnly) {
  const today = todayYmd();
  const tomorrow = ymdPlus(today, 1);
  const mine = mineOnly !== false;
  const me = (n) => !mine || n === user.name;

  const core = await loadCoreTables();
  const deals = core.deals;
  const custs = core.custs;
  const reqs = core.reqs;
  const pays = core.pays;

  const pick = (list, n) => list.slice(0, n || 50);
  const lists = {
    meetToday: pick(
      deals
        .filter((d) => (d.meetPlan === today || d.meetPlan === tomorrow) && !d.meetDate && me(d.closer || d.apoOwner))
        .sort((a, b) => String(a.meetPlan).localeCompare(String(b.meetPlan)))
    ),
    noResult: pick(
      deals
        .filter((d) => d.meetPlan && d.meetPlan < today && !d.result && me(d.closer || d.apoOwner))
        .sort((a, b) => String(b.meetPlan).localeCompare(String(a.meetPlan)))
    ),
    followUp: pick(
      deals
        .filter((d) => d.stage === '見込み' && d.nextDate && d.nextDate <= today && me(d.closer || d.apoOwner))
        .sort((a, b) => String(a.nextDate).localeCompare(String(b.nextDate)))
    ),
    newLeads: pick(
      deals
        .filter((d) => d.stage === 'リード' && me(d.apoOwner || d.leadOwner))
        .sort((a, b) => String(b.leadDate).localeCompare(String(a.leadDate)))
    ),
    noContract: pick(custs.filter((c) => c.state !== '終了' && !c.contract && me(c.sales))),
    onboarding: pick(
      custs.filter(
        (c) =>
          c.state !== '終了' &&
          me(c.cs || c.sales) &&
          (c.autopay === '未登録' || c.gform === '未共有' || c.gform === '共有済' || (!c.avatar && !c.voiceId))
      )
    ),
    canceling: pick(
      custs
        .filter((c) => c.state === '解約予定' && me(c.cs || c.sales))
        .sort((a, b) => String(a.end).localeCompare(String(b.end)))
        .map((c) => {
          const dates = contractTerms.cancelDisplayDates(c, today);
          return Object.assign({}, c, {
            lastServiceDate: dates.lastServiceDate || c.end || '',
            finalPaymentDate: dates.finalPaymentDate || '',
            noticeDeadline: dates.noticeDeadline || '',
          });
        })
    ),
    latePay: pick(pays.filter((p) => !p.ok && p.date && p.date < today)),
    weekPay: pick(pays.filter((p) => !p.ok && p.date && p.date >= today && p.date <= ymdPlus(today, 7))),
    salesWait: pick(reqs.filter((r) => r.waiting === '営業' && me(r.sales))),
    custWait: pick(reqs.filter((r) => r.waiting === 'お客様' && me(r.sales))),
    me: user.name,
  };

  const ym = ymNow();
  const { from, to } = monthBounds(ym);
  const apo = deals.filter((d) => inRange(d.meetPlan || d.apoDate, from, to)).length;
  const won = deals.filter((d) => inRange(d.wonDate, from, to) || (BOOT_CATS[d.result] === '受注' && inRange(d.resultDate || d.wonDate, from, to))).length;
  const amount = deals
    .filter((d) => BOOT_CATS[d.result] === '受注' && inRange(d.wonDate || d.resultDate, from, to))
    .reduce((s, d) => s + (Number(d.wonInit) || 0) + (Number(d.wonFee) || 0) * 3, 0);

  return {
    lists,
    kpi: { total: { apo, won, amount }, month: ym },
    meta: { backend: 'supabase' },
  };
}

function isWonDeal(deal) {
  if (!deal) return false;
  if (String(deal.stage || '') === '受注') return true;
  const result = String(deal.result || '').trim();
  if (BOOT_CATS[result] === '受注') return true;
  return /受注/.test(result);
}

async function applyWonCustomerLink(user, dealRow) {
  if (!dealRow || !dealRow.id || !isWonDeal(dealRow)) return { row: dealRow, notes: [] };
  const [custsRaw, agenciesRaw, servicesRaw] = await Promise.all([
    safeSelect('customers', 'select=*&limit=5000'),
    safeSelect('agencies', 'select=*&limit=5000'),
    settings.getSetting('services', null),
  ]);
  const linked = await linkWonDeal({
    deal: dealRow,
    user,
    custs: rowsToCamel(custsRaw),
    agencies: rowsToCamel(agenciesRaw),
    servicesRaw,
    insertCustomer: async (patch) => {
      const snake = patchToSnake(patch);
      snake.updated_at = new Date().toISOString();
      snake.updated_by = user.name;
      const rows = await sb.insert('customers', [snake]);
      return rowToCamel(Array.isArray(rows) ? rows[0] : rows);
    },
    updateCustomer: async (name, patch) => {
      const snake = patchToSnake(patch);
      snake.updated_at = new Date().toISOString();
      snake.updated_by = user.name;
      const rows = await sb.update('customers', `name=eq.${encodeURIComponent(name)}`, snake);
      return rowToCamel(Array.isArray(rows) ? rows[0] : rows);
    },
    updateDeal: async (id, patch) => {
      const snake = patchToSnake(patch);
      snake.updated_at = new Date().toISOString();
      snake.updated_by = user.name;
      const rows = await sb.update('deals', `id=eq.${encodeURIComponent(id)}`, snake);
      return rowToCamel(Array.isArray(rows) ? rows[0] : rows);
    },
  });
  let row = dealRow;
  if (linked.dealPatch && Object.keys(linked.dealPatch).length) {
    row = Object.assign({}, dealRow, linked.dealPatch);
  }
  if (linked.customerName) row = Object.assign({}, row, { customer: linked.customerName });
  return { row, notes: linked.notes || [] };
}

async function applyCustCancelNotice(user, before, camel, changes) {
  const ch = changes || {};
  const state = String(camel.state || '').trim();
  const prevState = before ? String(before.state || '').trim() : '';
  const notes = [];
  if (state !== '解約予定') return { row: camel, notes };
  const start = camel.contract || camel.start;
  if (!start) {
    notes.push('解約予定ですが契約日が空のため、契約の終わりを自動計算できません');
    return { row: camel, notes };
  }
  const today = todayYmd();
  const notice = camel.notice || today;
  const end = contractTerms.cancelEndFor(start, notice);
  const patch = {};
  if (!camel.notice) patch.notice = notice;
  if (end) {
    const endYmd = contractTerms.fmtYmd(end);
    if (String(camel.end || '') !== endYmd) patch.end = endYmd;
  }
  if (!Object.keys(patch).length) {
    if (prevState !== '解約予定' || ch.state !== undefined) {
      const dates = contractTerms.cancelDisplayDates(Object.assign({}, camel, patch), today);
      notes.push(
        '解約予定：最終サービス日 ' +
          (dates.lastServiceDate || '（未定）') +
          '／最終支払日 ' +
          (dates.finalPaymentDate || '（未定）')
      );
    }
    return { row: camel, notes };
  }
  const snake = patchToSnake(patch);
  snake.updated_at = new Date().toISOString();
  snake.updated_by = user.name;
  const rows = await sb.update('customers', `name=eq.${encodeURIComponent(camel.name)}`, snake);
  const row = rowToCamel(Array.isArray(rows) ? rows[0] : rows) || Object.assign({}, camel, patch);
  const dates = contractTerms.cancelDisplayDates(row, today);
  notes.push(
    '解約予定：申し出 ' +
      (row.notice || notice) +
      ' → 最終サービス日 ' +
      (dates.lastServiceDate || '（未定）') +
      '／最終支払日 ' +
      (dates.finalPaymentDate || '（未定）')
  );
  return { row, notes };
}

async function appSave(user, entity, id, changes) {
  if (entity === 'task') return appTaskSave(user, id, changes);
  const meta = TABLE_OF[entity];
  if (!meta) throw new Error('保存できない表です：' + entity);
  const label = ENTITY_LABEL[entity] || entity;
  const want = String(id == null ? '' : id).trim();
  const incoming = Object.assign({}, changes || {});
  // Normalize hand-created customer names (様 / 2nd-contract suffix) like GAS crmNewCustomerName_
  if (entity === 'cust' && !want && incoming.name) {
    const raw = String(incoming.name).trim();
    const m = raw.match(/^(.*?)\s*[（(]([^（）()]*)[）)]\s*$/);
    const base = dealCustomerName(m ? m[1] : raw);
    const tail = m ? String(m[2]).normalize('NFKC').replace(/[\s　]/g, '') : '';
    if (base) incoming.name = tail ? base + '（' + tail + '）' : base;
  }
  const patch = patchToSnake(incoming);
  patch.updated_at = new Date().toISOString();
  patch.updated_by = user.name;
  if (entity === 'deal' && !want && !patch.stage) patch.stage = 'リード';
  if (entity === 'deal' && !want && !patch.lead_date) patch.lead_date = todayYmd();
  if (entity === 'cust' && !want && !patch.state) patch.state = '契約中';

  if (want) {
    let before = null;
    try {
      const prev = await sb.select(meta.table, `${meta.idKey}=eq.${encodeURIComponent(want)}&select=*&limit=1`);
      before = Array.isArray(prev) && prev[0] ? rowToCamel(prev[0]) : null;
    } catch {
      before = null;
    }
    const rows = await sb.update(
      meta.table,
      `${meta.idKey}=eq.${encodeURIComponent(want)}`,
      patch
    );
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) throw new Error('見つかりません：' + want);
    let camel = rowToCamel(row);
    const items = historyDiffItems(before, incoming);
    if (items.length) {
      await settings.logHistory(user.name, label + 'を直した', historyTarget(entity, camel, want), items);
    }
    const notes = ['更新（supabase）'];
    if (entity === 'deal' && isWonDeal(camel)) {
      const linked = await applyWonCustomerLink(user, camel);
      camel = linked.row;
      notes.push.apply(notes, linked.notes);
    }
    if (entity === 'cust') {
      const cancel = await applyCustCancelNotice(user, before, camel, incoming);
      camel = cancel.row;
      notes.push.apply(notes, cancel.notes);
    }
    return { row: camel, notes };
  }

  if (meta.idKey === 'id' && !patch.id) {
    const prefix = entity === 'deal' ? 'S' : entity === 'camp' ? 'E' : entity === 'people' ? 'P' : entity === 'card' ? 'N' : 'X';
    const digits = entity === 'camp' ? 4 : 5;
    const existing = await sb.select(meta.table, 'select=id&limit=5000');
    const n = (Array.isArray(existing) ? existing.length : 0) + 1;
    patch.id = prefix + String(n).padStart(digits, '0');
  }
  if (meta.idKey === 'name' && !patch.name) throw new Error('名前がありません');

  const rows = await sb.insert(meta.table, [patch]);
  let camel = rowToCamel(Array.isArray(rows) ? rows[0] : rows);
  await settings.logHistory(
    user.name,
    label + 'を作った',
    historyTarget(entity, camel, camel && camel.id),
    historyDiffItems({}, incoming)
  );
  const notes = ['新規（supabase）'];
  if (entity === 'deal' && isWonDeal(camel)) {
    const linked = await applyWonCustomerLink(user, camel);
    camel = linked.row;
    notes.push.apply(notes, linked.notes);
  }
  if (entity === 'cust') {
    const cancel = await applyCustCancelNotice(user, null, camel, incoming);
    camel = cancel.row;
    notes.push.apply(notes, cancel.notes);
    notes.push('顧客フォルダの自動作成はまだ新CRM側で未接続です（Drive連携待ち）');
  }
  return { row: camel, notes };
}

async function appDelete(user, entity, id) {
  const meta = TABLE_OF[entity];
  if (!meta) throw new Error('消せない表です：' + entity);
  const label = ENTITY_LABEL[entity] || entity;
  const want = String(id == null ? '' : id).trim();
  if (!want) throw new Error('どれを消すかが分かりません');
  let before = null;
  try {
    const prev = await sb.select(meta.table, `${meta.idKey}=eq.${encodeURIComponent(want)}&select=*&limit=1`);
    before = Array.isArray(prev) && prev[0] ? rowToCamel(prev[0]) : null;
  } catch {
    before = null;
  }
  const rows = await sb.del(meta.table, `${meta.idKey}=eq.${encodeURIComponent(want)}`);
  if (!rows || (Array.isArray(rows) && !rows.length)) throw new Error('見つかりません：' + want);
  await settings.logHistory(
    user.name,
    label + 'を消した',
    historyTarget(entity, before, want),
    []
  );
  return { notes: ['削除（supabase）'] };
}

async function appDealMove(user, id, stage, extra) {
  const want = String(id == null ? '' : id).trim();
  if (!want) throw new Error('商談が見つかりません');
  const rows = await sb.select('deals', `id=eq.${encodeURIComponent(want)}&select=*&limit=1`);
  const d = Array.isArray(rows) ? rowToCamel(rows[0]) : null;
  if (!d) throw new Error('商談「' + id + '」が見つかりません');

  let nextStage = stage;
  if (stage === '結果待ち') nextStage = '着座';
  if (stage === '失注・対象外') nextStage = '失注';
  if (STAGES.indexOf(nextStage) < 0) throw new Error('知らない段階です：' + stage);

  const today = todayYmd();
  const ch = { stage: nextStage };
  const x = extra && typeof extra === 'object' ? extra : {};
  const pick = String(x.result || '').trim();
  const cats = BOOT_CATS;

  if (nextStage === 'リード') Object.assign(ch, { result: '', apoDate: '', meetPlan: '', meetDate: '' });
  else if (nextStage === 'アポ') {
    Object.assign(ch, { result: '', meetDate: '' });
    if (!d.apoDate && !d.meetPlan) ch.apoDate = today;
  } else if (nextStage === '着座') {
    Object.assign(ch, {
      result: '',
      meetDate: d.meetDate || (d.meetPlan && d.meetPlan <= today ? d.meetPlan : today),
    });
  } else if (nextStage === '見込み') {
    ch.result = pick && cats[pick] === '見込み' ? pick : d.result && cats[d.result] === '見込み' ? d.result : '見込みB';
    ch.meetDate = d.meetDate || (d.meetPlan && d.meetPlan <= today ? d.meetPlan : today);
  } else if (nextStage === '受注') {
    ch.result = pick && cats[pick] === '受注' ? pick : '申込書送付(受注)';
    ['wonService', 'wonInit', 'wonFee'].forEach((k) => {
      if (x[k] !== undefined && x[k] !== null && String(x[k]).trim() !== '') ch[k] = x[k];
    });
    ch.meetDate = d.meetDate || (d.meetPlan && d.meetPlan <= today ? d.meetPlan : today);
    if (!d.wonDate) ch.wonDate = today;
  } else if (nextStage === '失注' || nextStage === '対象外') {
    if (pick) ch.result = pick;
    else if (!d.result || (cats[d.result] !== '失注' && cats[d.result] !== '無効')) {
      ch.result = nextStage === '対象外' ? '商談対象外（無効商談）' : '失注';
    }
  }
  if (x && typeof x === 'object') {
    for (const [k, v] of Object.entries(x)) {
      if (k === 'result') continue;
      if (v !== undefined) ch[k] = v;
    }
  }
  return appSave(user, 'deal', want, ch);
}

async function appTasks(user) {
  const today = todayYmd();
  const [taskRows, core] = await Promise.all([
    sb.select('tasks', 'select=*&order=due.asc.nullslast&limit=5000'),
    loadCoreTables(),
  ]);
  const manual = rowsToCamel(Array.isArray(taskRows) ? taskRows : [])
    .filter((t) => {
      if (!t.done && !t.doneAt) return true;
      const doneAt = String(t.doneAt || t.done || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(doneAt)) return !t.done;
      const lim = ymdPlus(today, -14);
      return doneAt >= lim;
    })
    .map((t) => Object.assign({}, t, { person: t.person || '（担当なし）', auto: false }));

  const auto = buildAutoTasks({
    deals: core.deals,
    custs: core.custs,
    pays: core.pays,
    reqs: core.reqs,
    camps: core.camps,
    cats: BOOT_CATS,
    today,
  });

  return {
    me: user.name,
    today,
    auto,
    manual,
    meta: { backend: 'supabase', autoCount: auto.length, manualCount: manual.length },
  };
}

async function appTaskSave(user, id, changes) {
  const want = String(id == null ? '' : id).trim();
  const patch = patchToSnake(changes || {});
  patch.updated_at = new Date().toISOString();
  patch.updated_by = user.name;
  if (patch.title !== undefined) patch.title = String(patch.title).trim();
  if (want) {
    let before = null;
    try {
      const prev = await sb.select('tasks', `id=eq.${encodeURIComponent(want)}&select=*&limit=1`);
      before = Array.isArray(prev) && prev[0] ? rowToCamel(prev[0]) : null;
    } catch {
      before = null;
    }
    const rows = await sb.update('tasks', `id=eq.${encodeURIComponent(want)}`, patch);
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) throw new Error('見つかりません：' + want);
    const camel = rowToCamel(row);
    const items = historyDiffItems(before, changes || {});
    const isDoneToggle = Object.prototype.hasOwnProperty.call(changes || {}, 'done') ||
      Object.prototype.hasOwnProperty.call(changes || {}, 'doneAt');
    if (isDoneToggle) {
      const on = !!(camel.done || camel.doneAt);
      await settings.logHistory(
        user.name,
        on ? 'タスクを済みにした' : 'タスクを戻した',
        historyTarget('task', camel, want),
        [{ label: '済み', before: before && (before.done || before.doneAt) ? '済' : '', after: on ? '済' : '' }]
      );
    } else if (items.length) {
      await settings.logHistory(user.name, 'タスクを直した', historyTarget('task', camel, want), items);
    }
    return { row: camel, notes: ['更新（supabase）'] };
  }
  if (!patch.id) {
    const existing = await sb.select('tasks', 'select=id&limit=5000');
    const n = (Array.isArray(existing) ? existing.length : 0) + 1;
    patch.id = 'T' + String(n).padStart(5, '0');
  }
  if (!patch.created_by) patch.created_by = user.name;
  const rows = await sb.insert('tasks', [patch]);
  const camel = rowToCamel(Array.isArray(rows) ? rows[0] : rows);
  await settings.logHistory(
    user.name,
    'タスクを作った',
    historyTarget('task', camel, camel && camel.id),
    historyDiffItems({}, changes || {})
  );
  return { row: camel, notes: ['新規（supabase）'] };
}

async function appTaskDone(user, id, done) {
  const want = String(id == null ? '' : id).trim();
  if (!want) throw new Error('どれを完了にするかが分かりません');
  const mark = done === false || done === '' ? '' : todayYmd();
  return appTaskSave(user, want, { done: mark, doneAt: mark || null });
}

async function appTaskDelete(user, id) {
  return appDelete(user, 'task', id);
}

async function appPayments(_user, fromYm, toYm) {
  const from = String(fromYm || ymNow()).trim();
  const to = String(toYm || from).trim();
  const [custsRaw, payRaw, rulesRaw, holidaysRaw, servicesRaw, pricesRaw, optionsRaw] = await Promise.all([
    safeSelect('customers', 'select=*&limit=5000'),
    safeSelect('payments', 'select=*&limit=5000'),
    safeSelect('payment_rules', 'select=*&order=id.asc&limit=200'),
    safeSelect('holidays', 'select=day&limit=5000'),
    settings.getSetting('services', null),
    settings.getSetting('prices', null),
    settings.getSetting('options', null),
  ]);
  const opts = optionsRaw && typeof optionsRaw === 'object' ? optionsRaw : {};
  return paymentSchedule.computePayments({
    custs: rowsToCamel(custsRaw),
    rulesRaw,
    holidaysRaw,
    payOverrides: payRaw.map(paymentToUi),
    servicesRaw,
    pricesRaw,
    recordStartYm: opts.recordStart || '2026-11',
    fromYm: from,
    toYm: to,
    todayYmd: todayYmd(),
  });
}

function payStatusFromFlags(ok, ng) {
  if (ok === true) return 'ok';
  if (ng === true) return 'ng';
  return 'open';
}

async function findPaymentByKey(payKey) {
  const k = String(payKey || '').trim();
  if (!k) return null;
  const rows = await sb.select(
    'payments',
    `pay_key=eq.${encodeURIComponent(k)}&select=*&limit=1`
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function appPayEdit(user, pay) {
  if (!pay || !String(pay.key || '').trim()) throw new Error('どの入金かが分かりません');
  const key = String(pay.key).trim();
  const hit = await findPaymentByKey(key);
  const ok = pay.ok === true;
  const ng = !ok && pay.ng === true;
  const status = payStatusFromFlags(ok, ng);
  const actual =
    pay.actual != null && String(pay.actual).trim() !== ''
      ? String(pay.actual).trim()
      : ok
        ? todayYmd()
        : null;
  const keepMoved = pay.keepMoved === true;
  let dueOverride = hit ? hit.due_override || null : null;
  if (!keepMoved && pay.moved !== undefined) {
    const m = String(pay.moved || '').trim();
    dueOverride = m === '' ? null : m;
  }
  const patch = {
    customer: pay.customer != null ? String(pay.customer) : hit ? hit.customer : '',
    method: pay.method != null ? String(pay.method) : hit ? hit.method : '',
    amount: pay.amount != null ? Number(pay.amount) : hit ? hit.amount : 0,
    due_date: hit && hit.due_date ? hit.due_date : pay.date || null,
    due_override: dueOverride,
    paid_at: actual,
    status,
    memo: pay.memo === undefined ? (hit ? hit.memo : '') : String(pay.memo || ''),
    updated_at: new Date().toISOString(),
    updated_by: user.name,
  };
  if (hit) {
    await sb.update('payments', `pay_key=eq.${encodeURIComponent(key)}`, patch);
  } else {
    await sb.insert('payments', [
      Object.assign({}, patch, {
        pay_key: key,
        charge_date: pay.date || null,
      }),
    ]);
  }
  const who = String(patch.customer || (hit && hit.customer) || '');
  const what = ok ? '入金を確認した' : ng ? '入金を未確認にした' : '入金を直した';
  await settings.logHistory(user.name, what, (who + ' ' + String((hit && hit.kind) || '')).trim() || key, [
    { label: '状態', before: hit ? String(hit.status || '') : '', after: status },
    { label: '金額', before: hit && hit.amount != null ? String(hit.amount) : '', after: String(patch.amount == null ? '' : patch.amount) },
  ]);
  return {
    ok,
    ng,
    moved: dueOverride ? String(dueOverride).slice(0, 10) : '',
  };
}

async function appPayConfirm(user, pay) {
  const p = Object.assign({}, pay || {});
  delete p.moved;
  return appPayEdit(user, Object.assign(p, { keepMoved: true }));
}

async function appPayAdd(user, pay) {
  const date = String((pay && pay.date) || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('入金予定日を入れてください');
  const amount = Number(pay && pay.amount);
  if (!amount) throw new Error('金額を入れてください');
  const key = 'M' + crypto.randomBytes(6).toString('hex');
  const customer = String((pay && pay.customer) || '');
  const kindRaw = String((pay && pay.kind) || '').trim();
  const kind = kindRaw === '初期費用' || kindRaw === '月額' ? kindRaw : kindRaw || 'スポット';
  const memoBody = String((pay && pay.memo) || '').trim();
  // Encode kind in memo so UI can show it even if payments.kind column is absent
  const memo = memoBody ? '[' + kind + '] ' + memoBody : '[' + kind + ']';
  const row = {
    pay_key: key,
    customer,
    method: String((pay && pay.method) || ''),
    amount,
    charge_date: date,
    due_date: date,
    paid_at: null,
    status: 'open',
    memo,
    updated_at: new Date().toISOString(),
    updated_by: user.name,
  };
  try {
    await sb.insert('payments', [Object.assign({}, row, { kind })]);
  } catch {
    await sb.insert('payments', [row]);
  }
  await settings.logHistory(user.name, '入金を手で足した', customer || key, [
    { label: '区分', before: '', after: kind },
    { label: '金額', before: '', after: String(amount) },
  ]);
  return { key, kind };
}

async function appPayDelete(user, payKey) {
  const k = String(payKey == null ? '' : payKey).trim();
  if (!k || k.charAt(0) !== 'M') {
    throw new Error('消せるのは手で足した入金だけです（契約から出る入金は、顧客の契約・金額を直すと変わります）');
  }
  const hit = await findPaymentByKey(k);
  if (!hit) throw new Error('この入金が見つかりません（ほかの人が消したかもしれません。読み直してください）');
  await sb.del('payments', `pay_key=eq.${encodeURIComponent(k)}`);
  await settings.logHistory(
    user.name,
    '入金を消した',
    String((hit.customer || '') + ' ' + (hit.kind || '')).trim() || k,
    []
  );
  return { ok: true };
}

async function appReqStatus(user, id, status, memo) {
  const want = String(id || '').trim();
  const to = String(status || '').trim();
  if (!want) throw new Error('どの依頼かが分かりません');
  if (!to) throw new Error('状態を入れてください');
  const rows = await sb.select('requests', `id=eq.${encodeURIComponent(want)}&select=*&limit=1`);
  const hit = Array.isArray(rows) ? rows[0] : null;
  if (!hit) throw new Error('依頼が見つかりません：' + want);
  const before = String(hit.status || '').trim();
  const patch = {
    status: to,
    status_date: todayYmd(),
    updated_at: new Date().toISOString(),
    updated_by: user.name,
  };
  if (String(memo || '').trim()) {
    const line = `${todayYmd()} ${user.name}：${String(memo).trim()}`;
    patch.memo = hit.memo ? `${hit.memo}\n${line}` : line;
  }
  const updated = await sb.update('requests', `id=eq.${encodeURIComponent(want)}`, patch);
  const row = rowToCamel(Array.isArray(updated) ? updated[0] : updated);
  if (before !== to) {
    await settings.logHistory(user.name, '依頼の状態を変えた', want, [
      { label: '状態', before, after: to },
    ]);
  }
  return {
    row,
    notes: before === to ? [] : [`状態を「${before || '（空）'}」→「${to}」にした（supabase・台帳自動は未移植）`],
  };
}

async function appReqMemo(user, id, text) {
  const want = String(id || '').trim();
  if (!want) throw new Error('どの依頼かが分かりません');
  if (!String(text || '').trim()) throw new Error('メモが空です');
  const rows = await sb.select('requests', `id=eq.${encodeURIComponent(want)}&select=*&limit=1`);
  const hit = Array.isArray(rows) ? rows[0] : null;
  if (!hit) throw new Error('依頼が見つかりません：' + want);
  const line = `${todayYmd()} ${user.name}：${String(text).trim()}`;
  const updated = await sb.update('requests', `id=eq.${encodeURIComponent(want)}`, {
    memo: hit.memo ? `${hit.memo}\n${line}` : line,
    updated_at: new Date().toISOString(),
    updated_by: user.name,
  });
  await settings.logHistory(user.name, '依頼にメモを足した', want, [
    { label: 'メモ', before: '', after: String(text).trim() },
  ]);
  return { row: rowToCamel(Array.isArray(updated) ? updated[0] : updated) };
}

async function appDealBulk(user, ids, changes) {
  const allow = ['closer', 'apoOwner', 'leadOwner'];
  const ch = {};
  Object.keys(changes || {}).forEach((k) => {
    if (allow.indexOf(k) >= 0) ch[k] = String(changes[k] == null ? '' : changes[k]).trim();
  });
  if (!Object.keys(ch).length) throw new Error('まとめて直せるのは 商談者・アポ獲得者・リード獲得者 だけです');
  const list = (Array.isArray(ids) ? ids : [])
    .map((x) => String(x == null ? '' : x).trim())
    .filter((x, i, a) => x && a.indexOf(x) === i);
  if (!list.length) throw new Error('商談を選んでください');
  if (list.length > 300) throw new Error('一度に直せるのは300件までです');
  const rows = [];
  for (const id of list) {
    const r = await appSave(user, 'deal', id, ch);
    if (r && r.row) rows.push(r.row);
  }
  return { rows, n: rows.length };
}

async function appCustBulk(user, names, changes) {
  const allow = ['cs', 'sales'];
  const ch = {};
  Object.keys(changes || {}).forEach((k) => {
    if (allow.indexOf(k) >= 0) ch[k] = String(changes[k] == null ? '' : changes[k]).trim();
  });
  if (!Object.keys(ch).length) throw new Error('まとめて直せるのは CS担当・担当営業 だけです');
  const list = (Array.isArray(names) ? names : [])
    .map((x) => String(x == null ? '' : x).trim())
    .filter((x, i, a) => x && a.indexOf(x) === i);
  if (!list.length) throw new Error('顧客を選んでください');
  if (list.length > 300) throw new Error('一度に直せるのは300件までです');
  const rows = [];
  for (const name of list) {
    const r = await appSave(user, 'cust', name, ch);
    if (r && r.row) rows.push(r.row);
  }
  return { rows, n: rows.length };
}

async function appReqCost(user, id, vals) {
  const want = String(id || '').trim();
  if (!want) throw new Error('どの依頼かが分かりません');
  const rows = await sb.select('requests', `id=eq.${encodeURIComponent(want)}&select=*&limit=1`);
  const hit = Array.isArray(rows) ? rows[0] : null;
  if (!hit) throw new Error('依頼が見つかりません：' + want);
  const patch = { updated_at: new Date().toISOString(), updated_by: user.name };
  [['actUsd', 'act_usd'], ['actEl', 'act_el']].forEach(([camel, snake]) => {
    if (!vals || vals[camel] === undefined) return;
    const s = String(vals[camel] == null ? '' : vals[camel]).replace(/[$,\s]/g, '');
    if (s !== '' && Number.isNaN(Number(s))) throw new Error('実績は数字で入れてください：' + vals[camel]);
    patch[snake] = s === '' ? null : Number(s);
  });
  const items = [];
  [['actUsd', 'act_usd'], ['actEl', 'act_el']].forEach(([camel, snake]) => {
    if (!vals || vals[camel] === undefined) return;
    items.push({
      label: camel,
      before: hit[snake] == null ? '' : String(hit[snake]),
      after: vals[camel] == null ? '' : String(vals[camel]),
    });
  });
  const updated = await sb.update('requests', `id=eq.${encodeURIComponent(want)}`, patch);
  if (items.length) {
    await settings.logHistory(user.name, '依頼の実績を入れた', want, items);
  }
  return { row: rowToCamel(Array.isArray(updated) ? updated[0] : updated) };
}

async function appMonthCounts(_user, day) {
  const dayStr = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? String(day) : todayYmd();
  const [dy, dm] = dayStr.split('-').map(Number);
  let custs = [];
  let reqs = [];
  try {
    custs = rowsToCamel(await sb.select('customers', 'select=*&limit=5000'));
  } catch {
    custs = [];
  }
  try {
    reqs = rowsToCamel(await sb.select('requests', 'select=*&limit=5000'));
  } catch {
    reqs = [];
  }

  const rows = custs
    .filter((c) => c.name && c.state !== '終了' && c.kind !== 'トライアル')
    .map((c) => {
      let recv = 0;
      let done = 0;
      let recvAuto = 0;
      let doneAuto = 0;
      reqs.forEach((r) => {
        if (r.cust !== c.name || r.status === '取消' || !r.received) return;
        const auto = String(r.make || '') === '自動編集';
        if (auto) {
          recvAuto++;
          if (r.status === '納品済み') doneAuto++;
        } else {
          recv++;
          if (r.status === '納品済み') done++;
        }
      });
      const plan = c.plan == null ? '' : String(c.plan);
      const left = plan === '' || plan === '無制限' ? plan || '' : Number(plan) - recv;
      return {
        name: c.name,
        state: c.state || '契約中',
        kind: c.kind || '',
        plan,
        period: '',
        recv,
        done,
        left,
        auto: c.auto || '',
        recvAuto,
        doneAuto,
        leftAuto: '',
        end: c.end || '',
        deadline: '',
        days: c.end ? Math.round((new Date(c.end) - new Date(dy, dm - 1, Number(dayStr.slice(8)))) / 86400000) : '',
      };
    })
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ja'));

  const months = [];
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(dy, dm - 1 - i, 1);
    months.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  }
  const box = {};
  months.forEach((m) => {
    box[m] = { month: m, avatar: 0, auto: 0, done: 0 };
  });
  reqs.forEach((r) => {
    if (!r.id || /^テスト/.test(String(r.cust || '')) || r.status === '取消') return;
    if (r.received) {
      const m = String(r.received).slice(0, 7);
      if (box[m]) {
        if (String(r.make || '') === '自動編集') box[m].auto++;
        else box[m].avatar++;
      }
    }
    if (r.status === '納品済み' && r.delivered) {
      const m = String(r.delivered).slice(0, 7);
      if (box[m]) box[m].done++;
    }
  });

  return { day: dayStr, rows, trend: months.map((m) => box[m]) };
}

async function appGoals(user, ym) {
  const month = String(ym || ymNow()).trim();
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('月は 2026-11 の形で');
  const { from, to, y, m } = monthBounds(month);
  const NONE = '（リード元なし）';
  const savedSources = await settings.getSetting('sources', null);
  const sources =
    Array.isArray(savedSources) && savedSources.length
      ? savedSources
      : crmDefs.CRM_DEFAULT_SOURCES;

  const [core, targets] = await Promise.all([loadCoreTables(), loadKpiTargets(month)]);
  const deals = core.deals;
  const custs = core.custs;
  const camps = core.camps;
  const persons = [...new Set(targets.map((t) => t.person).filter(Boolean))];
  const owner = persons.indexOf(user.name) >= 0 ? user.name : persons[0] || user.name;
  const mine = targets.filter((t) => t.person === owner);
  const own = mine.find((t) => !t.route) || null;
  const routeT = mine.filter((t) => t.route);

  const sitOk = (d) => {
    const c = BOOT_CATS[String(d.result || '').trim()] || '';
    return c !== '未着座' && c !== 'リスケ';
  };
  const validOk = (d) => sitOk(d) && (BOOT_CATS[String(d.result || '').trim()] || '') !== '無効';

  const apos = deals.filter((d) => inRange(d.meetPlan || d.apoDate, from, to));
  const sits = deals.filter((d) => inRange(d.meetDate, from, to) && sitOk(d));
  const valids = sits.filter(validOk);
  const contracts = custs
    .filter((c) => inRange(c.contract, from, to))
    .map((c) => {
      const deal = deals.find((d) => d.customer === c.name || d.id === c.deal) || null;
      const init = Number(c.init) || 0;
      const fee = Number(c.fee) || 0;
      return {
        name: c.name,
        date: c.contract,
        route: (deal && deal.source) || c.source || '',
        from: c.source || '',
        deal: (deal && deal.id) || c.deal || '',
        init,
        fee,
        amount: init + fee * 3,
      };
    });
  const amount = contracts.reduce((s, x) => s + x.amount, 0);
  const sems = camps.filter((c) => inRange(c.date, from, to) && String(c.kind || '') === 'セミナー');

  const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? '' : Number(v));
  const sumOf = (k) =>
    routeT.reduce((s, t) => {
      const col = k === 'won' ? 'contract_count' : k === 'amount' ? 'amount' : k;
      const v = num(t[col] != null ? t[col] : t[k]);
      return v === '' ? s : (s === '' ? 0 : s) + v;
    }, '');
  const topMetric = (actual, k) => {
    const map = { apo: 'apo', sit: 'seat', won: 'contract_count', amount: 'amount', seminar: 'seminar', valid: 'valid_deal' };
    const set = own ? num(own[map[k]] != null ? own[map[k]] : own[k]) : '';
    const sum = k === 'sit' || k === 'seminar' || k === 'valid' ? '' : sumOf(k);
    const target = set !== '' ? set : sum;
    return metric(actual, target);
  };

  const byRoute = {};
  const routes = [];
  const rowOf = (r) => {
    if (!byRoute[r]) {
      byRoute[r] = {
        route: r,
        known: r !== NONE && sources.indexOf(r) >= 0,
        note: '',
        hasTarget: false,
        target: { apo: '', rate: '', won: '', amount: '' },
        actual: { apo: 0, sit: 0, valid: 0, won: 0, amount: 0 },
      };
      routes.push(byRoute[r]);
    }
    return byRoute[r];
  };
  routeT.forEach((t) => {
    const r = rowOf(t.route);
    r.hasTarget = true;
    const apo = num(t.apo);
    const won = num(t.contract_count != null ? t.contract_count : t.won);
    const amt = num(t.amount);
    if (apo !== '') r.target.apo = (r.target.apo === '' ? 0 : r.target.apo) + apo;
    if (won !== '') r.target.won = (r.target.won === '' ? 0 : r.target.won) + won;
    if (amt !== '') r.target.amount = (r.target.amount === '' ? 0 : r.target.amount) + amt;
  });
  apos.forEach((d) => {
    rowOf(d.source || NONE).actual.apo++;
  });
  sits.forEach((d) => {
    rowOf(d.source || NONE).actual.sit++;
  });
  valids.forEach((d) => {
    rowOf(d.source || NONE).actual.valid++;
  });
  contracts.forEach((x) => {
    const r = rowOf(x.route || NONE);
    r.actual.won++;
    r.actual.amount += x.amount;
  });

  let holidays = [];
  try {
    holidays = await sb.select('holidays', 'select=day&limit=5000');
  } catch {
    holidays = [];
  }
  const off = {};
  (Array.isArray(holidays) ? holidays : []).forEach((h) => {
    if (h.day) off[String(h.day).slice(0, 10)] = true;
  });
  const biz = [];
  for (let d = new Date(y, m - 1, 1); d.getMonth() === m - 1; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (d.getDay() !== 0 && d.getDay() !== 6 && !off[k]) biz.push(k);
  }
  const today = todayYmd();
  const passed = biz.filter((k) => k <= today).length;
  const pace = { today, total: biz.length, passed, ratio: biz.length ? passed / biz.length : 0 };

  return {
    month,
    from,
    to,
    months: 3,
    owner,
    persons: persons.length ? persons : [user.name],
    kgi: { won: topMetric(contracts.length, 'won'), amount: topMetric(amount, 'amount') },
    kpi: {
      apo: topMetric(apos.length, 'apo'),
      sit: topMetric(sits.length, 'sit'),
      valid: topMetric(valids.length, 'valid'),
      seminar: topMetric(sems.length, 'seminar'),
      sitRate: apos.length ? sits.length / apos.length : '',
      winRate: apos.length ? contracts.length / apos.length : '',
      validRate: sits.length ? valids.length / sits.length : '',
    },
    pace,
    routes,
    weeks: [],
    contracts,
    meta: { backend: 'supabase' },
  };
}

async function appGoalSave(user, ym, person, target) {
  const month = String(ym || '').trim();
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('月は 2026-11 の形で');
  const who = String(person || '').trim();
  if (!who) throw new Error('担当を選んでください');
  if (who !== user.name && !user.admin) throw new Error('ほかの人の目標は「管理」の人だけが直せます');
  const t = target || {};
  const num = (k, label) => {
    const v = t[k];
    if (v === undefined) return undefined;
    const s = String(v == null ? '' : v).replace(/[,円\s]/g, '').trim();
    if (s === '') return null;
    if (Number.isNaN(Number(s)) || Number(s) < 0) throw new Error('「' + label + '」は0以上の数字で入れてください：' + v);
    return Number(s);
  };
  const vals = {
    apo: num('apo', 'アポの目標'),
    seat: num('sit', '着座の目標'),
    contract_count: num('won', '契約の目標'),
    amount: num('amount', '金額の目標'),
    seminar: num('seminar', 'セミナー開催の目標'),
    valid_deal: num('valid', '有効商談の目標'),
  };
  const existing = await sb.select(
    'kpi_targets',
    `ym=eq.${encodeURIComponent(month)}&person=eq.${encodeURIComponent(who)}&route=eq.&select=id&limit=1`
  );
  const hit = Array.isArray(existing) ? existing[0] : null;
  const patch = { ym: month, person: who, route: '' };
  Object.keys(vals).forEach((k) => {
    if (vals[k] !== undefined) patch[k] = vals[k];
  });
  const done = Object.keys(vals)
    .filter((k) => vals[k] !== undefined)
    .map((k) => ({ label: k, before: '', after: vals[k] == null ? '' : String(vals[k]) }));
  if (hit) {
    await sb.update('kpi_targets', `id=eq.${hit.id}`, patch);
  } else {
    await sb.insert('kpi_targets', [patch]);
  }
  if (done.length) {
    await settings.logHistory(user.name, '目標を直した', month + ' ' + who, done);
  }
  return { ok: true };
}

async function appKpiTargets(user, ym, person, rows) {
  const month = String(ym || '').trim();
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('月は 2026-11 の形で');
  const who = String(person || '').trim();
  if (!who) throw new Error('担当を選んでから目標を入れてください');
  if (who !== user.name && !user.admin) throw new Error('ほかの人の目標は「管理」の人だけが直せます');

  const existing = await sb.select(
    'kpi_targets',
    `ym=eq.${encodeURIComponent(month)}&person=eq.${encodeURIComponent(who)}&select=*&limit=500`
  );
  const all = Array.isArray(existing) ? existing : [];
  const keepRows = all.filter((r) => !String(r.route || '').trim());
  const oldRoutes = all.filter((r) => String(r.route || '').trim());
  for (const r of oldRoutes) {
    await sb.del('kpi_targets', `id=eq.${r.id}`);
  }

  const add = (rows || [])
    .filter((r) => String(r.route || '').trim())
    .map((r) => ({
      ym: month,
      person: who,
      route: String(r.route).trim(),
      apo: r.apo === '' || r.apo == null ? null : Number(r.apo),
      contract_count: r.won === '' || r.won == null ? null : Number(r.won),
      amount: r.amount === '' || r.amount == null ? null : Number(r.amount),
    }));
  if (add.length) await sb.insert('kpi_targets', add);
  await settings.logHistory(user.name, 'KPIの目標を直した', month + ' ' + who, [
    { label: '行の数', before: '', after: String(add.length) },
  ]);
  return { saved: add.length, kept: keepRows.length };
}

async function appSettings(user) {
  if (!user.admin) throw new Error('設定は管理の人だけが開けます');
  const [users, holidays, rules] = await Promise.all([
    safeSelect('app_users', 'select=name,roles,active,key_issued_at&order=name.asc&limit=500'),
    safeSelect('holidays', 'select=day&limit=5000'),
    safeSelect('payment_rules', 'select=*&order=id.asc&limit=200'),
  ]);
  const base = {
    users: users.map((u) => ({
      name: u.name,
      roles: Array.isArray(u.roles) ? u.roles : [],
      active: !!u.active,
      issued: u.key_issued_at ? String(u.key_issued_at).slice(0, 10) : '',
    })),
    services: crmDefs.CRM_DEFAULT_SERVICES.map((s) => Object.assign({}, s)),
    sources: crmDefs.CRM_DEFAULT_SOURCES.slice(),
    results: crmDefs.CRM_DEFAULT_RESULTS.map((r) => Object.assign({}, r)),
    rules: rules.map(crmDefs.ruleRowToArray),
    ruleHeaders: crmDefs.CRM_RULE_HEADERS,
    cats: crmDefs.CRM_CATS,
    roles: crmDefs.CRM_ROLES,
    url: 'https://avatifi.vercel.app/',
    prices: crmDefs.DEFAULT_PRICES.map((x) => x.slice()),
    costs: crmDefs.DEFAULT_COSTS.map((x) => x.slice()),
    sales: [],
    company: [],
    holidays: holidays.length,
    meta: { backend: 'supabase' },
  };
  return settings.enrichSettings(base);
}

/** GAS crmAuthProd_ allowlist — 制作-only users may call only these. */
const PROD_ONLY_FNS = new Set([
  'appBoot',
  'appList', // entity must be req (enforced in appList)
  'appReqStatus',
  'appReqMemo',
  'appReqCost',
  'appMonthCounts',
  'appFormAnswers',
  'appHistory', // request targets only (enforced below)
]);

function assertNotProdBlocked(user, fn) {
  if (!user.prodOnly) return;
  if (!PROD_ONLY_FNS.has(fn)) {
    throw new Error(
      `${user.name}さんは「制作」の役割なので、制作（依頼・月の本数・フォームの回答）だけが見られます`
    );
  }
}

/**
 * @returns {Promise<unknown>|null} null if fn not implemented on Supabase path
 */
async function dispatchSupabase(fn, args) {
  if (!sb.configured()) return null;
  const user = await authByPassphrase(args[0]);
  assertNotProdBlocked(user, fn);
  const rest = args.slice(1);
  switch (fn) {
    case 'appBoot':
      return appBoot(user);
    case 'appList':
      return appList(user, rest[0]);
    case 'appHome':
      return appHome(user, rest[0]);
    case 'appSave':
      return appSave(user, rest[0], rest[1], rest[2]);
    case 'appDelete':
      return appDelete(user, rest[0], rest[1]);
    case 'appDealMove':
      return appDealMove(user, rest[0], rest[1], rest[2]);
    case 'appDealBulk':
      return appDealBulk(user, rest[0], rest[1]);
    case 'appCustBulk':
      return appCustBulk(user, rest[0], rest[1]);
    case 'appTasks':
      return appTasks(user);
    case 'appTaskSave':
      return appTaskSave(user, rest[0], rest[1]);
    case 'appTaskDone':
      return appTaskDone(user, rest[0], rest[1]);
    case 'appTaskDelete':
      return appTaskDelete(user, rest[0]);
    case 'appPayments':
      return appPayments(user, rest[0], rest[1]);
    case 'appPayEdit':
      return appPayEdit(user, rest[0]);
    case 'appPayConfirm':
      return appPayConfirm(user, rest[0]);
    case 'appPayAdd':
      return appPayAdd(user, rest[0]);
    case 'appPayDelete':
      return appPayDelete(user, rest[0]);
    case 'appReqStatus':
      return appReqStatus(user, rest[0], rest[1], rest[2]);
    case 'appReqMemo':
      return appReqMemo(user, rest[0], rest[1]);
    case 'appReqCost':
      return appReqCost(user, rest[0], rest[1]);
    case 'appMonthCounts':
      return appMonthCounts(user, rest[0]);
    case 'appGoals':
      return appGoals(user, rest[0]);
    case 'appGoalSave':
      return appGoalSave(user, rest[0], rest[1], rest[2]);
    case 'appKpiTargets':
      return appKpiTargets(user, rest[0], rest[1], rest[2]);
    case 'appAnalysis': {
      const core = await loadCoreTables();
      const fromM = String(rest[0] || ymNow()).trim();
      const toM = String(rest[1] || fromM).trim();
      const months = [];
      let cur = fromM;
      while (cur <= toM && months.length < 36) {
        months.push(cur);
        const [y, m] = cur.split('-').map(Number);
        const d = new Date(y, m, 1);
        cur = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      }
      const targetSets = await Promise.all(months.map((ym) => loadKpiTargets(ym)));
      const targets = targetSets.flat().map((t) => Object.assign({ ym: t.ym }, t));
      return analytics.appAnalysis({
        deals: core.deals,
        custs: core.custs,
        camps: core.camps,
        targets,
        fromYm: rest[0],
        toYm: rest[1],
        group: rest[2],
      });
    }
    case 'appRevenue': {
      const [core, costs, prices] = await Promise.all([
        loadCoreTables(),
        settings.getSetting('costs', crmDefs.DEFAULT_COSTS),
        settings.getSetting('prices', crmDefs.DEFAULT_PRICES),
      ]);
      return analytics.appRevenue({
        custs: core.custs,
        reqs: core.reqs,
        plans: core.plans,
        costs,
        prices,
        fromYm: rest[0],
        toYm: rest[1],
      });
    }
    case 'appRevenuePlan': {
      const ym = String(rest[0] || '').trim();
      if (!analytics.ymOk(ym)) throw new Error('月は 2026-12 の形で');
      const s = String(rest[1] == null ? '' : rest[1]).trim();
      if (s !== '' && (Number.isNaN(Number(s)) || Number(s) < 0)) {
        throw new Error('新規の見込みは 0 以上の数字で入れてください：' + rest[1]);
      }
      const existing = await safeSelect(
        'revenue_plans',
        `ym=eq.${encodeURIComponent(ym)}&select=ym&limit=1`
      );
      const before = existing[0] && existing[0].plan_new != null ? String(existing[0].plan_new) : '';
      const patch = { ym, plan_new: s === '' ? null : Number(s), updated_at: new Date().toISOString(), updated_by: user.name };
      if (existing[0]) await sb.update('revenue_plans', `ym=eq.${encodeURIComponent(ym)}`, patch);
      else await sb.insert('revenue_plans', [patch]);
      await settings.logHistory(user.name, '売上の新規の見込みを直した', String(ym), [
        { label: '件数', before, after: s },
      ]);
      return { ok: true };
    }
    case 'appChurn': {
      const [core, costs] = await Promise.all([
        loadCoreTables(),
        settings.getSetting('costs', crmDefs.DEFAULT_COSTS),
      ]);
      return analytics.appChurn({ custs: core.custs, reqs: core.reqs, costs, fromYm: rest[0], toYm: rest[1] });
    }
    case 'appCustomerActivity': {
      const core = await loadCoreTables();
      return analytics.appCustomerActivity({
        custs: core.custs,
        reqs: core.reqs,
        fromYm: rest[0],
        toYm: rest[1],
      });
    }
    case 'appAgencyStats': {
      const core = await loadCoreTables();
      return analytics.appAgencyStats({
        agencies: core.agencies,
        deals: core.deals,
        custs: core.custs,
        fromYm: rest[0],
        toYm: rest[1],
      });
    }
    case 'appFeePayouts': {
      if (!user.admin) throw new Error('代理店フィーは「管理」の役割の人だけが見られます');
      const [core, rulesRaw, holidaysRaw, servicesRaw, pricesRaw, optionsRaw] = await Promise.all([
        loadCoreTables(),
        safeSelect('payment_rules', 'select=*&order=id.asc&limit=200'),
        safeSelect('holidays', 'select=day&limit=5000'),
        settings.getSetting('services', null),
        settings.getSetting('prices', crmDefs.DEFAULT_PRICES),
        settings.getSetting('options', null),
      ]);
      const opts = optionsRaw && typeof optionsRaw === 'object' ? optionsRaw : {};
      const nowYm = ymNow();
      const wideFrom = analytics.addYm(nowYm, -18);
      const wideTo = analytics.addYm(nowYm, 3);
      const sched = paymentSchedule.computePayments({
        custs: core.custs,
        rulesRaw,
        holidaysRaw,
        payOverrides: core.pays,
        servicesRaw,
        pricesRaw,
        recordStartYm: opts.recordStart || '2026-11',
        fromYm: wideFrom,
        toYm: wideTo,
        todayYmd: todayYmd(),
      });
      return analytics.appFeePayouts({
        agencies: core.agencies,
        custs: core.custs,
        feeRows: core.feeRows,
        scheduledPays: sched.rows,
        prices: pricesRaw,
        recordStartYm: opts.recordStart || '2026-11',
        month: rest[0],
        fromYm: rest[1],
        toYm: rest[2],
      });
    }
    case 'appFeeSave': {
      const month = String(rest[0] || '').trim();
      const agency = String(rest[1] || '').trim();
      const patchIn = rest[2] || {};
      if (!analytics.ymOk(month)) throw new Error('月は 2026-11 の形で');
      if (!agency) throw new Error('代理店を選んでください');
      const existing = await safeSelect(
        'fee_payouts',
        `pay_month=eq.${encodeURIComponent(month)}&agency=eq.${encodeURIComponent(agency)}&select=id&limit=1`
      );
      const patch = {
        pay_month: month,
        agency,
        updated_at: new Date().toISOString(),
        updated_by: user.name,
      };
      const done = [];
      if (patchIn.adj !== undefined) {
        patch.adjust_incl_tax = patchIn.adj === '' || patchIn.adj == null ? null : Number(patchIn.adj);
        done.push({ label: '調整', before: '', after: String(patchIn.adj == null ? '' : patchIn.adj) });
      }
      if (patchIn.paid !== undefined) {
        patch.paid_incl_tax = patchIn.paid === '' || patchIn.paid == null ? null : Number(patchIn.paid);
        done.push({ label: '支払済', before: '', after: String(patchIn.paid == null ? '' : patchIn.paid) });
      }
      if (patchIn.paidDate !== undefined) {
        patch.paid_on = patchIn.paidDate || null;
        done.push({ label: '支払日', before: '', after: String(patchIn.paidDate || '') });
      }
      if (patchIn.memo !== undefined) {
        patch.memo = String(patchIn.memo || '');
        done.push({ label: 'メモ', before: '', after: String(patchIn.memo || '') });
      }
      if (existing[0]) await sb.update('fee_payouts', `id=eq.${existing[0].id}`, patch);
      else await sb.insert('fee_payouts', [patch]);
      if (done.length) {
        await settings.logHistory(user.name, '代理店フィーの支払いを直した', month + ' ' + agency, done);
      }
      return { ok: true };
    }
    case 'appReferrals': {
      const [core, prices] = await Promise.all([
        loadCoreTables(),
        settings.getSetting('prices', crmDefs.DEFAULT_PRICES),
      ]);
      return analytics.appReferrals({
        custs: core.custs,
        reqs: core.reqs,
        agencies: core.agencies,
        prices,
      });
    }
    case 'appSettings':
      return appSettings(user);
    case 'appSettingsSave':
      return settings.appSettingsSave(user, rest[0], rest[1], appSettings);
    case 'appImportHolidays':
      return settings.appImportHolidays(user, appSettings);
    case 'appHistory': {
      const target = String(rest[0] || '').trim();
      if (user.prodOnly) {
        const reqs = await safeSelect('requests', `id=eq.${encodeURIComponent(target)}&select=id&limit=1`);
        if (!reqs[0]) {
          throw new Error('「制作」の役割の人は、依頼の記録だけが見られます');
        }
      }
      return settings.appHistory(user, target);
    }
    case 'appAddPerson':
      return settings.appAddPerson(user, rest[0], rest[1]);
    case 'appUserKey':
      return settings.appUserKey(user, rest[0]);
    case 'appPeopleToDeal':
      return settings.appPeopleToDeal(user, rest[0], appSave);
    case 'appCardToDeal':
      return settings.appCardToDeal(user, rest[0], appSave);
    case 'appCardUpload':
      return settings.appCardUpload(user, rest[0], rest[1]);
    case 'appFormAnswers':
      return settings.appFormAnswers(user, rest[0]);
    case 'appMakeFormLinks':
      return settings.appMakeFormLinks(user);
    case 'appImportPreview':
      return settings.appImportPreview(user, rest[0]);
    case 'appImportRun':
      return settings.appImportRun(user, rest[0]);
    case 'appKpi':
      // Alias used by older UI paths — same as analysis slice for a single month.
      return (async () => {
        const core = await loadCoreTables();
        const ym = String(rest[0] || ymNow()).trim();
        const targets = (await loadKpiTargets(ym)).map((t) => Object.assign({ ym }, t));
        return analytics.appAnalysis({
          deals: core.deals,
          custs: core.custs,
          camps: core.camps,
          targets,
          fromYm: ym,
          toYm: ym,
          group: rest[1] || 'all',
        });
      })();
    default:
      return null;
  }
}

module.exports = { dispatchSupabase, authByPassphrase, sha256Hex };
