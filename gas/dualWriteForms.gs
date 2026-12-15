/**
 * Avatifi Forms → Supabase dual-write (paste into production Apps Script).
 *
 * Install:
 * 1. Apps Script project for true ledger (scriptId 1GiexHw… / 依頼台帳).
 * 2. File → New → Script, paste this whole file (or merge into 依頼台帳.gs).
 * 3. Script Properties → add:
 *      CRM_DUAL_WRITE_URL = https://avatifi.vercel.app/api/integrations/forms
 *      CRM_FORMS_WEBHOOK_SECRET = (optional; must match Vercel env if set)
 * 4. Patch onFormSubmit success path (after setValues) to call:
 *      dualWriteRequestRow_(v, answers);
 *    and in onRecordingSubmit_ end:
 *      dualWriteRecording_(id, memo, before === '録音待ち' && moved.moved > 0);
 * 5. Run dualWritePing_ once from editor to confirm 200.
 * 6. Submit a test 依頼 form (or dry row) and confirm row appears in Supabase.
 *
 * Sheet write stays source of truth. Failures here only log — never block Form→Sheet.
 */

function dualWriteUrl_() {
  return String(PropertiesService.getScriptProperties().getProperty('CRM_DUAL_WRITE_URL') || '').trim()
    || 'https://avatifi.vercel.app/api/integrations/forms';
}

function dualWriteSecret_() {
  return String(PropertiesService.getScriptProperties().getProperty('CRM_FORMS_WEBHOOK_SECRET') || '').trim();
}

function dualWriteFormId_() {
  return String(PropertiesService.getScriptProperties().getProperty('FORM_ID') || '').trim();
}

function dualWriteRecFormId_() {
  return String(PropertiesService.getScriptProperties().getProperty('REC_FORM_ID') || '').trim();
}

function dualWritePost_(payload) {
  const url = dualWriteUrl_();
  if (!url) {
    console.warn('dual-write: CRM_DUAL_WRITE_URL empty');
    return { ok: false, skipped: true };
  }
  const body = payload || {};
  const secret = dualWriteSecret_();
  if (secret) body.secret = secret;
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
    followRedirects: true,
  });
  const code = res.getResponseCode();
  const text = res.getContentText();
  if (code < 200 || code >= 300) {
    console.error('dual-write HTTP ' + code + ': ' + text);
    return { ok: false, code: code, text: text };
  }
  try {
    return { ok: true, code: code, json: JSON.parse(text) };
  } catch (err) {
    return { ok: true, code: code, text: text };
  }
}

/** Map Sheet row array `v` (REQ_HEADERS order / C.* indexes) to Supabase request row. */
function dualWriteRequestRow_(v, _answers) {
  try {
    if (!v || !v.length) return;
    const id = String(v[C.ID - 1] || '').trim();
    if (!id || id === '要確認') return;
    const status = String(v[C.STATUS - 1] || '受付').trim() || '受付';
    const waitingMap = {
      '受付': '制作',
      '聞き返し中': 'お客様',
      '台本づくり': '制作',
      '社内確認待ち': '青柳',
      '台本確認待ち': 'お客様',
      '録音待ち': 'お客様',
      '撮影待ち': 'お客様',
      '制作中': '制作',
      '納品済み': '完了',
      '上限超過': '営業',
      '保留': '完了',
      '取消': '完了',
    };
    const received = v[C.RECEIVED - 1];
    const receivedStr = received instanceof Date
      ? Utilities.formatDate(received, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss")
      : String(received || '');
    const row = {
      id: id,
      received: receivedStr,
      cust: String(v[C.CUST - 1] || ''),
      type: String(v[C.TYPE - 1] || ''),
      theme: String(v[C.THEME - 1] || ''),
      sales: String(v[C.SALES - 1] || ''),
      folder: String(v[C.FOLDER - 1] || ''),
      status: status,
      waiting: waitingMap[status] || '',
      status_date: String(v[C.STATUS_DATE - 1] || ''),
      ready: String(v[C.READY - 1] || ''),
      revisions: String(v[C.REVISIONS - 1] != null ? v[C.REVISIONS - 1] : '0'),
      memo: String(v[C.MEMO - 1] || ''),
      voice: String(v[C.VOICE - 1] || ''),
      make: String(v[C.MAKE - 1] || ''),
      updated_by: 'gas-dual-write',
    };
    dualWritePost_({
      kind: 'request',
      formId: dualWriteFormId_(),
      row: row,
    });
  } catch (err) {
    console.error('dual-write request failed: ' + err.message);
  }
}

function dualWriteRecording_(requestId, memo, advanced) {
  try {
    const id = String(requestId || '').trim();
    if (!id) return;
    dualWritePost_({
      kind: 'recording',
      formId: dualWriteRecFormId_(),
      requestId: id,
      memo: String(memo || ''),
      advanceToProduction: !!advanced,
    });
  } catch (err) {
    console.error('dual-write recording failed: ' + err.message);
  }
}

/** Manual smoke from Apps Script editor. */
function dualWritePing_() {
  const url = dualWriteUrl_();
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  Logger.log(res.getResponseCode() + ' ' + res.getContentText());
}
