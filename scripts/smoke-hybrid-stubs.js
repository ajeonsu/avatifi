/**
 * Offline smoke for hybrid adapters + CSV import prep (no live secrets required).
 *   node scripts/smoke-hybrid-stubs.js
 */
const path = require('path');
const assert = require('assert');
const { handleClaudeBody, CLAUDE_STATUSES } = require('../api/integrations/claudeCore');
const { discoverJobs, normalizeCell, toDateYmd } = require('./lib/csvImport');
const { loadFeatureFlags } = require('../api/featureFlags');
const { normalizeRequestRow, waitingFor } = require('../api/integrations/formsCore');

async function testClaudeContract() {
  const noToken = await handleClaudeBody({ action: 'ping', token: 'x' }, {});
  assert.strictEqual(noToken.http, 503, 'missing token → 503');

  const env = { CRM_HYBRID_CLAUDE: '1', CRM_CLAUDE_API_TOKEN: 'test-token-not-real' };
  const bad = await handleClaudeBody({ action: 'ping', token: 'wrong' }, env);
  assert.strictEqual(bad.http, 401, 'wrong token → 401');
  assert.strictEqual(bad.payload.error, '合言葉が違います');

  const off = await handleClaudeBody(
    { action: 'ping', token: 'test-token-not-real' },
    { ...env, CRM_HYBRID_CLAUDE: '0' },
  );
  assert.strictEqual(off.http, 503);

  // Status allowlist without hitting Supabase: setStatus validation runs after supabase check.
  // Force supabase "configured" false → 503 before mutation.
  const noSb = await handleClaudeBody(
    { action: 'setStatus', token: 'test-token-not-real', id: 'R1', status: '制作中' },
    env,
  );
  assert.strictEqual(noSb.http, 503);
  assert.ok(CLAUDE_STATUSES.includes('台本づくり'));
}

function testFlags() {
  const f = loadFeatureFlags({});
  assert.strictEqual(f.hybridForms, true);
  assert.strictEqual(f.replaceForms, false);
  assert.strictEqual(f.ocrEnabled, false);
}

function testCsvFixtures() {
  const dir = path.join(__dirname, '..', 'fixtures', 'preview-seed-csv');
  const jobs = discoverJobs(dir);
  assert.ok(jobs && jobs.length >= 3, 'expected preview-seed CSVs');
  const byEntity = Object.fromEntries(jobs.map((j) => [j.entity, j]));
  assert.ok(byEntity.deal && byEntity.deal.rows.length >= 1);
  assert.ok(byEntity.cust && byEntity.cust.rows.length >= 1);
  assert.ok(byEntity.req && byEntity.req.rows.length >= 1);
  for (const j of jobs) {
    assert.deepStrictEqual(j.missingRequired, [], j.entity + ' missing required');
  }
  assert.strictEqual(toDateYmd('2026-11-04 00:00:00'), '2026-11-04');
  assert.strictEqual(toDateYmd('2026/09/19'), '2026-09-19');
  assert.strictEqual(normalizeCell('cust', 'fee', '39800.0').value, 39800);
  assert.strictEqual(normalizeCell('deal', 'lead_date', '2026-11-04 00:00:00').value, '2026-11-04');
}

function testFormsNormalize() {
  assert.strictEqual(waitingFor('受付'), '制作');
  assert.strictEqual(waitingFor('上限超過'), '営業');
  const row = normalizeRequestRow({
    id: 'テスト社-001',
    cust: 'テスト社',
    status: '受付',
    theme: 'dual-write smoke',
  });
  assert.ok(row);
  assert.strictEqual(row.id, 'テスト社-001');
  assert.strictEqual(row.waiting, '制作');
  assert.strictEqual(row.revisions, '0');
  assert.strictEqual(normalizeRequestRow({}), null);
}

async function main() {
  testFlags();
  testCsvFixtures();
  testFormsNormalize();
  await testClaudeContract();
  console.log(JSON.stringify({
    ok: true,
    checks: ['featureFlags', 'csvFixtures', 'formsNormalize', 'claudeContract'],
    note: 'Forms POST apply needs body.row; Claude mutates only when CRM_CLAUDE_API_TOKEN + Supabase set',
  }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
