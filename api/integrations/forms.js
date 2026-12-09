/**
 * Vercel route: POST /api/integrations/forms
 * Stub for Google Form → Supabase dual-write (v1 hybrid).
 * Live wiring needs FORM_ID / REC_FORM_ID (+ optional webhook secret) from Apps Script.
 *
 * Expected body (draft — finalize when GAS onFormSubmit adapter is pointed here):
 *   { secret?, formId, kind: 'request'|'recording', answers: { ... } }
 */
const {
  loadFeatureFlags,
  integrationEnvStatus,
  formId,
  recFormId,
} = require('../featureFlags');

function readBody(req) {
  if (req.body == null) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return req.body;
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(payload));
}

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const flags = loadFeatureFlags();
  const envStatus = integrationEnvStatus();

  if (req.method === 'GET') {
    const wired = !!(envStatus.formId && envStatus.recFormId);
    return sendJson(res, 200, {
      ok: true,
      service: 'avatifi-forms-hybrid',
      hybridForms: flags.hybridForms,
      wired,
      ready: wired && envStatus.supabase,
      env: {
        formId: envStatus.formId,
        recFormId: envStatus.recFormId,
        formsWebhookSecret: envStatus.formsWebhookSecret,
        supabase: envStatus.supabase,
      },
      note: wired
        ? 'Form IDs configured. Keep Google Forms on GAS for v1; point onFormSubmit dual-write here when ready.'
        : 'Set CRM_FORM_ID / CRM_REC_FORM_ID from Apps Script Script Properties.',
    });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'GET status or POST only' });
  }

  if (!flags.hybridForms) {
    return sendJson(res, 503, { ok: false, error: 'Forms hybrid disabled (CRM_HYBRID_FORMS=0)' });
  }

  const body = readBody(req);
  if (body === null) {
    return sendJson(res, 400, { ok: false, error: 'JSON が読めません' });
  }

  const secret = String(process.env.CRM_FORMS_WEBHOOK_SECRET || '').trim();
  if (secret && String(body.secret || '') !== secret) {
    return sendJson(res, 401, { ok: false, error: 'webhook secret mismatch' });
  }

  const configuredForm = formId();
  const configuredRec = recFormId();
  if (!configuredForm && !configuredRec) {
    return sendJson(res, 503, {
      ok: false,
      error: 'FORM_ID / REC_FORM_ID not configured (set CRM_FORM_ID / CRM_REC_FORM_ID)',
      meta: { ready: false, env: envStatus },
    });
  }

  // IDs present but dual-write mapper not finished — accept shape checks only.
  const kind = String(body.kind || '').trim() || 'request';
  const incomingFormId = String(body.formId || '').trim();
  if (incomingFormId) {
    const okId =
      (kind === 'recording' && configuredRec && incomingFormId === configuredRec) ||
      (kind !== 'recording' && configuredForm && incomingFormId === configuredForm) ||
      incomingFormId === configuredForm ||
      incomingFormId === configuredRec;
    if (!okId) {
      return sendJson(res, 400, { ok: false, error: 'formId does not match configured Form IDs' });
    }
  }

  // Accept webhook payload shape; dual-write insert lands when GAS onFormSubmit posts here.
  // Until then, acknowledge configured IDs without inventing request rows from partial answers.
  return sendJson(res, 202, {
    ok: true,
    accepted: true,
    applied: false,
    message: 'Form webhook accepted (IDs OK). Dual-write apply waits for GAS onFormSubmit → this route.',
    meta: {
      kind,
      formIdMatched: !!incomingFormId || !incomingFormId,
      answersKeys: body.answers && typeof body.answers === 'object' ? Object.keys(body.answers).length : 0,
      configuredForm: !!configuredForm,
      configuredRec: !!configuredRec,
    },
  });
};
