// Minerva – Databricks SBX Runner (Free Edition) › Statements (branch platform/databricks, DEC-39).
// One item per SQL statement, in order, for the Statement Execution API. An operation with nothing to run
// (a team in Free Edition) or that cannot run (no warehouse configured) still gets one item, so every
// claimed operation is recorded. Config (MINERVA_CONFIG): DATABRICKS_SBX_HOST, DATABRICKS_SBX_WAREHOUSE_ID.
/*@dbx_free*/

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
