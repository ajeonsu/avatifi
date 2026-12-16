# Post-cutover fixes — 2026-12-16

## Shipped (code ready; deploy Vercel)

| Client issue | Fix |
|--------------|-----|
| Duplicate customer until refresh | UI `upsert` matches by `id`/`name`, not Sheets `_row` |
| Jump to home after update | `boot()` keeps current view when already logged in |
| 受注 move doesn’t update customer | `appDealMove` / `appSave` call `linkWonDeal` (create/link + init/fee) |
| 初期費用 + payment recording | Create-customer fields for init/fee; manual pay `kind` (初期費用/月額/スポット) |
| 解約予定 dates | Auto `notice`/`end` from contract + 1‑month notice; Home/顧客 show last service + final pay |
| Passphrase prompt | Clearer login copy (Vercel `#k=` only); old Netlify links still fail by design |

## Still blocked / needs client

| Item | Why |
|------|-----|
| Auto Google Drive folder on customer create | `/api/integrations/drive` still stub (503). Needs Drive API / service-account OK **or** temporary GAS folder helper |

## Files

- `api/linkDealCustomer.js`, `api/contractTerms.js`
- `api/supabaseHandlers.js`, `api/fieldMap.js`
- `public/index.html` (Vercel UI), `cutover/index.html` (Netlify rollback mirror)
