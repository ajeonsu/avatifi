/**
 * CJS mirror of src/config/featureFlags.ts for Vercel api/*.js.
 * Defaults match v1 hybrid recommendation — see docs/HYBRID-INTEGRATIONS.md.
 */

const CLAUDE_STATUSES = ['聞き返し中', '台本づくり', '社内確認待ち', '納品済み'];
const CLAUDE_API_FOLDERS = ['02_台本', '03_納品'];

function envFlag(env, name, defaultOn) {
  const raw = env[name];
  if (raw == null || raw === '') return defaultOn;
  return raw === '1' || String(raw).toLowerCase() === 'true' || String(raw).toLowerCase() === 'yes';
}

function loadFeatureFlags(env = process.env) {
  return {
    hybridForms: envFlag(env, 'CRM_HYBRID_FORMS', true),
    hybridDrive: envFlag(env, 'CRM_HYBRID_DRIVE', true),
    hybridClaude: envFlag(env, 'CRM_HYBRID_CLAUDE', true),
    replaceForms: envFlag(env, 'CRM_REPLACE_FORMS', false),
    replaceDrive: envFlag(env, 'CRM_REPLACE_DRIVE', false),
    ocrEnabled: envFlag(env, 'CRM_OCR_ENABLED', false),
    crmMock: envFlag(env, 'CRM_MOCK', false),
  };
}

/** Live Script Property names (client Apps Script) — never log secret values. */
function integrationEnvStatus(env = process.env) {
  const has = (k) => !!(String(env[k] || '').trim());
  return {
    // Prefer CRM_* names on Vercel; accept GAS-style aliases when pasted later
    claudeToken: has('CRM_CLAUDE_API_TOKEN') || has('API_TOKEN'),
    formId: has('CRM_FORM_ID') || has('FORM_ID'),
    recFormId: has('CRM_REC_FORM_ID') || has('REC_FORM_ID'),
    rootFolderId: has('CRM_ROOT_FOLDER_ID') || has('ROOT_FOLDER_ID'),
    spreadsheetId: has('CRM_SPREADSHEET_ID') || has('SPREADSHEET_ID'),
    formsWebhookSecret: has('CRM_FORMS_WEBHOOK_SECRET'),
    supabase: !!(String(env.SUPABASE_URL || '').trim() && (
      String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim() || String(env.SUPABASE_ANON_KEY || '').trim()
    )),
  };
}

function claudeToken(env = process.env) {
  return String(env.CRM_CLAUDE_API_TOKEN || env.API_TOKEN || '').trim();
}

function formId(env = process.env) {
  return String(env.CRM_FORM_ID || env.FORM_ID || '').trim();
}

function recFormId(env = process.env) {
  return String(env.CRM_REC_FORM_ID || env.REC_FORM_ID || '').trim();
}

function rootFolderId(env = process.env) {
  return String(env.CRM_ROOT_FOLDER_ID || env.ROOT_FOLDER_ID || '').trim();
}

module.exports = {
  CLAUDE_STATUSES,
  CLAUDE_API_FOLDERS,
  loadFeatureFlags,
  integrationEnvStatus,
  claudeToken,
  formId,
  recFormId,
  rootFolderId,
};
