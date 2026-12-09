// Minerva – Databricks Provisioner › Prepare (branch platform/databricks, DEC-37/DEC-38 platform contract).
// Reads the contract inputs and builds the one-row context query (platform_records.js).
/*@naming*/
/*@platform_records*/

const inp = readContractInput($input.first().json);
return [{ json: { inp, contextSql: platformContextSql(inp.teamName || (inp.payload && inp.payload.teamName) || '') } }];
