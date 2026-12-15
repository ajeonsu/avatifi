# Avatifi CRM — Production Cutover Plan

**Estimate:** 24–32 man-hours (~3–4 working days)  
**Status:** Prep started. Flip not executed yet.  
**Host decision (client, 2026-12-15):** **Vercel only** — Netlify disregarded for go-live.  
**Current live UI:** https://timely-semolina-d5343e.netlify.app/ → Apps Script `/exec` (standby / rollback)  
**Target UI/API:** https://avatifi.vercel.app/ → `/api/crm` → Supabase  

**Scope of this cutover:** final data sync, access checks, backup/rollback check, switch live screen.  
**Out of scope unless asked:** paid Supabase Pro, RLS hardening, full Forms dual-write rewrite (optional gate), Drive OCR replacement.

---

## Goal

Switch the team from the current Netlify → GAS screen to the Vercel → Supabase system **without losing data**, with a tested rollback path back to GAS within minutes.

---

## Already done (prep)

| Item | Evidence |
|------|----------|
| Preview API live on Supabase | https://avatifi.vercel.app/ |
| Settings / payment rules / team users imported | `設定.csv` → Supabase (2026-12-10) |
| Ledger imported (deals/customers/requests/…) | last full CSV apply **2026-12-04** — must re-sync before flip |
| New production login links issued | 青柳 / 谷 / 坂口 / 早川 / 小沼 / 水久保 (secret file local only) |
| Netlify cutover HTML built | `cutover/index.html` (`API_URL` → Vercel) |
| Rollback URL documented | restore GAS `/exec` in Netlify HTML |

---

## Decisions (client)

| # | Decision | Status | Notes |
|---|----------|--------|-------|
| D1 | Where users open the app after cutover | **Decided** | **Vercel only** (`avatifi.vercel.app`). Netlify disregarded for go-live; kept as rollback standby. |
| D2 | New login links | **Ready on our side** | Old Netlify `#k=` keys do not work on Supabase. We hand over new links securely before flip. |
| D3 | Forms during / after cutover | **B chosen** | Dual-write first: Vercel `/api/integrations/forms` apply ready; paste `gas/dualWriteForms.gs` into live Apps Script, then flip |
| D4 | Soft freeze window | **Still needed** | ~1–2 hours JP time on flip day (team pauses Sheet edits) |

### We can do without waiting (parallel prep)

- Fresh export from live spreadsheet (we already have Editor access)
- Dry-run + apply sync into Supabase + integrity check
- Smoke test on Vercel with admin link
- Confirm 6 user login links still boot
- Backup / rollback note (Netlify→GAS standby)

### Needs client answer before the live flip

- D3 Forms choice
- D4 freeze date/time
- OK to receive/share the new login links with the team

---

## Work breakdown (24–32h)

### Day 1 — Access & freeze prep (6–8h)

1. Confirm D1–D4 with client / boss.  
2. Get Netlify deploy access **or** agree that client uploads `cutover/index.html`.  
3. Confirm Spreadsheet Editor access still valid (`14yQeaQWwW5frI0_YoXoYcVaVIH5sipJq1cW_4hyRyNE`).  
4. If D3 = B: implement / test Forms dual-write stub path (GAS → Sheets + Supabase).  
5. Announce freeze window to team (date/time JP).

### Day 2 — Final data sync & integrity (8–10h)

1. Export fresh CSV from live spreadsheet (all entity tabs + 設定).  
2. Dry-run import → review diffs vs current Supabase.  
3. Apply import (`CRM_IMPORT_APPLY=1`).  
4. Integrity compare: deal / cust / req / pay / camp / agency / settings / rules counts.  
5. Spot-check: 3 customers, 3 deals, 3 requests, payments month, settings 入金ルール.  
6. Supabase backup / snapshot note (project dump or table export).  
7. Keep Sheets export zip as freeze-point backup.

### Day 3 — Access check, backup/rollback drill, smoke (6–8h)

1. Verify each user’s new login link boots (`appBoot`) without sharing secrets in chat.  
2. Role smoke: 管理 (settings/fees), FS (deals/home), 制作 (requests / month counts only).  
3. Rollback drill: confirm Netlify can be restored to GAS `API_URL` in &lt; 15 minutes.  
4. Full UI smoke on Vercel: ホーム / 商談 / 顧客 / 依頼 / 入金 / 代理店フィー / 稼働・紹介 / 設定.  
5. Confirm hybrid integrations still healthy: Forms/Drive status, Claude ping (if used).

### Day 4 — Flip + watch (4–6h)

1. Soft-freeze Sheets writes.  
2. Final delta sync if anything changed overnight.  
3. Upload cutover HTML to Netlify **or** instruct team to use Vercel URL.  
4. Team opens with **new** login links.  
5. Live smoke with 青柳 (or designated admin).  
6. Watch 2–4 hours: Forms submissions, new saves, error toasts.  
7. Keep GAS screen + Sheets as read-only standby **1–2 weeks**.

---

## Flip sequence (checklist)

```
[ ] D1–D4 decided
[ ] Fresh CSV exported (same day as flip)
[ ] Dry-run + apply + integrity PASS
[ ] Supabase backup noted
[ ] Sheets freeze-point zip saved
[ ] Login links distributed (secure channel)
[ ] Rollback Netlify HTML ready (GAS API_URL)
[ ] Soft freeze announced
[ ] Cutover HTML uploaded / Vercel URL communicated
[ ] Admin smoke PASS
[ ] Team notified: use NEW links only
[ ] Watch window complete
[ ] Handover note sent (what changed / who to contact / rollback)
```

---

## Rollback (minutes, not hours)

1. Restore Netlify `index.html` with GAS `API_URL` (documented in runbook).  
2. Team uses previous Netlify login links again.  
3. If dual-write had started: stop writing to Supabase; treat Sheets as source of truth.  
4. Do **not** delete Supabase data — keep for diagnosis.

---

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Data drift since 2026-12-04 export | Fresh export + integrity on flip day (mandatory) |
| Forms still write only to Sheets | Dual-write before flip **or** scheduled re-import until dual-write ships |
| Users keep old `#k=` links | Clear notice + new links; preview key is not for production users |
| Netlify upload blocked | Client uploads HTML, or temporary redirect to Vercel |
| Regression after flip | GAS standby 1–2 weeks; rollback drill before flip |

---

## Client / boss confirmation (reply checklist)

Please confirm:

1. **Host after cutover:** keep Netlify URL (recommended) / switch to Vercel URL  
2. **OK to issue/use new login links** for all 6 users  
3. **Forms:** wait for dual-write / flip first and re-import briefly  
4. **Preferred freeze window** (date + ~2 hours JP time)  
5. **Who uploads Netlify HTML** if we keep the Netlify URL  

Once these are confirmed, we schedule Day 1 and send a progress update when prep starts.
