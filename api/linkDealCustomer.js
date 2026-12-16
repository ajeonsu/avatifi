/**
 * Deal → customer link on 受注 — parity with 営業.gs crmLinkDeal_ / crmCustomerName_.
 * Does not create Drive folders (hybrid Drive still stubbed).
 */

const { normalizeServices } = require('./crmDefs');

function normName(name) {
  return String(name == null ? '' : name)
    .normalize('NFKC')
    .replace(/[\s　]/g, '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/（[^）]*）$|\([^)]*\)$/, '')
    .replace(/(様|さま|さん)$/, '');
}

function customerName(name) {
  const base = normName(name);
  return base ? base + '様' : '';
}

const VARIANTS = [
  '辺邊邉',
  '斉斎齋齊',
  '沢澤',
  '崎﨑埼碕嵜',
  '高髙',
  '浜濱',
  '島嶋嶌',
  '桜櫻',
  '竜龍',
  '国國',
  '富冨',
  '槙槇',
  '柳栁',
  '広廣',
  '恵惠',
  '真眞',
  '郎朗',
  '地池',
];

function similar(a, b) {
  if (!a || !b || a === b) return false;
  if (a.length !== b.length) {
    const s = a.length < b.length ? a : b;
    const l = a.length < b.length ? b : a;
    return s.length >= 3 && l.indexOf(s) === 0;
  }
  if (a.length < 3) return false;
  const at = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) at.push(i);
  if (at.length !== 1) return false;
  const i = at[0];
  if (i === a.length - 1) return true;
  return VARIANTS.some((v) => v.indexOf(a[i]) >= 0 && v.indexOf(b[i]) >= 0);
}

/**
 * @param {object} opts
 * @param {object} opts.deal - camelCase deal row (after won fields applied)
 * @param {object} opts.user - { name }
 * @param {object[]} opts.custs - existing customers (camelCase)
 * @param {object[]} opts.agencies
 * @param {object[]|any} opts.servicesRaw
 * @param {(patch: object) => Promise<object>} opts.insertCustomer
 * @param {(name: string, patch: object) => Promise<object|null>} opts.updateCustomer
 * @param {(id: string, patch: object) => Promise<object>} opts.updateDeal
 */
async function linkWonDeal(opts) {
  const deal = opts.deal || {};
  const user = opts.user || {};
  const custs = Array.isArray(opts.custs) ? opts.custs : [];
  const services = normalizeServices(opts.servicesRaw);
  const svcName = String(deal.wonService || deal.proposal || '').trim();
  const svc = services.find((s) => s.name === svcName);
  const production = !svcName || (svc ? !!svc.production : false);
  const notes = [];

  const isProd = (c) => {
    const sn = String((c && c.service) || '').trim();
    if (!sn) return true;
    const s = services.find((x) => x.name === sn);
    return s ? !!s.production : false;
  };

  if (deal.customer) {
    const hit = custs.find((c) => c.name === deal.customer);
    if (hit) {
      if (!hit.deal && deal.id) {
        await opts.updateCustomer(hit.name, { deal: deal.id });
      }
      return {
        customerName: hit.name,
        created: false,
        notes: ['顧客タブの「' + hit.name + '」につないである'],
        dealPatch: {},
      };
    }
  }

  const base = customerName(deal.name);
  if (!base) throw new Error('お名前が空なので、顧客タブにつなげません');

  let name = base;
  const same = custs.find((c) => c.name === base);
  if (same) {
    if (isProd(same) === production && (production || String(same.service || '') === svcName)) {
      if (!same.deal && deal.id) await opts.updateCustomer(same.name, { deal: deal.id });
      const dealPatch = deal.customer === same.name ? {} : { customer: same.name };
      if (Object.keys(dealPatch).length) await opts.updateDeal(deal.id, dealPatch);
      return {
        customerName: same.name,
        created: false,
        notes: ['顧客タブにもう「' + same.name + '」がいたので、つなげただけ（中身は書き換えていない）'],
        dealPatch,
      };
    }
    name = base.replace(/様$/, '') + '様（' + (svcName || 'Avatifi') + '）';
    const second = custs.find((c) => c.name === name);
    if (second) {
      if (!second.deal && deal.id) await opts.updateCustomer(second.name, { deal: deal.id });
      const dealPatch = deal.customer === name ? {} : { customer: name };
      if (Object.keys(dealPatch).length) await opts.updateDeal(deal.id, dealPatch);
      return {
        customerName: name,
        created: false,
        notes: ['顧客タブの「' + name + '」につないだ（同じ人の2つ目の契約）'],
        dealPatch,
      };
    }
  }

  const similarHits = custs.filter((c) => similar(normName(c.name), normName(base)));
  const source = [deal.source, deal.sourceDetail].filter((x) => x).join('：');
  const patch = {
    name,
    company: deal.company || '',
    industry: deal.industry || '',
    service: svcName || '',
    state: '契約中',
    sales: deal.closer || deal.apoOwner || user.name || '',
    email: deal.email || '',
    source,
    deal: deal.id || '',
    init: deal.wonInit != null && String(deal.wonInit).trim() !== '' ? Number(deal.wonInit) || deal.wonInit : null,
    fee: deal.wonFee != null && String(deal.wonFee).trim() !== '' ? Number(deal.wonFee) || deal.wonFee : null,
  };

  let agencyNote = '';
  const agencyName = String(deal.sourceDetail || '').trim();
  if (agencyName && Array.isArray(opts.agencies)) {
    const ag = opts.agencies.find((a) => a.name === agencyName);
    if (ag) {
      patch.agency = ag.name;
      agencyNote = '「紹介した代理店」に ' + ag.name + ' を入れた（代理店フィーの対象）。';
    }
  }

  const clean = {};
  Object.keys(patch).forEach((k) => {
    if (patch[k] !== '' && patch[k] != null) clean[k] = patch[k];
  });
  clean.name = name;
  clean.state = '契約中';

  await opts.insertCustomer(clean);
  const dealPatch = { customer: name };
  await opts.updateDeal(deal.id, dealPatch);

  notes.push(
    '顧客タブに「' +
      name +
      '」を足した。' +
      agencyNote +
      '契約日・プランの本数・支払い方法は顧客の画面で入れる' +
      (similarHits.length
        ? '。※似た名前の顧客がいる：' + similarHits.map((c) => c.name).join('、') + '（同じ人なら片方を直す）'
        : '')
  );
  if (!production) {
    notes.push('このサービスは動画制作対象外のため、依頼フォーム／顧客フォルダは作りません（Drive連携は別途）');
  } else {
    notes.push('顧客フォルダの自動作成はまだ新CRM側で未接続です（Drive連携待ち）');
  }

  return { customerName: name, created: true, notes, dealPatch };
}

module.exports = {
  normName,
  customerName,
  similar,
  linkWonDeal,
};
