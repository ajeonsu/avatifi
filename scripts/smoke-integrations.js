/**
 * Smoke hybrid integrations with env from .env.local / process.env.
 * Does not print secrets.
 *
 *   node scripts/smoke-integrations.js
 */
const { handleClaudeBody } = require('../api/integrations/claudeCore');
const { loadFeatureFlags, integrationEnvStatus } = require('../api/featureFlags');
const sb = require('../api/supabaseClient');

async function main() {
  const flags = loadFeatureFlags();
  const env = integrationEnvStatus();
  const report = {
    flags,
    envConfigured: env,
    checks: {},
  };

  report.checks.supabasePing = await sb.ping();

  const token = process.env.CRM_CLAUDE_API_TOKEN || process.env.API_TOKEN || '';
  const bad = await handleClaudeBody({ action: 'ping', token: 'nope' });
  const ping = await handleClaudeBody({ action: 'ping', token });
  report.checks.claudeAuthReject = bad.http === 401;
  report.checks.claudePing = {
    http: ping.http,
    ok: !!(ping.payload && ping.payload.ok),
    requests: ping.payload && ping.payload.requests,
  };

  if (ping.payload && ping.payload.ok) {
    const list = await handleClaudeBody({ action: 'list', token, all: true });
    report.checks.claudeList = {
      http: list.http,
      count: list.payload && list.payload.requests ? list.payload.requests.length : 0,
    };
  }

  report.checks.formsIds = !!(env.formId && env.recFormId);
  report.checks.driveRoot = !!env.rootFolderId;
  report.ok =
    report.checks.supabasePing &&
    report.checks.supabasePing.ok &&
    report.checks.claudeAuthReject &&
    report.checks.claudePing.ok &&
    report.checks.formsIds &&
    report.checks.driveRoot;

  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
