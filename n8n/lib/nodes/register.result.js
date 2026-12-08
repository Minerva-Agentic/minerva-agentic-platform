// Minerva Tool – Register Data Product › Result
const p = $('Plan Product').first().json;
let prov = null;
try { prov = $('Provision Schema').first().json; } catch (e) { prov = null; }
const common = {
  productName: p.productName, classification: p.classification, approval: p.approval, environment: 'SBX', productId: p.productId, requestId: p.requestId,
  owningEntity: p.owningEntity, dataLayers: p.dataLayers, servingPurpose: p.servingPurpose,
  sources: (p.sources || []).map(x => ({ system: x.system, instance: x.instance, cdp: x.cdp, alreadyRegistered: x.registered })),
  sourcesUnknown: p.sourcesUnknown, names: p.preview, warnings: p.warnings || [],
};
if (p.autoApproved) {
  const created = prov && prov.ok;
  return [{ json: Object.assign({ status: 'registered_in_sandbox' }, common, {
    sandboxWorkspace: prov ? { created: !!created, database: prov.database, schemas: prov.schemas, warehouse: prov.warehouse, changeId: prov.changeId, errors: prov.errors, warnings: prov.warnings } : null,
    next: (created ? 'Created the empty sandbox database ' + prov.database + ' (' + (prov.schemas || []).join(', ') + '). It holds no data; raw data arrives only through the ingestion workflow. '
      : 'Registered, but the sandbox database was not created: see sandboxWorkspace.errors. ')
      + 'The product is promoted to DEV when the registration approver confirms it in the Minerva Environment Approvals form.',
  }) }];
}
return [{ json: Object.assign({ status: 'pending_classification_approval' }, common, {
  next: 'Confidential/Restricted: waiting for the Data Owner classification approval. The empty sandbox database ' + p.preview.database + ' is created once it is approved; it then waits in SANDBOX until its registration is confirmed for DEV.',
}) }];
