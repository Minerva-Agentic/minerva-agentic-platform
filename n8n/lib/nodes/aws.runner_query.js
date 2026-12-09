// Minerva – AWS Operation Runner › Build Query (branch platform/aws, DEC-38).
// Queued AWS operations that may run now: stage READY, product approved, AWS_RUNNER_ENABLED = 'true'.
/*@naming*/
/*@platform_records*/

return [{ json: { sql: runnerLoadSql('AWS', 10) } }];
