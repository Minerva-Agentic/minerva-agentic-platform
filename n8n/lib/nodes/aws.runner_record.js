// Minerva – AWS Operation Runner › Record Results (branch platform/aws, DEC-38).
// Writes each operation's outcome to Snowflake: PLATFORM_OPERATION, AUDIT_EVENT, ACCESS_GRANT_LOG.
/*@naming*/
/*@platform_records*/

const ops = $('Load Ready Operations').all().map(i => i.json);
const results = $input.all().map(i => i.json);
const r = recordOperationResults('AWS', ops, results);
return r.sql.map(sql => ({ json: { sql, summary: r.summary } }));
