#!/usr/bin/env python3
"""Generate "Minerva – Databricks SBX Runner (Free Edition)" (DEC-39) from n8n/lib/build.

Usage: python3 scripts/build_dbx_free_runner.py <out.json> [databricksOAuth2Api|databricksApi] [credentialId] [credentialName]
Run scripts/build_n8n_code.py first. Upload with the n8n API (PUT keeps the workflow ID).
"""
import json, pathlib, sys, uuid

root = pathlib.Path(__file__).resolve().parent.parent
b = root / 'n8n/lib/build'
out = sys.argv[1]
cred_type = sys.argv[2] if len(sys.argv) > 2 else 'databricksOAuth2Api'
cred = {cred_type: {'id': sys.argv[3], 'name': sys.argv[4]}} if len(sys.argv) > 4 else None
SF = {'snowflake': {'id': 'JCY35q9NMV7bbuFF', 'name': 'Snowflake account'}}


def node(name, typ, ver, params, pos, **kw):
    n = {'parameters': params, 'id': str(uuid.uuid4()), 'name': name, 'type': typ, 'typeVersion': ver, 'position': pos}
    n.update({k: v for k, v in kw.items() if v is not None})
    return n


js = lambda name, f, pos: node(name, 'n8n-nodes-base.code', 2, {'jsCode': (b / f).read_text() if f.endswith('.js') else f}, pos)
sf = lambda name, pos: node(name, 'n8n-nodes-base.snowflake', 1.2, {'operation': 'executeQuery', 'query': '{{ $json.sql }}'}, pos, credentials=SF)
nodes = [
    node('Every 15 minutes', 'n8n-nodes-base.scheduleTrigger', 1.2, {'rule': {'interval': [{'field': 'minutes', 'minutesInterval': 15}]}}, [0, 200]),
    node('Run now', 'n8n-nodes-base.manualTrigger', 1, {}, [0, 400]),
    js('Build Query', 'dbx.free_query.js', [220, 300]),
    sf('Load Ready Operations', [440, 300]),
    js('Claim', 'dbx.runner_claim.js', [660, 300]),
    sf('Claim Operations', [880, 300]),
    js('Statements', 'dbx.free_expand.js', [1100, 300]),
    # One request per statement, in order (batch size 1): the catalog exists before its schemas.
    node('Run Statement', 'n8n-nodes-base.httpRequest', 4.2, {
        'method': 'POST', 'url': '={{ $json.host }}/api/2.0/sql/statements',
        'authentication': 'predefinedCredentialType', 'nodeCredentialType': cred_type,
        'sendBody': True, 'specifyBody': 'json',
        'jsonBody': '={{ JSON.stringify({ warehouse_id: $json.warehouseId, statement: $json.sql, wait_timeout: "50s", on_wait_timeout: "CANCEL" }) }}',
        'options': {'batching': {'batch': {'batchSize': 1, 'batchInterval': 0}}}}, [1320, 300], credentials=cred, onError='continueRegularOutput'),
    js('Record Results', 'dbx.free_record.js', [1540, 300]),
    sf('Apply Results', [1760, 300]),
]
order = ['Build Query', 'Load Ready Operations', 'Claim', 'Claim Operations', 'Statements', 'Run Statement', 'Record Results', 'Apply Results']
conns = {'Every 15 minutes': {'main': [[{'node': 'Build Query', 'type': 'main', 'index': 0}]]}, 'Run now': {'main': [[{'node': 'Build Query', 'type': 'main', 'index': 0}]]}}
for a, z in zip(order, order[1:]):
    conns[a] = {'main': [[{'node': z, 'type': 'main', 'index': 0}]]}
wf = {'name': 'Minerva – Databricks SBX Runner (Free Edition)', 'nodes': nodes, 'connections': conns, 'settings': {'executionOrder': 'v1', 'availableInMCP': True}}
pathlib.Path(out).write_text(json.dumps(wf, indent=1))
print(out)
