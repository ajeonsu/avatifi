/**
 * Map sheet CSV → Supabase rows.
 * Default: dry-run (no writes). Pass --apply to upsert (requires SUPABASE_URL + key).
 *
 * Usage:
 *   node scripts/import-csv-apply.js path/to/商談.csv deal
 *   node scripts/import-csv-apply.js path/to/商談.csv deal --apply
 *   node scripts/import-csv-apply.js path/to/folder --all [--apply]
 *
 * Safety: --apply refuses unless CRM_IMPORT_APPLY=1 is also set.
 */
const fs = require('fs');
const path = require('path');
const {
  FIELD_MAPS,
  mapFile,
  discoverJobs,
  FILE_ALIASES,
} = require('./lib/csvImport');

/** PostgREST PGRST102: every object in a bulk insert must share the same keys. */
function alignKeys(rows) {
  const keys = new Set();
  rows.forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
  const ordered = [...keys];
  return rows.map((r) => {
    const o = {};
    ordered.forEach((k) => {
      o[k] = Object.prototype.hasOwnProperty.call(r, k) ? r[k] : null;
    });
    return o;
  });
}

async function upsertBatch(table, pk, rows) {
  const sb = require('../api/supabaseClient');
  if (!sb.configured()) throw new Error('SUPABASE_URL + key required for --apply');
  const CHUNK = 50;
  let written = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = alignKeys(rows.slice(i, i + CHUNK));
    await sb.rest(table, {
      method: 'POST',
      query: 'on_conflict=' + encodeURIComponent(pk),
      body: chunk,
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
    written += chunk.length;
  }
  return written;
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const all = args.includes('--all');
  const positional = args.filter((a) => !a.startsWith('--'));
  const target = positional[0];
  const entityArg = positional[1];

  if (!target) {
    console.log('Usage: node scripts/import-csv-apply.js <file.csv> [deal|cust|req|pay|camp|agency] [--apply]');
    console.log('   or: node scripts/import-csv-apply.js <folder> --all [--apply]');
    process.exit(2);
  }

  if (apply && process.env.CRM_IMPORT_APPLY !== '1') {
    console.error('Refusing --apply without CRM_IMPORT_APPLY=1 (safety latch).');
    process.exit(1);
  }

  let jobs = [];
  if (all || fs.statSync(target).isDirectory()) {
    jobs = discoverJobs(target) || [];
    if (!jobs.length) {
      console.error('No matching CSVs in folder:', target);
      console.error('Expected one of:', Object.values(FILE_ALIASES).flat().join(', '));
      process.exit(2);
    }
  } else {
    const entity = entityArg || 'deal';
    if (!FIELD_MAPS[entity]) {
      console.error('Unknown entity:', entity);
      process.exit(1);
    }
    jobs.push(mapFile(target, entity));
  }

  const missing = jobs.filter((j) => j.missingRequired.length);
  if (missing.length) {
    console.error(JSON.stringify({
      ok: false,
      error: 'Missing required headers',
      jobs: missing.map((j) => ({ file: j.file, entity: j.entity, missingRequired: j.missingRequired })),
    }, null, 2));
    process.exit(1);
  }

  const report = { generatedAt: new Date().toISOString(), apply: false, jobs: [] };

  for (const job of jobs) {
    const entry = {
      file: job.file,
      entity: job.entity,
      table: job.table,
      rows: job.rows.length,
      mappedColumns: job.mappedColumns,
      unknownHeaders: job.unknownHeaders,
      skippedNoPk: job.skippedNoPk,
      warningCount: job.warningCount || 0,
      warnings: job.warnings || [],
      sample: job.rows.slice(0, 2),
      written: 0,
    };
    if (apply) {
      entry.written = await upsertBatch(job.table, job.pk, job.rows);
      report.apply = true;
    }
    report.jobs.push(entry);
  }

  report.note = apply
    ? 'Applied upserts to Supabase (merge-duplicates). Review counts vs integrity:sheets.'
    : 'DRY RUN — no writes. Re-run with CRM_IMPORT_APPLY=1 and --apply after boss OK.';
  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
