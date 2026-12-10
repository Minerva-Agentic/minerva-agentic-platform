// Minerva – Databricks Operation Runner › Build Query (branch platform/databricks, DEC-38).
// Queued Databricks operations that may run now: stage READY, product approved, DATABRICKS_RUNNER_ENABLED = 'true'.
// While Databricks Free Edition stands in for the sandbox (DEC-39), SBX belongs to the Free Edition runner
// (Rgb3PiEvlStAGzdx); put 'SBX' back here when the full account takes the sandbox over.
/*@naming*/
/*@platform_records*/

return [{ json: { sql: runnerLoadSql('DATABRICKS', 10, ['DEV', 'UAT', 'PROD']) } }];
