// Minerva – Databricks Operation Runner › Build Query (branch platform/databricks, DEC-38).
// Queued Databricks operations that may run now: stage READY, product approved, DATABRICKS_RUNNER_ENABLED = 'true'.
/*@naming*/
/*@platform_records*/

return [{ json: { sql: runnerLoadSql('DATABRICKS', 10) } }];
