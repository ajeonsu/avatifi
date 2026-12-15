# Avatifi CRM production cutover — 2026-12-15

**Status:** Prep started. **Not flipped yet** (blockers below).  
**Current production UI:** https://timely-semolina-d5343e.netlify.app/ → GAS `/exec`  
**Target UI/API:** https://avatifi.vercel.app/ (`API_URL=/api/crm`, backend=Supabase)

## Done today

1. Confirmed preview boot works (`backend: supabase`).
2. Confirmed live Netlify still points at Apps Script.
3. Issued **new** Vercel login links for: 青柳 / 谷 / 坂口 / 早川 / 小沼 / 水久保  
   Secret file (local only): `docs/CUTOVER-LOGIN-LINKS-2026-12-15.json` — **do not commit / chat**.
4. Verified 青柳 can `appBoot` on Vercel with the new link.
5. Built Netlify cutover HTML: `cutover/index.html`  
   (`API_URL = https://avatifi.vercel.app/api/crm`)

## Blockers before flipping Netlify

| # | Blocker | Why it matters | Owner |
|---|---------|----------------|-------|
| 1 | No Netlify auth token in this environment | Cannot upload `cutover/index.html` to `timely-semolina-d5343e` from here | Need Netlify access or client upload |
| 2 | Forms dual-write not live in GAS | Client chose **B**. Vercel apply route is coded (`formsCore.js`); still need paste `gas/dualWriteForms.gs` + patch `onFormSubmit` on script `1GiexHw…`, then smoke one form | Apps Script editor |
| 3 | Ledger CSV last exported **2026-12-04** | Data may have drifted since then | Re-export true sheet before flip |
| 4 | RLS still off | Preview grants; acceptable for cutover only with boss OK | Optional harden after |

## Recommended flip sequence (after blockers cleared)

1. Freeze Sheets writes briefly if possible (or accept short dual-run).
2. Re-export 依頼台帳 CSV → `CRM_IMPORT_APPLY=1 npm run import:apply -- <folder> --all --apply`.
3. Re-check integrity counts.
4. Distribute new `#k=` links from the secret JSON (secure channel).
5. Upload `cutover/index.html` to Netlify production **or** tell users to open https://avatifi.vercel.app/ with their new link.
6. Smoke: login as 青柳, home, deals, payments, requests, settings.
7. Keep GAS Netlify backup / old HTML for 1–2 weeks (rollback = restore GAS `API_URL`).

## Rollback

Restore Netlify `index.html` with:
`API_URL = https://script.google.com/macros/s/AKfycbxtIgfsnahdgCAQ-zfCsVniIGivraMyzEMkLFqqAIrQnoOOAicFRK3SLOJW0T0l1Hdu/exec`

## Decision needed from client/boss

A. Upload cutover HTML to existing Netlify host, **or** switch everyone to `avatifi.vercel.app`  
B. OK that **new login links replace** old Netlify `#k=` links for the new backend  
C. ~~Forms A/B~~ → **B (dual-write first)** confirmed 2026-12-15  
D. Freeze window: client can stop team use today — lock a 1–2h JP slot after GAS dual-write smoke passes  

