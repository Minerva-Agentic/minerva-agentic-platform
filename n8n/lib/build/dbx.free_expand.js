// Minerva – Databricks SBX Runner (Free Edition) › Statements (branch platform/databricks, DEC-39).
// One item per SQL statement, in order, for the Statement Execution API. An operation with nothing to run
// (a team in Free Edition) or that cannot run (no warehouse configured) still gets one item, so every
// claimed operation is recorded. Config (MINERVA_CONFIG): DATABRICKS_SBX_HOST, DATABRICKS_SBX_WAREHOUSE_ID.
// ---- begin n8n/lib/dbx_free.js ----
// Minerva on Databricks Free Edition: the sandbox (SBX) stand-in (branch platform/databricks, DEC-39).
// Free Edition is one serverless workspace with Databricks-managed storage and no account console:
// no customer S3 locations, no workspace bindings, no account-level service principals, one shared
// SQL warehouse. This adapter turns a queued Databricks operation (rendered by naming_dbx.js for the
// full design) into the SQL that Free Edition can run, and says plainly what it leaves out.
// Objects are owned by the Minerva automation service principal behind the n8n credential: no person
// owns anything. Pure; no I/O. Works in Node (require) and in n8n Code nodes (globals).

const FREE_SKIPPED = {
  location: 'customer S3 managed location (Free Edition uses Databricks-managed storage)',
  owner: 'ownership by the Proc service principal (owned by the Minerva automation service principal instead)',
  procGrant: 'grant to a Proc service principal (none in Free Edition)',
  api: 'workspace isolation and binding (one workspace in Free Edition)',
};

// One operation -> [{seq, sql, kind, bestEffort}], plus what was left out and why.
function freeEditionCalls(op) {
  const spec = op.spec || {};
  const out = [], skipped = [];
  if (op.stage !== 'SBX') throw new Error('Free Edition stands in for the sandbox only; ' + op.stage + ' needs the full Databricks account');
  if (op.action === 'create_team_env') {
    // The shared starter warehouse stands in for the team warehouse; Proc service principals come later.
    skipped.push('team SQL warehouse ' + (spec.warehouse && spec.warehouse.name) + ' (Free Edition has one shared warehouse)');
    skipped.push('Proc service principals ' + Object.values(spec.servicePrincipals || {}).join(', ') + ' (account-level; full account)');
    return { calls: [], skipped };
  }
  if (op.action !== 'create_product_env') throw new Error('Unknown action ' + op.action);
  const calls = spec.calls || [];
  if (calls.some(c => c.sql && c.sql.indexOf('ON CATALOG ' + spec.lakehouseCatalog) >= 0 || (c.sql || '').indexOf(spec.lakehouseCatalog + '.') >= 0)) {
    // In the full design Terraform builds lh_<env>; here the sandbox catalog is created on first use.
    out.push({ sql: 'CREATE CATALOG IF NOT EXISTS ' + spec.lakehouseCatalog + " COMMENT 'Minerva lakehouse (" + spec.dataEnv + "), Free Edition sandbox stand-in'", kind: 'catalog' });
  }
  for (const c of calls) {
    if (c.api) { skipped.push(FREE_SKIPPED.api); continue; }
    const sql = String(c.sql || '');
    if (/ OWNER TO /.test(sql)) { skipped.push(FREE_SKIPPED.owner); continue; }
    if (/^GRANT /.test(sql) && /TO `[a-z0-9_]*_proc[a-z0-9_]*`$/.test(sql)) { skipped.push(FREE_SKIPPED.procGrant); continue; }
    const stripped = sql.replace(/ MANAGED LOCATION '[^']*'/, '');
    if (stripped !== sql) skipped.push(FREE_SKIPPED.location);
    out.push({ sql: stripped, kind: c.kind, bestEffort: c.kind === 'tag' });
  }
  return { calls: out.map((c, i) => Object.assign({ seq: i + 1 }, c)), skipped: Array.from(new Set(skipped)) };
}

// Fold per-statement results back into one executor result per operation (the shape
// recordOperationResults in platform_records.js expects). rows: [{opId, sql, bestEffort, noop, error}]
function summarizeFreeEdition(ops, rows, skippedByOp) {
  return ops.map(op => {
    const mine = rows.filter(r => r.opId === op.OP_ID);
    const failed = mine.find(r => r.error && !r.bestEffort);
    const changed = mine.filter(r => !r.noop && !r.error).map(r => r.sql.slice(0, 160));
    const unchanged = (skippedByOp[op.OP_ID] || []).map(x => 'not in Free Edition: ' + x).concat(mine.filter(r => r.error && r.bestEffort).map(r => 'tag skipped: ' + r.sql.slice(0, 80)));
    return failed ? { ok: false, changed, unchanged, grants: [], error: String(failed.error).slice(0, 1500) + ' (statement: ' + failed.sql.slice(0, 200) + ')' }
      : { ok: true, changed, unchanged, grants: [] };
  });
}

if (typeof module !== 'undefined' && module.exports) module.exports = { freeEditionCalls, summarizeFreeEdition };
// ---- end n8n/lib/dbx_free.js ----

const parse = v => { if (v == null || v === '') return {}; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return {}; } };
const out = [];
for (const it of $('Load Ready Operations').all()) {
  const o = it.json, cfg = parse(o.PLATFORM_CONFIG);
  const host = String(cfg.DATABRICKS_SBX_HOST || '').replace(/\/+$/, ''), warehouseId = String(cfg.DATABRICKS_SBX_WAREHOUSE_ID || '');
  const base = { opId: o.OP_ID, host, warehouseId };
  let plan;
  try {
    if (!/^https:\/\/[a-z0-9.-]+$/.test(host) || !/^[a-z0-9]+$/.test(warehouseId)) throw new Error('DATABRICKS_SBX_HOST and DATABRICKS_SBX_WAREHOUSE_ID must be set in MINERVA_CONFIG');
    plan = freeEditionCalls({ stage: o.ENV_STAGE, action: o.ACTION, spec: parse(o.SPEC) });
  } catch (e) {
    out.push({ json: Object.assign({}, base, { sql: 'SELECT 1', noop: true, presetError: String(e.message || e), skipped: [] }) });
    continue;
  }
  if (!plan.calls.length) out.push({ json: Object.assign({}, base, { sql: 'SELECT 1', noop: true, skipped: plan.skipped }) });
  for (const c of plan.calls) out.push({ json: Object.assign({}, base, { sql: c.sql, bestEffort: !!c.bestEffort, skipped: plan.skipped }) });
}
return out;
