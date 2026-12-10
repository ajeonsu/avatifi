/**
 * Payment schedule engine — GAS 営業.gs crmPayments_ / crmDepositDate_ / crmPaySummary_ parity.
 */

const { CRM_WEEKDAYS, CRM_MANUAL_PAY_METHODS, normalizeServices, planPriceOf } = require('./crmDefs');

function parseYmd(s) {
  if (!s) return null;
  if (s instanceof Date && !Number.isNaN(s.getTime())) {
    return new Date(s.getFullYear(), s.getMonth(), s.getDate());
  }
  const m = String(s).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900) return null;
  return new Date(y, mo - 1, d);
}

function fmtYmd(d) {
  if (!d) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addMonths(d, n) {
  const y = d.getFullYear();
  const m = d.getMonth() + n;
  const last = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d.getDate(), last));
}

function monthStart(ym) {
  const m = String(ym || '').trim().match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, 1);
}

function parseRule(r) {
  const arr = Array.isArray(r)
    ? r
    : [
        r.method,
        r.settle_from,
        r.settle_to,
        r.deposit_months_later,
        r.deposit_day,
        r.week_close,
        r.days_after_close,
        r.holiday_policy,
        r.min_transfer,
        r.note,
      ];
  const endNum = (v) => {
    const s = String(v == null ? '' : v).trim();
    return s === '末' ? 31 : Number(s) || 0;
  };
  const wdStr = String(arr[5] == null ? '' : arr[5]).trim();
  const wd = wdStr ? CRM_WEEKDAYS.indexOf(wdStr.charAt(0)) : -1;
  const day = String(arr[4] == null ? '' : arr[4]).trim();
  return {
    method: String(arr[0] == null ? '' : arr[0]).trim(),
    from: Number(arr[1]) || 0,
    to: endNum(arr[2]),
    addM: arr[3] === '' || arr[3] == null ? 0 : Number(arr[3]) || 0,
    day,
    wd,
    after: arr[6] === '' || arr[6] == null ? 0 : Number(arr[6]) || 0,
    holiday: String(arr[7] == null ? '' : arr[7]).trim() || 'そのまま',
    min: Number(arr[8]) || 0,
    note: String(arr[9] == null ? '' : arr[9]).trim(),
  };
}

function isHoliday(d, holidaySet) {
  const wd = d.getDay();
  if (wd === 0 || wd === 6) return true;
  return holidaySet.has(fmtYmd(d));
}

function adjustHoliday(d, policy, holidaySet) {
  if (!d) return null;
  if (policy !== '前営業日' && policy !== '翌営業日') return d;
  const step = policy === '前営業日' ? -1 : 1;
  let cur = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  for (let i = 0; i < 30; i++) {
    if (!isHoliday(cur, holidaySet)) return cur;
    cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + step);
  }
  return cur;
}

function depositDate(rules, method, charge, holidaySet) {
  const m = String(method || '').trim();
  if (!m) return { date: null, note: '支払い方法が空' };
  if (m === 'なし') return { date: null, note: '' };
  if (!charge) return { date: null, note: '決済日が空' };
  const mine = rules.filter((r) => r.method === m);
  if (!mine.length) return { date: null, note: '入金ルールが無い支払い方法（' + m + '）' };

  const dom = charge.getDate();
  let hit = mine.find((r) => r.wd >= 0);
  if (!hit) {
    hit = mine.find((r) => (!r.from || dom >= r.from) && (!r.to || dom <= r.to));
  }
  if (!hit) return { date: null, note: '入金ルールに当てはまらない（' + m + '）' };

  let dep;
  if (hit.wd >= 0) {
    // Weekly close: find next closing weekday on or after charge date, then add `after` days
    const diff = (hit.wd - charge.getDay() + 7) % 7;
    const closeDay = new Date(charge.getFullYear(), charge.getMonth(), charge.getDate() + diff);
    dep = new Date(closeDay.getFullYear(), closeDay.getMonth(), closeDay.getDate() + hit.after);
  } else if (hit.day === '当日') {
    dep = new Date(charge.getFullYear(), charge.getMonth(), charge.getDate());
  } else if (hit.day === '末') {
    dep = new Date(charge.getFullYear(), charge.getMonth() + hit.addM + 1, 0);
  } else {
    const dayNum = Number(hit.day) || charge.getDate();
    const last = new Date(charge.getFullYear(), charge.getMonth() + hit.addM + 1, 0).getDate();
    dep = new Date(charge.getFullYear(), charge.getMonth() + hit.addM, Math.min(dayNum, last));
  }
  dep = adjustHoliday(dep, hit.holiday, holidaySet);
  return { date: dep, note: '' };
}

function autoPay(method) {
  const m = String(method == null ? '' : method).trim();
  return !!m && m !== 'なし' && CRM_MANUAL_PAY_METHODS.indexOf(m) < 0;
}

function payState(r, conf, today, recordStart) {
  if (conf && conf.ok) return '確認済み';
  if (!r.date) return '日付が出ない';
  if (autoPay(r.method) && !(conf && conf.ng) && r.date <= today) return '入金済み（自動）';
  if (conf && conf.ng && r.date < today) return '過ぎた（未確認）';
  if (recordStart && r.date < recordStart) return '記録の前';
  if (r.date < today) return '過ぎた（未確認）';
  return '予定';
}

function scheduleOf(c, rules, holidaySet, from, to) {
  const rows = [];
  const base = { customer: c.name, service: c.service || '' };
  const dep = (m, ch) => depositDate(rules, m, ch, holidaySet);

  // 初期費用
  if (c.init > 0 && c.initPay !== 'なし') {
    const charge = c.paid || c.contract;
    const r = Object.assign(
      { key: c.name + '|初期費用|1', kind: '初期費用', n: 1, method: c.initPay || '', amount: c.init, charge },
      base
    );
    if (!charge) {
      r.date = null;
      r.note = '初期費用の入金日も契約日も空';
      rows.push(r);
    } else {
      const x = dep(c.initPay, charge);
      r.date = x.date;
      r.note = x.note;
      if (!r.date || (r.date >= from && r.date <= to)) rows.push(r);
    }
  }

  // 月額
  if (c.fee > 0 && c.feePay !== 'なし') {
    const first = c.firstCharge || c.contract;
    if (!first) {
      rows.push(
        Object.assign(
          {
            key: c.name + '|月額|1',
            kind: '月額',
            n: 1,
            method: c.feePay || '',
            amount: c.fee,
            charge: null,
            date: null,
            note: '月額の初回の決済日も契約日も空',
          },
          base
        )
      );
      return rows;
    }
    const stop = (c.state === '終了' || c.state === '解約予定') && c.end ? c.end : null;
    for (let n = 1; n <= 360; n++) {
      const charge = addMonths(first, n - 1);
      if (stop && charge > stop) break;
      if (charge > to) break;
      const x = dep(c.feePay, charge);
      if (x.date && (x.date < from || x.date > to)) continue;
      rows.push(
        Object.assign(
          {
            key: c.name + '|月額|' + n,
            kind: '月額',
            n,
            method: c.feePay || '',
            amount: c.fee,
            charge,
            date: x.date,
            note: x.note,
          },
          base
        )
      );
    }
  }
  return rows;
}

function nextDeposit(rules, method, group, holidaySet) {
  const now = group[0].date;
  const latest = group.reduce((m, r) => (r.charge && (!m || r.charge > m) ? r.charge : m), null) || now;
  for (let k = 1; k <= 70; k++) {
    const c = new Date(latest.getFullYear(), latest.getMonth(), latest.getDate() + k);
    const x = depositDate(rules, method, c, holidaySet);
    if (x.date && x.date > now) return x.date;
  }
  return null;
}

function applyMinimum(rows, rules, holidaySet) {
  const mins = {};
  rules.forEach((r) => {
    if (r.min > 0) mins[r.method] = r.min;
  });
  Object.keys(mins).forEach((method) => {
    const mine = rows.filter((r) => r.method === method && r.date);
    for (let guard = 0; guard < 60; guard++) {
      const dates = mine
        .map((r) => r.date.getTime())
        .filter((v, i, a) => a.indexOf(v) === i)
        .sort((a, b) => a - b);
      let moved = false;
      for (let i = 0; i < dates.length; i++) {
        const group = mine.filter((r) => r.date.getTime() === dates[i]);
        const total = group.reduce((s, r) => s + r.amount, 0);
        if (total >= mins[method]) continue;
        const next = nextDeposit(rules, method, group, holidaySet);
        if (!next) break;
        group.forEach((r) => {
          r.date = next;
          r.note =
            (r.note ? r.note + '／' : '') +
            '最低振込額（' +
            mins[method] +
            '円）に届かないので次の入金（' +
            fmtYmd(next) +
            '）へ繰り越し';
        });
        moved = true;
        break;
      }
      if (!moved) break;
    }
  });
  return rows;
}

function summarizePayments(rows) {
  const sum = {
    total: 0,
    ok: 0,
    auto: 0,
    confirmed: 0,
    late: 0,
    plan: 0,
    byMethod: {},
    byService: {},
    byMonth: {},
    count: rows.length,
    amount: 0,
  };
  rows.forEach((r) => {
    const amt = Number(r.amount) || 0;
    sum.amount += amt;
    if (r.state === '日付が出ない') return;
    sum.total += amt;
    if (r.state === '確認済み') {
      sum.ok += amt;
      sum.confirmed += amt;
    } else if (r.state === '入金済み（自動）') {
      sum.ok += amt;
      sum.auto += amt;
    } else if (r.state === '過ぎた（未確認）') {
      sum.late += amt;
    } else if (r.state === '予定') {
      sum.plan += amt;
    }
    const add = (o, k) => {
      o[k] = (o[k] || 0) + amt;
    };
    add(sum.byMethod, r.method || '（空）');
    add(sum.byService, r.service || '（空）');
    if (r.date) add(sum.byMonth, String(r.date).slice(0, 7));
  });
  return sum;
}

function computePayments({ custs, rulesRaw, holidaysRaw, payOverrides, servicesRaw, pricesRaw, recordStartYm, fromYm, toYm, todayYmd }) {
  const from = monthStart(fromYm);
  const toStart = monthStart(toYm || fromYm);
  if (!from || !toStart) throw new Error('月は 2026-11 の形で');
  const to = new Date(toStart.getFullYear(), toStart.getMonth() + 1, 0);
  const wide = new Date(from.getFullYear(), from.getMonth() - 3, 1);
  const today = parseYmd(todayYmd) || new Date();
  const recordStart = recordStartYm ? monthStart(String(recordStartYm).slice(0, 7)) : null;

  const rules = (Array.isArray(rulesRaw) ? rulesRaw : []).map(parseRule).filter((r) => r.method);
  const holidaySet = new Set(
    (Array.isArray(holidaysRaw) ? holidaysRaw : []).map((h) => String(typeof h === 'string' ? h : h.day || '').slice(0, 10)).filter(Boolean)
  );
  const services = normalizeServices(servicesRaw);
  const prices = Array.isArray(pricesRaw) ? pricesRaw : [];

  const conf = { byKey: {}, manual: [] };
  (Array.isArray(payOverrides) ? payOverrides : []).forEach((p) => {
    const key = String(p.key || '').trim();
    if (!key) return;
    const o = {
      key,
      customer: String(p.customer || '').trim(),
      kind: String(p.kind || '').trim(),
      n: p.n == null ? '' : p.n,
      date: parseYmd(p.date),
      amount: Number(p.amount) || 0,
      method: String(p.method || '').trim(),
      ok: !!p.ok,
      ng: !!p.ng,
      actual: parseYmd(p.actual),
      by: String(p.by || ''),
      memo: String(p.memo || ''),
      moved: parseYmd(p.moved),
    };
    if (key.charAt(0) === 'M') conf.manual.push(o);
    else conf.byKey[key] = o;
  });

  const contracts = (Array.isArray(custs) ? custs : [])
    .filter((c) => c && c.name)
    .map((c) => {
      const svName = String(c.service || '').trim();
      const sv = services.find((x) => x.name === svName);
      const production = !svName || (sv ? sv.production : false);
      let fee = Number(c.fee) || 0;
      if (!fee && production) fee = planPriceOf(prices, c);
      return {
        name: c.name,
        service: svName || (production ? 'Avatifi' : ''),
        production,
        state: String(c.state || '').trim(),
        kind: String(c.kind || '').trim(),
        contract: parseYmd(c.contract),
        end: parseYmd(c.end),
        init: Number(c.init) || 0,
        initPay: String(c.initPay || '').trim(),
        paid: parseYmd(c.paid),
        fee,
        feePay: String(c.feePay || '').trim(),
        firstCharge: parseYmd(c.firstCharge),
      };
    });

  let rows = [];
  contracts.forEach((c) => {
    rows = rows.concat(scheduleOf(c, rules, holidaySet, wide, to));
  });
  applyMinimum(rows, rules, holidaySet);

  rows.forEach((r) => {
    const c = conf.byKey[r.key];
    if (!c || !c.moved) return;
    r.note = (r.note ? r.note + '／' : '') + '入金予定日を手で変えた（もとは ' + (r.date ? fmtYmd(r.date) : '日付なし') + '）';
    r.date = c.moved;
  });

  rows = rows.filter((r) => !r.date || (r.date >= from && r.date <= to));

  conf.manual.forEach((m) => {
    const d = m.moved || m.date;
    if (d && (d < from || d > to)) return;
    rows.push({
      key: m.key,
      customer: m.customer,
      service: '',
      kind: m.kind || '手で足した入金',
      n: '',
      method: m.method,
      amount: m.amount,
      charge: null,
      date: d,
      note: '',
      manual: true,
    });
  });

  const out = rows
    .map((r) => {
      const c = conf.byKey[r.key] || (r.manual ? conf.manual.find((m) => m.key === r.key) : null);
      const state = payState(r, c, today, recordStart);
      return {
        key: r.key,
        customer: r.customer,
        service: r.service,
        kind: r.kind,
        n: r.n,
        method: r.method,
        amount: r.amount,
        charge: r.charge ? fmtYmd(r.charge) : '',
        date: r.date ? fmtYmd(r.date) : '',
        note: r.note || '',
        state,
        ok: !!(c && c.ok),
        received: state === '確認済み' || state === '入金済み（自動）',
        auto: autoPay(r.method),
        ng: !!(c && c.ng),
        moved: c && c.moved ? fmtYmd(c.moved) : '',
        actual: c && c.actual ? fmtYmd(c.actual) : '',
        by: c ? c.by : '',
        memo: c ? c.memo : '',
        manual: !!r.manual,
      };
    })
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.customer.localeCompare(b.customer, 'ja'));

  return {
    rows: out,
    summary: summarizePayments(out),
    rules: rules.map((r) => ({ method: r.method, note: r.note })),
  };
}

module.exports = {
  parseYmd,
  fmtYmd,
  addMonths,
  parseRule,
  depositDate,
  autoPay,
  payState,
  summarizePayments,
  computePayments,
};
