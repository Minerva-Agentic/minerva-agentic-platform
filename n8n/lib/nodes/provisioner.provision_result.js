// Minerva – Product Provisioner › Provision Result
const r = $('Record Result').first().json;
return [{ json: { ok: r.ok, schema: r.database, database: r.database, schemas: r.schemas, warehouse: r.warehouse, changeId: r.changeId, errors: r.errors, warnings: r.warnings, productId: r.productId, requestId: r.requestId, teamId: r.teamId } }];
