# Patch live `onFormSubmit` for dual-write

After pasting `dualWriteForms.gs` into the production Apps Script:

## 1) Request form — end of successful write in `onFormSubmit`

Right after:

```js
sh.getRange(row, 1, 1, v.length).setValues([v]);
setRowFormulas_(sh, row);
linkCustomerFolder_(ss, cust, folder);
```

add:

```js
try { dualWriteRequestRow_(v, answers); } catch (dwErr) { console.warn('dual-write: ' + dwErr.message); }
```

## 2) Recording form — end of `onRecordingSubmit_`

After `appendMemo_(sh, row, memo);` (and before/after `syncRecordingChoices`):

```js
try {
  dualWriteRecording_(id, memo, before === '録音待ち' && moved.moved > 0);
} catch (dwErr) {
  console.warn('dual-write recording: ' + dwErr.message);
}
```

## 3) Script Properties

| Key | Value |
|-----|--------|
| `CRM_DUAL_WRITE_URL` | `https://avatifi.vercel.app/api/integrations/forms` |
| `CRM_FORMS_WEBHOOK_SECRET` | only if set on Vercel (same value) |

Existing `FORM_ID` / `REC_FORM_ID` stay as-is.

## 4) Verify

1. Run `dualWritePing_` → expect GET JSON with `dualWriteApply: true`.
2. POST smoke (from local after Vercel deploy) with a throwaway id, or one real test form submit.
3. Confirm new 依頼 appears in Sheet **and** Supabase / Vercel CRM.
