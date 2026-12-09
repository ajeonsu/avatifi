/**
 * Vercel route: GET/POST /api/integrations/drive
 * Status + stub for Drive folder helpers (OCR/photo/putFile path).
 * Needs ROOT_FOLDER_ID from Apps Script Script Properties.
 */
const {
  loadFeatureFlags,
  integrationEnvStatus,
  rootFolderId,
} = require('../featureFlags');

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
  const root = rootFolderId();

  if (req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      service: 'avatifi-drive-hybrid',
      hybridDrive: flags.hybridDrive,
      ocrEnabled: flags.ocrEnabled,
      wired: !!root,
      ready: !!root && envStatus.supabase,
      env: {
        rootFolderId: envStatus.rootFolderId,
        supabase: envStatus.supabase,
      },
      rootFolderUrl: root
        ? 'https://drive.google.com/drive/folders/' + root
        : null,
      folders: ['00_初期設定', '01_依頼', '02_台本', '03_納品'],
      note: root
        ? 'ROOT_FOLDER_ID configured. Folder create / OCR / putFile still on GAS until Drive API service account is approved.'
        : 'Set CRM_ROOT_FOLDER_ID from Apps Script Script Properties.',
    });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'GET status or POST only' });
  }

  if (!flags.hybridDrive) {
    return sendJson(res, 503, { ok: false, error: 'Drive hybrid disabled (CRM_HYBRID_DRIVE=0)' });
  }

  if (!root) {
    return sendJson(res, 503, {
      ok: false,
      error: 'ROOT_FOLDER_ID not configured (set CRM_ROOT_FOLDER_ID)',
      meta: { ready: false, env: envStatus },
    });
  }

  return sendJson(res, 503, {
    ok: false,
    error: 'Drive API adapter not enabled yet (ROOT_FOLDER_ID present; Google auth / service account pending boss OK)',
    meta: { rootFolderConfigured: true },
  });
};
