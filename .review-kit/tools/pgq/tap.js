// node tap.js <apply:0|1> <migration...> -- <suite...>
// Applies the migrations in one transaction, runs each pgTAP suite in a savepoint, prints results.
// apply=1 commits the migrations (and records them in schema_migrations) after all suites pass.
const fs = require('fs'); const path = require('path');
const { Client } = require('pg');
const args = process.argv.slice(2); const apply = args.shift() === '1';
const sep = args.indexOf('--'); const migs = args.slice(0, sep); const suites = args.slice(sep + 1);
function prep(sql) {
  const vars = {};
  sql = sql.replace(/^\\set\s+(\w+)\s+'([^']*)'\s*$/gm, (_, k, v) => { vars[k] = v; return ''; });
  sql = sql.replace(/^\\set.*$/gm, '');
  sql = sql.replace(/:'(\w+)'/g, (_, k) => `'${vars[k]}'`);
  sql = sql.replace(/^\s*begin;\s*$/gim, '').replace(/^\s*rollback;\s*$/gim, '');
  return sql;
}
(async () => {
  const c = new Client({ connectionString: 'postgresql://postgres:postgres@host.docker.internal:54322/postgres' });
  await c.connect();
  await c.query('begin');
  for (const m of migs) await c.query(fs.readFileSync(m, 'utf8'));
  let failed = 0;
  for (const s of suites) {
    await c.query('savepoint suite');
    try {
      const res = await c.query(prep(fs.readFileSync(s, 'utf8')));
      const rows = (Array.isArray(res) ? res : [res]).flatMap((r) => r.rows || []);
      for (const r of rows) {
        const v = Object.values(r)[0];
        if (typeof v === 'string' && /^(not )?ok\b/.test(v)) { if (v.startsWith('not ok')) failed++; console.log(path.basename(s), v.split('\n')[0]); }
        if (typeof v === 'string' && /^#/.test(v)) console.log('   ', v.split('\n').slice(0, 4).join(' | '));
      }
    } catch (e) { failed++; console.log(path.basename(s), 'ERROR', e.message); }
    await c.query('rollback to savepoint suite');
  }
  if (apply && failed === 0) {
    for (const m of migs) {
      const b = path.basename(m, '.sql'); const [version, ...rest] = b.split('_');
      await c.query('insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)', [version, rest.join('_'), [fs.readFileSync(m, 'utf8')]]);
    }
    await c.query('commit'); console.log('APPLIED', migs.length);
  } else { await c.query('rollback'); console.log(failed ? `FAILED ${failed}` : 'rolled back (dry run)'); }
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
