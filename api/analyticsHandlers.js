/**
 * Supabase-backed analytics / money views (simplified GAS parity for preview).
 * Shapes match Vue expectations in public/index.html.
 */

const { FEE, planPriceOf } = require('./crmDefs');

const BOOT_CATS = {
  '申込書送付(受注)': '受注',
  口頭合意: '見込み',
  見込みA: '見込み',
  見込みB: '見込み',
  見込みC: '見込み',
  協業: '協業',
  協業見込み: '協業',
  谷さんへ繋ぎ: '引き継ぎ',
  'リスケ打診(こちら都合)': 'リスケ',
  'リスケ打診(先方都合)': 'リスケ',
  未着座: '未着座',
  失注: '失注',
  '商談対象外（無効商談）': '無効',
  クーリングオフ: '取消',
};

function ymOk(s) {
  return /^\d{4}-\d{2}$/.test(String(s == null ? '' : s).trim());
}

function ymNow() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function monthBounds(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  const from = `${y}-${String(m).padStart(2, '0')}-01`;
  const last = new Date(y, m, 0).getDate();
  const to = `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
  return { from, to, y, m };
}

function addYm(ym, n) {
  const [y, m] = String(ym).split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function ymRange(fromYm, toYm) {
  const out = [];
  let cur = fromYm;
  while (cur <= toYm && out.length < 36) {
    out.push(cur);
    cur = addYm(cur, 1);
  }
  return out;
}

function inRange(d, from, to) {
  return !!d && String(d) >= from && String(d) <= to;
}

function blank() {
  return {
    deals: 0,
    apo: 0,
    sit: 0,
    valid: 0,
    invalid: 0,
    won: 0,
    lost: 0,
    out: 0,
    open: 0,
    notyet: 0,
    amount: 0,
    extra: 0,
    extraAmount: 0,
  };
}

function withRates(b) {
  return Object.assign(b, {
    apoRate: b.deals ? b.apo / b.deals : '',
    sitRate: b.apo ? b.sit / b.apo : '',
    winRate: b.apo ? b.won / b.apo : '',
    closeRate: b.sit ? b.won / b.sit : '',
    avg: b.won ? b.amount / b.won : '',
    validRate: b.sit ? b.valid / b.sit : '',
  });
}

function dealAmount(d, months) {
  return (Number(d.wonInit) || 0) + (Number(d.wonFee) || 0) * (months || 3);
}

function custAmount(c, months) {
  return (Number(c.init) || 0) + (Number(c.fee) || 0) * (months || 3);
}

function addDeal(b, d, today, months) {
  const c = BOOT_CATS[String(d.result || '').trim()] || '';
  const won = c === '受注';
  b.deals++;
  const due = won || (!!d.meetDate && d.meetDate <= today) || (!!d.meetPlan && d.meetPlan < today);
  const appt = won || !!(d.meetPlan || d.apoDate || d.meetDate);
  if (appt && due) b.apo++;
  if (due && (won || (d.meetDate && c !== '未着座' && c !== 'リスケ'))) {
    b.sit++;
    if (c === '無効') b.invalid++;
    else b.valid++;
  }
  if (appt && !due) b.notyet++;
  if (won) {
    b.won++;
    b.amount += dealAmount(d, months);
  } else if (c === '無効') b.out++;
  else if (c === '失注' || c === '取消') b.lost++;
  else b.open++;
}

function dealOfCustomer(deals) {
  const byId = {};
  const byCust = {};
  deals.forEach((d) => {
    if (d.id) byId[d.id] = d;
    const n = String(d.customer || '').trim();
    if (n && (!byCust[n] || (d.stage === '受注' && byCust[n].stage !== '受注'))) byCust[n] = d;
  });
  return (c) => (c.deal && byId[c.deal]) || byCust[c.name] || null;
}

function resolveRange(fromYm, toYm, fallbackFrom, fallbackTo) {
  let from = ymOk(fromYm) ? String(fromYm).trim() : fallbackFrom;
  let to = ymOk(toYm) ? String(toYm).trim() : fallbackTo;
  if (from > to) from = to;
  return { from, to };
}

function appAnalysis({ deals, custs, camps, targets, fromYm, toYm, group }) {
  if (!ymOk(fromYm)) throw new Error('月は 2026-11 の形で');
  const fromM = String(fromYm).trim();
  const toM = ymOk(toYm) ? String(toYm).trim() : fromM;
  if (toM < fromM) throw new Error('「まで」の月が「から」の月より前です');
  const { from } = monthBounds(fromM);
  const { to } = monthBounds(toM);
  const today = todayYmd();
  const months = 3;
  const NONE = '（リード元なし）';
  const detail = group === 'detail';
  const keyOf = (src, det) => (detail ? (src || NONE) + (det ? '：' + det : '') : src || NONE);
  const entry = (d) => d.leadDate || d.apoDate || d.meetPlan || '';
  const by = {};
  const box = (k) => by[k] || (by[k] = Object.assign(blank(), { key: k }));
  const total = Object.assign(blank(), { key: '合計' });
  const linked = dealOfCustomer(deals);

  deals.filter((d) => inRange(entry(d), from, to)).forEach((d) => {
    addDeal(box(keyOf(d.source, d.sourceDetail)), d, today, months);
    addDeal(total, d, today, months);
  });

  custs
    .filter((c) => inRange(c.contract, from, to) && !linked(c))
    .forEach((c) => {
      const k = keyOf(c.source || '', '');
      const b = box(k);
      const amt = custAmount(c, months);
      b.extra++;
      b.extraAmount += amt;
      total.extra++;
      total.extraAmount += amt;
    });

  if (!detail) {
    const tg = {};
    (targets || []).forEach((t) => {
      if (!t.route) return;
      const k = t.route;
      const x = tg[k] || (tg[k] = { apo: '', won: '', amount: '' });
      const apo = Number(t.apo);
      const won = Number(t.contract_count != null ? t.contract_count : t.won);
      const amount = Number(t.amount);
      if (t.apo !== '' && t.apo != null && !Number.isNaN(apo)) x.apo = (x.apo === '' ? 0 : x.apo) + apo;
      if (!Number.isNaN(won) && (t.contract_count != null || t.won != null) && t.won !== '' && t.contract_count !== '') {
        x.won = (x.won === '' ? 0 : x.won) + won;
      }
      if (t.amount !== '' && t.amount != null && !Number.isNaN(amount)) x.amount = (x.amount === '' ? 0 : x.amount) + amount;
    });
    const tt = { apo: '', won: '', amount: '' };
    Object.keys(tg).forEach((k) => {
      const b = box(k);
      b.target = tg[k];
      ['apo', 'won', 'amount'].forEach((f) => {
        if (tg[k][f] !== '') tt[f] = (tt[f] === '' ? 0 : tt[f]) + tg[k][f];
      });
    });
    total.target = tt;
  }

  const reachOf = (b) => {
    const t = b.target || {};
    const r = (a, x) => (x ? a / x : '');
    return {
      apo: r(b.apo, t.apo),
      won: r(b.won + b.extra, t.won),
      amount: r(b.amount + b.extraAmount, t.amount),
      winRate: t.apo && t.won ? t.won / t.apo : '',
    };
  };

  const rows = Object.keys(by)
    .map((k) => Object.assign(withRates(by[k]), { reach: reachOf(by[k]) }))
    .sort((a, b) => b.deals - a.deals || b.won + b.extra - (a.won + a.extra) || a.key.localeCompare(b.key, 'ja'));

  const periodMonths = ymRange(fromM, toM);
  const monthly = periodMonths.map((ym) => {
    const b = monthBounds(ym);
    const all = blank();
    const byRoute = {};
    const r = (k) => byRoute[k] || (byRoute[k] = blank());
    deals.filter((d) => inRange(entry(d), b.from, b.to)).forEach((d) => {
      addDeal(r(d.source || NONE), d, today, months);
      addDeal(all, d, today, months);
    });
    Object.keys(byRoute).forEach((k) => withRates(byRoute[k]));
    return { month: ym, all: withRates(all), byRoute };
  });

  const seminars = (camps || [])
    .filter((c) => inRange(c.date, from, to))
    .map((c) => ({
      id: c.id || '',
      name: c.name,
      date: c.date,
      kind: c.kind || '',
      state: c.state || '',
      people: 0,
      apo: 0,
      sit: 0,
      valid: 0,
      won: 0,
      amount: 0,
      noPrice: 0,
      partner: c.partner || '',
      speaker: c.speaker || '',
      theme: c.theme || '',
      goalPeople: c.goalPeople,
      goalApo: c.goalApo,
      goalWon: c.goalWon,
      goalAmount: c.goalAmount,
    }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  withRates(total);
  total.reach = reachOf(total);

  const targetMonths = [
    ...new Set(
      (targets || [])
        .filter((t) => t.route && (t.apo || t.contract_count || t.won || t.amount))
        .map((t) => t.ym)
        .filter(Boolean)
    ),
  ].sort();

  return {
    from,
    to,
    group: detail ? 'detail' : 'route',
    months,
    rows,
    total,
    monthly,
    routes: [...new Set(rows.map((r) => r.key))],
    seminars,
    targetMonths,
    periodMonths,
    meta: { backend: 'supabase' },
  };
}

function appRevenue({ custs, reqs, plans, fromYm, toYm, costs, prices }) {
  const thisYm = ymNow();
  const fallbackFrom = addYm(thisYm, -5);
  const fallbackTo = addYm(thisYm, 2);
  const { from, to } = resolveRange(fromYm, toYm, fallbackFrom, fallbackTo);
  const months = ymRange(from, to);
  const planMap = {};
  (plans || []).forEach((p) => {
    planMap[p.ym] = p.plan_new;
  });
  const costVal = (idx, def) => {
    const v = Array.isArray(costs) && costs[idx] && costs[idx][1] !== '' && costs[idx][1] != null ? Number(costs[idx][1]) : def;
    return Number.isNaN(v) ? def : v;
  };
  const rate = costVal(0, 155);
  const heygen = costVal(1, 29);

  let cum = 0;
  const rows = months.map((ym) => {
    const b = monthBounds(ym);
    let live = 0;
    let isNew = 0;
    let init = 0;
    let sub = 0;
    custs.forEach((c) => {
      if (!c.name || c.state === 'トライアル' || c.kind === 'トライアル') return;
      const contract = c.contract ? String(c.contract).slice(0, 10) : '';
      const end = c.end ? String(c.end).slice(0, 10) : '';
      if (contract && contract > b.to) return;
      if (end && end < b.from) return;
      if (c.state === '終了' && end && end < b.from) return;
      live++;
      if (contract && contract >= b.from && contract <= b.to) {
        isNew++;
        init += Number(c.init) || 0;
      }
      if (contract && contract <= b.to && (!end || end >= b.from)) {
        sub += planPriceOf(prices, c);
      }
    });
    let usd = 0;
    reqs.forEach((r) => {
      if (r.status !== '納品済み') return;
      const del = r.delivered ? String(r.delivered).slice(0, 7) : '';
      if (del !== ym) return;
      usd += (Number(r.actUsd) || 0) + (Number(r.actEl) || 0);
    });
    const cost = Math.round(usd * rate);
    const fee = 0;
    const inc = init + sub;
    cum += inc;
    const future = ym > thisYm;
    const planNew = planMap[ym] != null ? planMap[ym] : '';
    return {
      month: ym,
      live,
      isNew,
      planNew,
      init,
      sub,
      inc,
      cum,
      fee,
      usd,
      cost,
      net: inc - fee - cost,
      note: '',
      now: ym === thisYm,
      future,
    };
  });

  const recentNew = custs.filter((c) => {
    const ym = c.contract ? String(c.contract).slice(0, 7) : '';
    return ym && ym >= addYm(thisYm, -2) && ym <= thisYm;
  });
  const average = {
    n: recentNew.length,
    init: recentNew.length ? recentNew.reduce((s, c) => s + (Number(c.init) || 0), 0) / recentNew.length : 0,
    fee: recentNew.length ? recentNew.reduce((s, c) => s + planPriceOf(prices, c), 0) / recentNew.length : 0,
  };

  return {
    from,
    to,
    rows,
    average,
    rate,
    heygen,
    meta: { backend: 'supabase' },
  };
}

function planCapNum(c) {
  const n = Number(c && c.plan);
  return !Number.isNaN(n) && n > 0 ? n : 0;
}

function normName(s) {
  return String(s || '')
    .replace(/[\s　]+/g, '')
    .replace(/様$/, '')
    .trim();
}

function appChurn({ custs, reqs, fromYm, toYm, costs }) {
  const thisYm = ymNow();
  const today = todayYmd();
  const costVal = (idx, def) => {
    const v = Array.isArray(costs) && costs[idx] && costs[idx][1] !== '' && costs[idx][1] != null ? Number(costs[idx][1]) : def;
    return Number.isNaN(v) ? def : v;
  };
  const warnDays = costVal(2, 7);
  const lateDays = costVal(3, 14);

  const prodCusts = (custs || []).filter((c) => c && c.name && c.kind !== 'トライアル');
  const firstContract = prodCusts
    .map((c) => (c.contract ? String(c.contract).slice(0, 7) : ''))
    .filter((m) => ymOk(m))
    .sort()[0];
  let { from, to } = resolveRange(fromYm, toYm, firstContract || addYm(thisYm, -5), thisYm);
  if (to > thisYm) to = thisYm;
  if (from > to) from = to;
  const months = ymRange(from, to);

  const validReqs = (reqs || []).filter((r) => r && r.cust && r.status !== '取消' && r.received && !/^テスト/.test(String(r.cust)));

  const rows = months.map((ym) => {
    const b = monthBounds(ym);
    let live = 0;
    let isNew = 0;
    let ended = 0;
    let cancelable = 0;
    let must = 0;
    let kept = 0;
    let cap = 0;
    const liveSet = new Set();

    prodCusts.forEach((c) => {
      const contract = c.contract ? String(c.contract).slice(0, 10) : '';
      const endDay = c.end ? String(c.end).slice(0, 10) : '';
      if (!contract || contract > b.to) return;
      const endedBefore = endDay && endDay < b.from;
      if (endedBefore) return;
      live++;
      liveSet.add(c.name);
      cap += planCapNum(c);
      if (contract >= b.from && contract <= b.to) isNew++;
      if (endDay && endDay >= b.from && endDay <= b.to && c.state === '終了') ended++;
      const cYm = contract.slice(0, 7);
      const monthDiff = (Number(ym.slice(0, 4)) - Number(cYm.slice(0, 4))) * 12 + (Number(ym.slice(5, 7)) - Number(cYm.slice(5, 7)));
      if (monthDiff >= 3) cancelable++;
      if (monthDiff === 2) {
        must++;
        if (!endDay || endDay > b.to) kept++;
      }
    });

    let jobs = 0;
    const activeSet = new Set();
    validReqs.forEach((r) => {
      const rYm = String(r.received).slice(0, 7);
      if (rYm !== ym) return;
      jobs++;
      if (liveSet.has(r.cust)) activeSet.add(r.cust);
    });

    const active = activeSet.size;
    return {
      month: ym,
      now: ym === thisYm,
      live,
      isNew,
      ended,
      cancelable,
      churn: cancelable ? ended / cancelable : '',
      must,
      kept,
      keep: must ? kept / must : '',
      jobs,
      cap,
      use: cap ? jobs / cap : '',
      active,
      rate: live ? active / live : '',
      note: '',
    };
  });

  const activeNow = (days) => {
    const [ty, tm, td] = today.split('-').map(Number);
    const cutoffDt = new Date(ty, tm - 1, td - days);
    const cutoff = `${cutoffDt.getFullYear()}-${String(cutoffDt.getMonth() + 1).padStart(2, '0')}-${String(cutoffDt.getDate()).padStart(2, '0')}`;
    const liveList = prodCusts.filter((c) => c.state !== '終了' && c.state !== 'トライアル');
    let active = 0;
    liveList.forEach((c) => {
      const hasRecent = validReqs.some((r) => r.cust === c.name && String(r.received).slice(0, 10) >= cutoff);
      if (hasRecent) active++;
    });
    const live = liveList.length;
    return {
      days,
      live,
      active,
      idle: Math.max(0, live - active),
      rate: live ? active / live : '',
    };
  };

  const plan = prodCusts
    .filter((c) => c.state === '解約予定')
    .map((c) => ({
      name: c.name,
      end: c.end || '',
      days: c.end ? Math.round((new Date(c.end) - new Date(today)) / 86400000) : '',
    }));

  return {
    from,
    to,
    rows,
    warn: activeNow(warnDays),
    late: activeNow(lateDays),
    plan,
    meta: { backend: 'supabase' },
  };
}

function appCustomerActivity({ custs, reqs, fromYm, toYm }) {
  const thisYm = ymNow();
  let { from, to } = resolveRange(fromYm, toYm, addYm(thisYm, -5), thisYm);
  if (to > thisYm) to = thisYm;
  if (from > to) from = to;
  const months = ymRange(from, to);
  const validReqs = (reqs || []).filter((r) => r && r.cust && r.status !== '取消' && r.received && !/^テスト/.test(String(r.cust)));

  const rows = (custs || [])
    .filter((c) => c && c.name && c.kind !== 'トライアル')
    .map((c) => {
      const contractYm = c.contract ? String(c.contract).slice(0, 7) : '';
      const endYm = c.end ? String(c.end).slice(0, 7) : '';
      const myReqs = validReqs.filter((r) => r.cust === c.name);
      const last = myReqs.reduce((m, r) => {
        const d = String(r.received).slice(0, 10);
        return d > m ? d : m;
      }, '');
      const cap = planCapNum(c);
      let jobs = 0;
      let activeMonthsCount = 0;
      const cells = months.map((m) => {
        if (contractYm && m < contractYm) return null;
        if (c.state === '終了' && endYm && m > endYm) return null;
        activeMonthsCount++;
        const n = myReqs.filter((r) => String(r.received).slice(0, 7) === m).length;
        jobs += n;
        return n;
      });
      const use = cap && activeMonthsCount ? jobs / (cap * activeMonthsCount) : '';
      return {
        name: c.name,
        plan: c.plan == null ? '' : String(c.plan),
        cap,
        state: c.state || '契約中',
        last,
        jobs,
        months: activeMonthsCount,
        use,
        cells,
      };
    })
    .filter((r) => r.months > 0 || r.state !== '終了')
    .sort((a, b) => {
      const ua = a.use === '' ? 999 : a.use;
      const ub = b.use === '' ? 999 : b.use;
      return ua - ub || a.name.localeCompare(b.name, 'ja');
    });

  return { from, to, months, rows, meta: { backend: 'supabase' } };
}

function appAgencyStats({ agencies, deals, custs, fromYm, toYm }) {
  if (!ymOk(fromYm)) throw new Error('月は 2026-11 の形で');
  const fromM = String(fromYm).trim();
  const toM = ymOk(toYm) ? String(toYm).trim() : fromM;
  if (toM < fromM) throw new Error('「まで」の月が「から」の月より前です');
  const { from } = monthBounds(fromM);
  const { to } = monthBounds(toM);
  const months = ymRange(fromM, toM);
  const today = todayYmd();
  const entry = (d) => d.leadDate || d.apoDate || d.meetPlan || '';
  const linked = dealOfCustomer(deals);

  const rows = (agencies || [])
    .filter((ag) => ag.name)
    .map((ag) => {
      const r = {
        name: ag.name,
        state: ag.state || '',
        start: ag.start || '',
        feeRule: ag.feeRule || '',
        lead: 0,
        apo: 0,
        sit: 0,
        valid: 0,
        invalid: 0,
        won: 0,
        amount: 0,
        extra: 0,
        extraAmount: 0,
        noField: 0,
        noFieldNames: [],
        months: months.slice(),
        activeMonths: [],
        last: '',
      };
      deals
        .filter((d) => d.sourceDetail === ag.name || (d.source === '紹介' && d.sourceDetail === ag.name))
        .forEach((d) => {
          const e = String(entry(d) || '').slice(0, 10);
          if (e && r.last < e) r.last = e;
          if (!inRange(e, from, to)) return;
          const c = BOOT_CATS[String(d.result || '').trim()] || '';
          const w = c === '受注';
          r.lead++;
          if (w || d.meetPlan || d.apoDate || d.meetDate) r.apo++;
          if (w || (d.meetDate && c !== '未着座' && c !== 'リスケ')) {
            r.sit++;
            if (c === '無効') r.invalid++;
            else r.valid++;
          }
          if (w) {
            r.won++;
            r.amount += dealAmount(d, 3);
          }
          const ym = e.slice(0, 7);
          if (ym && r.activeMonths.indexOf(ym) < 0) r.activeMonths.push(ym);
        });
      custs
        .filter((c) => c.agency === ag.name)
        .forEach((c) => {
          const k = c.contract ? String(c.contract).slice(0, 10) : '';
          if (k && r.last < k) r.last = k;
          if (!inRange(k, from, to)) return;
          if (linked(c)) return;
          r.extra++;
          r.extraAmount += custAmount(c, 3);
          const ym = k.slice(0, 7);
          if (ym && r.activeMonths.indexOf(ym) < 0) r.activeMonths.push(ym);
        });
      r.activeMonths.sort();
      const rt = (a, b) => (b ? a / b : '');
      return Object.assign(r, {
        active: r.activeMonths.length > 0,
        validRate: rt(r.valid, r.sit),
        winRate: rt(r.won, r.apo),
        validWin: rt(r.won, r.valid),
      });
    });

  const live = rows.filter((r) => r.months.length > 0);
  const rt = (a, b) => (b ? a / b : '');
  const tAgencies = live.length;
  const tActive = live.filter((r) => r.active).length;
  const tLead = live.reduce((s, r) => s + r.lead, 0);
  const tApo = live.reduce((s, r) => s + r.apo, 0);
  const tSit = live.reduce((s, r) => s + r.sit, 0);
  const tValid = live.reduce((s, r) => s + r.valid, 0);
  const tInvalid = live.reduce((s, r) => s + r.invalid, 0);
  const tWon = live.reduce((s, r) => s + r.won, 0);
  const tAmount = live.reduce((s, r) => s + r.amount, 0);
  const tExtra = live.reduce((s, r) => s + r.extra, 0);
  const tExtraAmount = live.reduce((s, r) => s + r.extraAmount, 0);
  const total = {
    agencies: tAgencies,
    active: tActive,
    rate: rt(tActive, tAgencies),
    lead: tLead,
    apo: tApo,
    sit: tSit,
    valid: tValid,
    invalid: tInvalid,
    won: tWon,
    amount: tAmount,
    extra: tExtra,
    extraAmount: tExtraAmount,
    validRate: rt(tValid, tSit),
    winRate: rt(tWon, tApo),
    validWin: rt(tWon, tValid),
  };
  const monthly = months.map((ym) => {
    let agenciesN = 0;
    let active = 0;
    rows.forEach((r) => {
      if (r.months.indexOf(ym) >= 0) agenciesN++;
      if (r.activeMonths.indexOf(ym) >= 0) active++;
    });
    return { month: ym, agencies: agenciesN, active, now: ym === ymNow(), future: ym > ymNow() };
  });

  return {
    from,
    to,
    months,
    rows,
    total,
    monthly,
    meta: { backend: 'supabase', today },
  };
}

function monthEndYmd(ym) {
  return monthBounds(ym).to;
}

function initOnlyRate(feeRule) {
  const m = String(feeRule || '').match(/初期費用の\s*(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) / 100 : null;
}

function tierRate(tiers, n) {
  for (const [maxN, r] of tiers) {
    if (n <= maxN) return r;
  }
  return tiers[tiers.length - 1][1];
}

function appFeePayouts({ agencies, custs, feeRows, scheduledPays, prices, recordStartYm, fromYm, toYm, month }) {
  const today = todayYmd();
  const nowYm = ymNow();
  const payMonth = ymOk(month) ? String(month).trim() : nowYm;
  const startYm = ymOk(recordStartYm) ? String(recordStartYm).trim() : '';

  const agByName = {};
  (agencies || []).forEach((a) => {
    if (a && a.name) agByName[a.name] = a;
  });

  // Build pay lookup by pay.key
  const payByKey = {};
  (scheduledPays || []).forEach((p) => {
    if (p && p.key) payByKey[p.key] = p;
  });

  // Build agency fee lines for customers with an agency
  const lines = [];
  const initCountByAgMonth = {};
  const agCusts = (custs || [])
    .filter((c) => c && c.name && c.agency && c.kind !== 'トライアル')
    .sort((a, b) => String(a.contract || '').localeCompare(String(b.contract || '')));

  let firstYm = addYm(nowYm, -3);
  agCusts.forEach((c) => {
    const ag = agByName[c.agency] || { name: c.agency, feeRule: '' };
    const initOnly = initOnlyRate(ag.feeRule);
    const contractYm = c.contract ? String(c.contract).slice(0, 7) : '';
    if (contractYm && ymOk(contractYm) && contractYm < firstYm) firstYm = contractYm;

    // Initial fee line
    const initAmt = Number(c.init) || 0;
    if (initAmt > 0 || c.paid) {
      const payKey = c.name + '|初期費用|1';
      const p = payByKey[payKey];
      const depositDate = (p && (p.actual || p.date)) || c.paid || c.contract || '';
      const depYm = depositDate ? String(depositDate).slice(0, 7) : '';
      const payoutMonth = depYm && ymOk(depYm) ? addYm(depYm, 1) : '';
      const cntKey = `${c.agency}|${depYm}`;
      const idx = (initCountByAgMonth[cntKey] = (initCountByAgMonth[cntKey] || 0) + 1);
      const base = initOnly != null ? Math.round(initAmt / (1 + FEE.TAX)) : FEE.INIT_EX;
      const rate = initOnly != null ? initOnly : tierRate(FEE.INIT_TIERS, idx);
      const fee = Math.round(base * rate);
      const payState = p ? p.state : depositDate && depositDate <= today ? '入金済み（自動）' : '予定';
      const received = payState === '確認済み' || payState === '入金済み（自動）';
      const oldPay = payState === '記録の前';
      lines.push({
        payKey,
        customer: c.name,
        agency: c.agency,
        kind: '初期費用',
        detail: `${idx}件目`,
        feeMonth: depYm || contractYm,
        depositDate,
        payoutMonth,
        expected: (p && p.date) || depositDate,
        expectedPayout: payoutMonth,
        method: (p && p.method) || c.initPay || '',
        payState,
        received,
        oldPay,
        noPay: false,
        payable: received && !oldPay && fee > 0 && !!payoutMonth,
        base,
        rate,
        fee,
        note: '',
      });
    }

    // Subscription lines (skip if initOnly agency rule)
    const feeInc = planPriceOf(prices, c);
    if (initOnly == null && feeInc > 0 && contractYm && ymOk(contractYm)) {
      const base = Math.round(feeInc / (1 + FEE.TAX));
      const endYm = (c.state === '終了' || c.state === '解約予定') && c.end ? String(c.end).slice(0, 7) : '';
      const agEndYm = ag.end ? String(ag.end).slice(0, 7) : '';
      for (let n = 1; n <= 24; n++) {
        const feeMonth = addYm(contractYm, n - 1);
        if (feeMonth > addYm(nowYm, 2)) break;
        if (endYm && feeMonth > endYm) break;
        if (agEndYm && feeMonth > agEndYm) break;
        const payKey = `${c.name}|月額|${n}`;
        const p = payByKey[payKey];
        const depositDate = (p && (p.actual || p.date)) || '';
        const depYm = depositDate ? String(depositDate).slice(0, 7) : feeMonth;
        const payoutMonth = ymOk(depYm) ? addYm(depYm, 1) : '';
        const rate = tierRate(FEE.SUB_TIERS, n);
        const fee = Math.round(base * rate);
        const payState = p ? p.state : feeMonth < nowYm ? '記録の前' : '予定';
        const received = payState === '確認済み' || payState === '入金済み（自動）';
        const oldPay = payState === '記録の前';
        lines.push({
          payKey,
          customer: c.name,
          agency: c.agency,
          kind: '月額',
          detail: `${n}か月目`,
          feeMonth,
          depositDate,
          payoutMonth,
          expected: (p && p.date) || '',
          expectedPayout: payoutMonth,
          method: (p && p.method) || c.feePay || '',
          payState,
          received,
          oldPay,
          noPay: false,
          payable: received && !oldPay && fee > 0 && !!payoutMonth,
          base,
          rate,
          fee,
          note: '',
        });
      }
    }
  });

  // Group feeRows by pay_month -> agency
  const recs = {};
  (feeRows || []).forEach((r) => {
    if (!r.pay_month || !r.agency) return;
    if (!recs[r.pay_month]) recs[r.pay_month] = {};
    recs[r.pay_month][r.agency] = {
      adj: r.adjust_incl_tax == null ? 0 : Number(r.adjust_incl_tax),
      paid: r.paid_incl_tax == null ? '' : Number(r.paid_incl_tax),
      paidDate: r.paid_on || '',
      memo: r.memo || '',
    };
  });

  const byAgencySummary = (subset) => {
    const map = {};
    subset.forEach((x) => {
      const a = map[x.agency] || (map[x.agency] = { agency: x.agency, initN: 0, init: 0, subN: 0, sub: 0, ex: 0, tax: 0, inc: 0, note: '' });
      if (x.kind === '初期費用') {
        a.initN++;
        a.init += x.fee;
      } else {
        a.subN++;
        a.sub += x.fee;
      }
      a.ex += x.fee;
    });
    return Object.keys(map)
      .sort((a, b) => a.localeCompare(b, 'ja'))
      .map((k) => {
        const a = map[k];
        a.tax = Math.round(a.ex * FEE.TAX);
        a.inc = a.ex + a.tax;
        return a;
      });
  };

  const monthPay = (m) => {
    const dueDate = monthEndYmd(m);
    const mRecs = recs[m] || {};
    const calc = byAgencySummary(lines.filter((x) => x.payable && x.payoutMonth === m));
    const rows = calc.map((r) => {
      const x = mRecs[r.agency] || {};
      const adj = Number(x.adj) || 0;
      const due = r.inc + adj;
      const hasPaid = x.paidDate || (x.paid !== undefined && x.paid !== '');
      const state = hasPaid ? (Number(x.paid || 0) >= due ? '支払い済み' : '一部') : due ? '未払い' : '';
      const before = !!(startYm && m < startYm);
      const overdue = !before && due > 0 && (state === '未払い' || state === '一部') && today > dueDate;
      return Object.assign({}, r, {
        adj,
        due,
        paid: x.paid === undefined ? '' : x.paid,
        paidDate: x.paidDate || '',
        memo: x.memo || '',
        state,
        overdue,
        dueDate,
      });
    });
    Object.keys(mRecs).forEach((a) => {
      if (rows.some((r) => r.agency === a)) return;
      const x = mRecs[a];
      const adj = Number(x.adj) || 0;
      const hasPaid = x.paidDate || (x.paid !== undefined && x.paid !== '');
      const state = hasPaid ? (Number(x.paid || 0) >= adj ? '支払い済み' : '一部') : adj ? '未払い' : '';
      const before = !!(startYm && m < startYm);
      const overdue = !before && adj > 0 && (state === '未払い' || state === '一部') && today > dueDate;
      rows.push({
        agency: a,
        initN: 0,
        init: 0,
        subN: 0,
        sub: 0,
        ex: 0,
        tax: 0,
        inc: 0,
        note: '',
        adj,
        due: adj,
        paid: x.paid === undefined ? '' : x.paid,
        paidDate: x.paidDate || '',
        memo: x.memo || '',
        state,
        overdue,
        dueDate,
      });
    });
    return rows;
  };

  const { from, to } = resolveRange(fromYm, toYm, addYm(firstYm, 1), addYm(nowYm, 2));
  const seen = new Set();
  lines.forEach((x) => {
    if (x.payable) seen.add(x.payoutMonth);
  });
  Object.keys(recs).forEach((m) => seen.add(m));
  const overdue = [];
  [...seen].sort().forEach((m) => {
    if (m >= nowYm) return;
    monthPay(m)
      .filter((r) => r.overdue)
      .forEach((r) => overdue.push({ month: m, agency: r.agency, due: r.due, paid: r.paid, state: r.state, dueDate: r.dueDate }));
  });

  const sumOf = (list, k) => list.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const months = ymRange(from, to).map((m) => {
    const rows = monthPay(m);
    const byAgency = {};
    rows.forEach((r) => {
      if (r.due) byAgency[r.agency] = r.due;
    });
    const waitLines = lines.filter((x) => !x.received && x.fee > 0 && x.expectedPayout === m);
    return {
      month: m,
      dueDate: monthEndYmd(m),
      initN: sumOf(rows, 'initN'),
      init: sumOf(rows, 'init'),
      subN: sumOf(rows, 'subN'),
      sub: sumOf(rows, 'sub'),
      inc: sumOf(rows, 'inc'),
      due: sumOf(rows, 'due'),
      paid: sumOf(rows, 'paid'),
      left: rows.filter((r) => r.state === '未払い' || r.state === '一部').length,
      overdue: rows.some((r) => r.overdue),
      before: !!(startYm && m < startYm),
      wait: sumOf(byAgencySummary(waitLines), 'inc'),
      waitN: waitLines.length,
      byAgency,
      now: m === nowYm,
      future: m > nowYm,
      note: rows.map((r) => r.note).filter(Boolean).join('／'),
    };
  });

  const year = agCusts.map((c) => {
    const ag = agByName[c.agency] || { name: c.agency, feeRule: '' };
    const initOnly = initOnlyRate(ag.feeRule);
    const feeInc = planPriceOf(prices, c);
    const priceEx = Math.round(feeInc / (1 + FEE.TAX));
    const contractYm = c.contract ? String(c.contract).slice(0, 7) : '';
    const atMonth =
      contractYm && ymOk(contractYm)
        ? Math.max(1, (Number(nowYm.slice(0, 4)) - Number(contractYm.slice(0, 4))) * 12 + (Number(nowYm.slice(5, 7)) - Number(contractYm.slice(5, 7))) + 1)
        : '';
    const initLine = lines.find((l) => l.customer === c.name && l.kind === '初期費用');
    const initFee = initLine ? initLine.fee : 0;
    const mArr = [];
    let subSum = 0;
    for (let k = 1; k <= 12; k++) {
      const v = initOnly != null || !priceEx ? 0 : Math.round(priceEx * tierRate(FEE.SUB_TIERS, k));
      mArr.push(v);
      subSum += v;
    }
    return {
      agency: c.agency,
      customer: c.name,
      contract: c.contract || '',
      atMonth,
      plan: c.plan == null ? '' : String(c.plan),
      price: priceEx,
      initMonth: initLine ? initLine.feeMonth : '',
      initRate: initLine ? initLine.rate : '',
      initFee,
      months: mArr,
      sub: subSum,
      total: initFee + subSum,
      note: '',
    };
  });

  return {
    month: payMonth,
    dueDate: monthEndYmd(payMonth),
    depositMonth: addYm(payMonth, -1),
    today,
    nowYm,
    recordStart: startYm,
    pay: monthPay(payMonth),
    detail: lines.filter((x) => x.payable && x.payoutMonth === payMonth),
    old: lines.filter((x) => x.oldPay && x.fee > 0 && x.payoutMonth === payMonth),
    nopay: lines.filter((x) => x.noPay && x.fee > 0 && x.feeMonth <= nowYm),
    waiting: lines
      .filter((x) => !x.received && !x.noPay && x.fee > 0 && x.feeMonth <= nowYm)
      .sort((a, b) => (a.expected || '9999').localeCompare(b.expected || '9999') || a.customer.localeCompare(b.customer, 'ja')),
    overdue,
    months,
    from,
    to,
    year,
    tax: FEE.TAX,
    meta: { backend: 'supabase' },
  };
}

const CRM_REF_GROUPS = ['紹介', 'セミナー・交流会', 'そのほか', 'リード元なし'];

function appReferrals({ custs, reqs, prices }) {
  const thisYm = ymNow();
  const from3 = addYm(thisYm, -2);
  const to = thisYm;
  const prodCusts = (custs || []).filter((c) => c && c.name && c.kind !== 'トライアル');
  const custNorm = {};
  prodCusts.forEach((c) => {
    custNorm[normName(c.name)] = c.name;
  });

  const act = appCustomerActivity({ custs: prodCusts, reqs, fromYm: from3, toYm: to });
  const actBy = {};
  act.rows.forEach((r) => {
    actBy[r.name] = r;
  });

  const routeOf = (c) => {
    const ag = String(c.agency || '').trim();
    if (ag) return { source: '代理店の紹介', detail: ag };
    const src = String(c.source || '').trim();
    if (!src) return { source: '（リード元なし）', detail: '' };
    const parts = src.split(/[:：]/);
    if (parts.length > 1) return { source: parts[0].trim(), detail: parts.slice(1).join('：').trim() };
    return { source: src, detail: '' };
  };
  const groupOf = (s) => {
    if (s === '代理店の紹介' || s === '紹介') return CRM_REF_GROUPS[0];
    if (/セミナー|交流会/.test(s)) return CRM_REF_GROUPS[1];
    if (s === '（リード元なし）') return CRM_REF_GROUPS[3];
    return CRM_REF_GROUPS[2];
  };

  const months = ymRange(addYm(thisYm, -11), thisYm);
  const monthly = months.map((m) => {
    const x = { month: m };
    CRM_REF_GROUPS.forEach((g) => {
      x[g] = 0;
    });
    return x;
  });

  const by = {};
  const total = { custs: 0, live: 0, useSum: 0, useN: 0 };
  prodCusts.forEach((c) => {
    const r = routeOf(c);
    const key = r.source + (r.detail ? '：' + r.detail : '');
    const g = groupOf(r.source);
    const b =
      by[key] ||
      (by[key] = {
        key,
        source: r.source,
        detail: r.detail,
        group: g,
        fromCustomer: !!(r.detail && custNorm[normName(r.detail)]),
        custs: 0,
        live: 0,
        ending: 0,
        ended: 0,
        jobs3: 0,
        useSum: 0,
        useN: 0,
        mrr: 0,
        names: [],
      });
    const st = String(c.state || '').trim();
    b.custs++;
    b.names.push(c.name);
    total.custs++;
    if (st === '終了') b.ended++;
    else {
      b.live++;
      total.live++;
      if (st === '解約予定') b.ending++;
      b.mrr += planPriceOf(prices, c);
      const a = actBy[c.name];
      if (a) {
        b.jobs3 += Number(a.jobs) || 0;
        if (a.use !== '' && a.use != null) {
          b.useSum += a.use;
          b.useN++;
          total.useSum += a.use;
          total.useN++;
        }
      }
    }
    const m = String(c.contract || '').slice(0, 7);
    const mi = months.indexOf(m);
    if (mi >= 0) monthly[mi][g]++;
  });

  const rows = Object.keys(by)
    .map((k) => Object.assign(by[k], { use: by[k].useN ? by[k].useSum / by[k].useN : '' }))
    .sort((a, b) => b.custs - a.custs || b.live - a.live || a.key.localeCompare(b.key, 'ja'));
  const refRows = rows.filter((r) => r.group === CRM_REF_GROUPS[0]);
  const refUseSum = refRows.reduce((a, r) => a + r.useSum, 0);
  const refUseN = refRows.reduce((a, r) => a + r.useN, 0);

  return {
    from3,
    to,
    groups: CRM_REF_GROUPS,
    months,
    monthly,
    rows,
    total: {
      custs: total.custs,
      live: total.live,
      use: total.useN ? total.useSum / total.useN : '',
      ref: refRows.reduce((n, r) => n + r.custs, 0),
      refLive: refRows.reduce((n, r) => n + r.live, 0),
      refUse: refUseN ? refUseSum / refUseN : '',
    },
    meta: { backend: 'supabase' },
  };
}

module.exports = {
  appAnalysis,
  appRevenue,
  appChurn,
  appCustomerActivity,
  appAgencyStats,
  appFeePayouts,
  appReferrals,
  ymOk,
  ymNow,
  addYm,
  monthBounds,
};
