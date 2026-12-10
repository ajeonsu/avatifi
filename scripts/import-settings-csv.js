#!/usr/bin/env node
/**
 * Import real client settings & rules from 設定.csv into Supabase preview.
 * Usage:
 *   node scripts/import-settings-csv.js            (dry-run)
 *   node scripts/import-settings-csv.js --apply    (writes to Supabase)
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const envPath = path.join(ROOT, '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const sb = require('../api/supabaseClient');
const { CRM_ROLES, ruleArrayToDb } = require('../api/crmDefs');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQ = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      // skip
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function cleanNumStr(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (/^\d+\.0$/.test(s)) return s.slice(0, -2);
  return s;
}

function cleanDate(v) {
  const m = String(v == null ? '' : v).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function extractSettings(csvRows) {
  const header = csvRows[0] || [];
  const colOf = (name) => header.findIndex((h) => String(h || '').trim() === name);

  const iHol = colOf('祝日（自動）');
  const iComp = colOf('会社の休み（手で書く）');
  const iSales = colOf('営業の名前（手で書く）');
  const iSalesLink = colOf('専用リンク（自動）');
  const iPlan = colOf('プラン（本数／種類＋本数）');
  const iPrice = colOf('月額（税込）');
  const iCostLabel = colOf('原価と稼働の前提');
  const iCostVal = colOf('値');
  const iService = colOf('サービス');
  const iServiceProd = colOf('台帳で作る（○）');
  const iSource = colOf('経路');
  const iResult = colOf('商談結果');
  const iResultCat = colOf('数え方');
  const iRuleStart = colOf('支払い方法');
  const iUser = colOf('システムを使う人');
  const iOptStart = header.findIndex((h) => String(h || '').trim() === '管理システムの前提');

  const dataRows = csvRows.slice(1);
  const holidays = [];
  const company = [];
  const sales = [];
  const prices = [];
  const costs = [];
  const services = [];
  const sources = [];
  const results = [];
  const rules = [];
  const users = [];
  const options = {};

  for (const r of dataRows) {
    const get = (idx) => (idx >= 0 && idx < r.length ? String(r[idx] == null ? '' : r[idx]).trim() : '');

    const h = cleanDate(get(iHol));
    if (h) holidays.push(h);

    const comp = cleanDate(get(iComp));
    if (comp) company.push(comp);

    const sName = get(iSales);
    if (sName) sales.push({ name: sName, link: get(iSalesLink) });

    const plan = cleanNumStr(get(iPlan));
    if (plan) {
      const pRaw = cleanNumStr(get(iPrice));
      prices.push([plan, pRaw === '' ? '' : Number(pRaw)]);
    }

    const cLabel = get(iCostLabel);
    if (cLabel) {
      const cRaw = cleanNumStr(get(iCostVal));
      costs.push([cLabel, cRaw === '' ? '' : Number(cRaw)]);
    }

    const sv = get(iService);
    if (sv) services.push({ name: sv, production: get(iServiceProd) === '○' });

    const src = get(iSource);
    if (src) sources.push(src);

    const resName = get(iResult);
    if (resName) results.push({ name: resName, cat: get(iResultCat) });

    if (iRuleStart >= 0) {
      const method = get(iRuleStart);
      if (method) {
        rules.push([
          method,
          cleanNumStr(get(iRuleStart + 1)),
          cleanNumStr(get(iRuleStart + 2)),
          cleanNumStr(get(iRuleStart + 3)),
          cleanNumStr(get(iRuleStart + 4)),
          get(iRuleStart + 5),
          cleanNumStr(get(iRuleStart + 6)),
          get(iRuleStart + 7),
          cleanNumStr(get(iRuleStart + 8)),
          get(iRuleStart + 9),
        ]);
      }
    }

    if (iUser >= 0) {
      const uName = get(iUser);
      if (uName) {
        const roles = get(iUser + 1)
          .split(/[・,、\s/／]+/)
          .map((x) => x.trim())
          .filter((x) => CRM_ROLES.indexOf(x) >= 0);
        const active = get(iUser + 2) === '○';
        const issued = cleanDate(get(iUser + 3));
        users.push({ name: uName, roles, active, issued });
      }
    }

    if (iOptStart >= 0) {
      const ok = get(iOptStart);
      const ov = get(iOptStart + 1);
      if (ok === 'KPIの金額に入れる月額の月数' && ov) options.kpiMonths = Number(ov) || 3;
      if (ok === '入金の確認を始めた月' && ov) options.recordStart = ov.slice(0, 7);
    }
  }
  options.appUrl = 'https://avatifi.vercel.app/';

  return {
    holidays: [...new Set(holidays)].sort(),
    company: [...new Set(company)].sort(),
    sales,
    prices,
    costs,
    services,
    sources,
    results,
    rules,
    users,
    options,
  };
}

async function upsertSetting(key, value) {
  const existing = await sb.select('app_settings', `key=eq.${encodeURIComponent(key)}&select=key&limit=1`);
  const payload = { key, value, updated_at: new Date().toISOString(), updated_by: 'settings-import' };
  if (Array.isArray(existing) && existing[0]) {
    await sb.update('app_settings', `key=eq.${encodeURIComponent(key)}`, payload);
  } else {
    await sb.insert('app_settings', [payload]);
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const csvPath = path.join(ROOT, 'fixtures', 'client-ledger-csv', '設定.csv');
  if (!fs.existsSync(csvPath)) {
    throw new Error('Missing ' + csvPath);
  }
  const rows = parseCsv(fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, ''));
  const data = extractSettings(rows);

  console.log(
    JSON.stringify(
      {
        mode: apply ? 'APPLY' : 'DRY-RUN',
        counts: {
          holidays: data.holidays.length,
          company: data.company.length,
          sales: data.sales.length,
          prices: data.prices.length,
          costs: data.costs.length,
          services: data.services.length,
          sources: data.sources.length,
          results: data.results.length,
          rules: data.rules.length,
          users: data.users.length,
        },
        options: data.options,
        sampleRule: data.rules[0],
        users: data.users.map((u) => ({ name: u.name, roles: u.roles, active: u.active })),
      },
      null,
      2
    )
  );

  if (!apply) return;
  if (!sb.configured()) throw new Error('Supabase env not configured');

  await upsertSetting('services', data.services);
  await upsertSetting('sources', data.sources);
  await upsertSetting('results', data.results);
  await upsertSetting('prices', data.prices);
  await upsertSetting('costs', data.costs);
  await upsertSetting('sales', data.sales);
  await upsertSetting('company', data.company);
  await upsertSetting('options', data.options);

  // Replace payment_rules with all 10 client rules
  const oldRules = await sb.select('payment_rules', 'select=id&limit=500');
  for (const r of Array.isArray(oldRules) ? oldRules : []) {
    await sb.del('payment_rules', `id=eq.${r.id}`);
  }
  if (data.rules.length) {
    await sb.insert(
      'payment_rules',
      data.rules.map((r) => ruleArrayToDb(r))
    );
  }

  // Upsert holidays (ignore duplicates)
  if (data.holidays.length) {
    await sb.rest('holidays', {
      method: 'POST',
      query: 'on_conflict=day',
      body: data.holidays.map((day) => ({ day })),
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
  }

  // Upsert client team users without touching existing `preview` admin user
  const existingUsers = await sb.select('app_users', 'select=id,name,roles,active&limit=500');
  const byName = {};
  (Array.isArray(existingUsers) ? existingUsers : []).forEach((u) => {
    byName[u.name] = u;
  });
  for (const u of data.users) {
    const hit = byName[u.name];
    if (hit) {
      await sb.update('app_users', `id=eq.${hit.id}`, {
        roles: u.roles,
        active: u.active,
      });
    } else {
      await sb.insert('app_users', [
        {
          name: u.name,
          roles: u.roles,
          active: u.active,
          passphrase_hash: null,
          key_issued_at: u.issued ? `${u.issued}T00:00:00Z` : null,
        },
      ]);
    }
  }
  // Clean up test smoke user if present
  if (byName['スモーク人']) {
    await sb.del('app_users', `id=eq.${byName['スモーク人'].id}`);
  }

  console.log('Settings import applied successfully.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
