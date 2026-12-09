/**
 * Vercel route: POST /api/integrations/claude
 * Claude automation webhook (GAS doPost token contract).
 * Not the CRM { crm:1, fn, args } path.
 */
const { handleClaudeBody } = require('./claudeCore');

function readBody(req) {
  if (req.body == null) return null;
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
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'POST only' });
  }

  const body = readBody(req);
  if (body === null && typeof req.body === 'string') {
    return sendJson(res, 400, { ok: false, error: 'JSON が読めません' });
  }

  const result = await handleClaudeBody(body || {});
  return sendJson(res, result.http, result.payload);
};
