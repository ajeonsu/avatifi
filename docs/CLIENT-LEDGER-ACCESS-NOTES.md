# Notes from client ledger workbook (2026-12-04)

**Source file (xlsx):** `CLIENT FILES/OMU Avatar 依頼台帳.xlsx` (~1.3MB)  
**Canonical Google sheet (“true” ledger):** https://docs.google.com/spreadsheets/d/14yQeaQWwW5frI0_YoXoYcVaVIH5sipJq1cW_4hyRyNE/edit  
**Spreadsheet ID:** `14yQeaQWwW5frI0_YoXoYcVaVIH5sipJq1cW_4hyRyNE`  
**AJ working copy (Make a copy):** https://docs.google.com/spreadsheets/d/12fiz8vpzyBAukurxJocMCT8yOl6JCHPTda_1rJM0UWc/edit — data matches; Script Properties **empty**  
**Access note (true sheet):** **Editor** confirmed 2026-12-09 for `adrian.james@cyberconnect.co.jp`.  
**Production Apps Script ID:** `1GiexHw1oHjSmkFUJYcC6mhPmauBdMkv5NPeCvUJU8iTS_6lcJtG8SnNB`  
**Script Properties (present):** `FORM_ID`, `REC_FORM_ID`, `ROOT_FOLDER_ID`, `SPREADSHEET_ID`, `API_TOKEN`, `FORM_CUST_CHOICES`, plus `APP_KEY_*` user keys.  
**Non-secret IDs (safe to note):**  
- `SPREADSHEET_ID` = `14yQeaQWwW5frI0_YoXoYcVaVIH5sipJq1cW_4hyRyNE`  
- `FORM_ID` = `11IbISSANZb4vWy8I8J1MjGuB5AZU9-0FLD3JYqsB7l4`  
- `REC_FORM_ID` = `1tmWs1GDb9gO89ZyIpFKdGSm4yIa6eO4wCu9p2atFVt4`  
- `ROOT_FOLDER_ID` = `1uiEx5vaL9DIaD9Dr92OGkhaWTeZSZtWy`  
**`API_TOKEN`:** present (64 chars) — store only in `.env.local` / Vercel secret, never chat.  
**Working CSV export:** `C:\ajeonic\opal\_avatifi_sheet_work\` and `avatifi-crm-migration/fixtures/client-ledger-csv/` (gitignored)  
**Rule:** Public form/Drive links OK here. Do **not** paste `API_TOKEN` / Script Properties secrets into chat or git.

## Three sources compared (2026-12-04)

| Source | ID / path | Tabs | Core row counts | Notes |
|--------|-----------|------|-----------------|-------|
| Local xlsx | `CLIENT FILES/OMU Avatar 依頼台帳.xlsx` | 22 | 商談45 / 顧客78 / 依頼252 / 入金43 / 施策27 / 代理店8 | First file we processed |
| AJ copy | `12fiz8vpzy…` | 22 | **same** | Edit access; Apps Script code present; **Script Properties empty** |
| True ledger | `14yQeaQW…` | 22 | **same** | Title `OMU Avatar 依頼台帳` (not “Copy of…”); View only for us |

設定 tab form/Netlify links **identical** across AJ copy and true ledger. 依頼 has **251** non-empty Drive folder URLs (unique folder IDs).

## Row counts (exported)

| Sheet | Data rows |
|-------|-----------|
| 商談 | 45 |
| 顧客 | 78 |
| 依頼 | 252 (1 blank id skipped on import map) |
| 入金 | 43 |
| 施策 | 27 |
| 代理店 | 8 |
| フォームの回答 1 | 251 |
| フォームの回答 2 | 24 |
| 設定 | 54 (config grid, not entity rows) |

## Forms (from 設定 tab — published URLs)

These are **viewform** links (not Apps Script `FORM_ID` edit IDs). Still useful to confirm live forms and sales prefills.

- **依頼フォーム (sales prefill links in 設定 I列):**  
  `https://docs.google.com/forms/d/e/1FAIpQLScC8usLRMqRvOgjpM7TSnmmO3iPgKCd5FOZ5bn55uJhvbqhZg/viewform?...`
- **録音フォーム (設定 K2, shared):**  
  `https://docs.google.com/forms/d/e/1FAIpQLSe-iENWLTwtmTLROGPCFRIpgkeGsVPwnk4o-ypgun8Lg_1IqQ/viewform`

Still need from Apps Script Script Properties for hybrid wiring: `FORM_ID`, `REC_FORM_ID`, `API_TOKEN` (secure channel).

## Drive

- Each **依頼** row has a Drive folder URL in `フォルダ` (maps to `requests.folder`).
- **顧客** has `顧客フォルダ` column (URLs) — not yet a Supabase column; keep for hybrid / drive_links later.
- `ROOT_FOLDER_ID` still best from Script Properties (parent of customer folders).

## Other

- 設定 mentions Netlify CRM host: `https://timely-semolina-d5343e.netlify.app/`
- Customers already carry `avatar_id` / `voice_id` values usable by Claude `setCustomerIds`.

## Commands after this export

```bash
npm run import:dry-run -- fixtures/client-ledger-csv --all
npm run integrity:sheets -- fixtures/client-ledger-csv
# Apply only with boss OK:
# CRM_IMPORT_APPLY=1 npm run import:apply -- fixtures/client-ledger-csv --all --apply
```
