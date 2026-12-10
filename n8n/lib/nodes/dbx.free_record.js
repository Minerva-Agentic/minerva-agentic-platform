// Minerva – Databricks SBX Runner (Free Edition) › Record Results (branch platform/databricks, DEC-39).
// Pairs each statement with its Statement Execution API response (the HTTP node runs one request per
// item, in order), folds them into one result per operation, and writes the outcome to Snowflake.
/*@naming*/
/*@platform_records*/
/*@dbx_free*/

const stmts = $('Statements').all().map(i => i.json);
const resp = $input.all().map(i => i.json);
const rows = stmts.map((s, i) => {
  const r = resp[i] || {};
  const st = r.status || {};
  let error = s.presetError || null;
  if (!error && r.error) error = typeof r.error === 'string' ? r.error : (r.error.message || JSON.stringify(r.error)).slice(0, 1000);
  if (!error && st.state && st.state !== 'SUCCEEDED') error = st.state + ': ' + ((st.error && st.error.message) || '');
  if (!error && !st.state) error = 'No statement status returned';
  return { opId: s.opId, sql: s.sql, bestEffort: s.bestEffort, noop: s.noop && !s.presetError, error };
});
const skippedByOp = {};
for (const s of stmts) skippedByOp[s.opId] = s.skipped || [];
const ops = $('Load Ready Operations').all().map(i => i.json);
const results = summarizeFreeEdition(ops, rows, skippedByOp);
const r = recordOperationResults('DATABRICKS', ops, results);
return r.sql.map(sql => ({ json: { sql, summary: r.summary } }));
