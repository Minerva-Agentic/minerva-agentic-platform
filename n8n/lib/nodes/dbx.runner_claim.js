// Minerva – Databricks Operation Runner › Claim (branch platform/databricks, DEC-38).
// Marks the loaded operations RUNNING so an overlapping run never applies one twice.
/*@naming*/
/*@platform_records*/

return [{ json: { sql: runnerClaimSql($('Load Ready Operations').all().map(i => i.json.OP_ID)) } }];
