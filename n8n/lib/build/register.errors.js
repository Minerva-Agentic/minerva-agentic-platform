// Minerva Tool – Register Data Product › Errors
// Rejected registrations go back to the Orchestrator with the team's owning-entity
// choices (DEC-28), so it can offer them as a menu.
const p = $input.first().json;
return [{ json: { status: 'rejected', productName: p.productName, errors: p.errors, warnings: p.warnings || [], owningEntityChoices: p.owningEntityChoices || [] } }];
