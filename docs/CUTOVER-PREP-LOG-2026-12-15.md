# Cutover prep log — 2026-12-15

**Mode:** Prep only (no live flip)  
**Host decision:** Vercel only (`https://avatifi.vercel.app/`)

## Done today

1. **Fresh live spreadsheet export**  
   - Source: Google Sheet → Downloads `OMU Avatar 依頼台帳.xlsx` (2026-12-15)  
   - Work copy: `_avatifi_sheet_work/cutover-2026-12-15/OMU_Avatar_ledger_live.xlsx`  
   - CSV export + copy into `fixtures/client-ledger-csv/` (gitignored)

2. **Counts from today’s sheet**

| Entity | Rows |
|--------|------|
| 商談 / deals | 45 |
| 顧客 / customers | 81 (+3 vs Dec 4) |
| 依頼 / requests | 296 sheet / 295 imported (1 skipped no PK) |
| 入金 confirmations | 43 |
| 施策 / campaigns | 27 |
| 代理店 / agencies | 8 |

3. **Supabase apply**  
   - `CRM_IMPORT_APPLY=1 node scripts/import-csv-apply.js fixtures/client-ledger-csv --all --apply`  
   - Written: deals 45, customers 81, requests 295, payments 43 upserts, camps 27, agencies 8  
   - Settings re-applied from `設定.csv` (10 rules, 9 services, 14 sources, 14 results, 6 users)

4. **Integrity** (`docs/integrity-sheet-compare-2026-12-15.json`)  
   - deal/cust/camp/agency: match  
   - req: sheet 296 vs SB 295 (1 empty-PK row) — expected  
   - pay: sheet 43 confirmations vs SB payments table 165 — expected (scheduled + confirmation rows; not 1:1)

5. **Live smoke on Vercel**  
   - preview `appBoot` / `appPayments` / `appSettings` PASS  
   - after sync: payments window shows 226 scheduled rows / ¥5,321,000

6. **Login links** (`docs/CUTOVER-LOGIN-LINKS-2026-12-15.json` — secret, not for chat)  
   - All 6 boot: 青柳(管理), 谷(管理), 坂口(制作), 早川, 小沼, 水久保(管理)

## Still blocking live flip

| Item | Status |
|------|--------|
| Forms dual-write (D3) | **Done pre-freeze** — Vercel apply live (`dualWriteApply:true`); GAS `onFormSubmit`/`onRecordingSubmit_` patched + UrlFetch OAuth; `dualWritePing` → HTTP 200 |
| Freeze window (D4) | **Ready to ask client** — pick 1–2h JP slot; then final sync + flip |
| Hand new links to team | Ready — send via secure channel on flip day |
| Live flip announcement | Not done |

## Rollback standby

Old Netlify → GAS `/exec` remains available. Not deleted.
