// Minerva – Databricks SBX Runner (Free Edition) › Build Query (branch platform/databricks, DEC-39).
// Queued Databricks SANDBOX operations that may run now: stage READY, product approved,
// DATABRICKS_RUNNER_ENABLED = 'true'. DEV, UAT and PROD wait for the full account and its Lambda runner.
/*@naming*/
/*@platform_records*/

return [{ json: { sql: runnerLoadSql('DATABRICKS', 10, ['SBX']) } }];
