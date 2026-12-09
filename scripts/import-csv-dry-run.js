/**
 * Dry-run CSV → staging row mapper (Phase 3 prep).
 * Expects UTF-8 CSV with header row matching sheet Japanese labels.
 * Does NOT write to Supabase. Usage:
 *   node scripts/import-csv-dry-run.js path/to/商談.csv deal
 *   node scripts/import-csv-dry-run.js path/to/export-folder --all
 */
const path = require('path');
const {
  FIELD_MAPS,
  mapFile,
  discoverJobs,
} = require('./lib/csvImport');

function main() {
  const args = process.argv.slice(2);
  const all = args.includes('--all');
  const positional = args.filter((a) => !a.startsWith('--'));
  const target = positional[0];
  const entityArg = positional[1];

  if (!target) {
    console.log('Usage: node scripts/import-csv-dry-run.js <file.csv> [deal|cust|req|pay|camp|agency]');
    console.log('   or: node scripts/import-csv-dry-run.js <export-folder> --all');
    process.exit(2);
  }

  let jobs;
  try {
    if (all) {
      jobs = discoverJobs(target);
      if (!jobs || !jobs.length) {
        console.error('No matching CSVs in folder:', path.resolve(target));
        process.exit(2);
      }
    } else {
      const entity = entityArg || 'deal';
      if (!FIELD_MAPS[entity]) {
        console.error('Unknown entity:', entity);
        process.exit(1);
      }
      jobs = [mapFile(target, entity)];
    }
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    mode: 'dry-run',
    jobs: jobs.map((j) => ({
      file: j.file,
      entity: j.entity,
      table: j.table,
      rows: j.rows.length,
      headers: j.headers.length,
      mappedColumns: j.mappedColumns,
      unknownHeaders: j.unknownHeaders,
      missingRequired: j.missingRequired,
      skippedNoPk: j.skippedNoPk,
      warningCount: j.warningCount || 0,
      warnings: j.warnings || [],
      sample: j.sample,
    })),
    note: 'DRY RUN only — no Supabase writes. When client export arrives: npm run import:dry-run -- <folder> --all then import:apply after boss OK.',
  };

  const bad = jobs.filter((j) => j.missingRequired.length);
  if (bad.length) {
    report.ok = false;
    report.error = 'Missing required headers on one or more files';
    console.log(JSON.stringify(report, null, 2));
    process.exit(1);
  }

  report.ok = true;
  console.log(JSON.stringify(report, null, 2));
}

main();
