#!/usr/bin/env python3
"""Assemble the "Minerva – Web API" n8n workflow (public intake site, DEC-30) from the
built node sources in n8n/lib/build/ and, with --push, create or update it in n8n.

  python3 scripts/build_n8n_code.py      # first: pastes naming.js into the node sources
  python3 scripts/build_web_api.py        # writes n8n/lib/build/web_api.workflow.json
  python3 scripts/build_web_api.py --push # also creates/updates + activates it (needs N8N_API_KEY in .env)

Endpoints (behind CloudFront /api/* -> n8n /webhook/minerva-web/api/*, header X-Minerva-Web-Key):
  GET  api/lists    pull-down data (names only)
  POST api/submit   validate + AI check + store PENDING_REVIEW + email the reviewer
  GET  api/review   the request behind a one-time review token
  POST api/decide   approve (runs Save Team / Register Data Product) or reject
"""
import json, os, pathlib, subprocess, sys, uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
B = ROOT / 'n8n' / 'lib' / 'build'
NAME = 'Minerva – Web API (public intake)'
SF = {'snowflake': {'id': 'JCY35q9NMV7bbuFF', 'name': 'Snowflake account'}}
HDR = {'httpHeaderAuth': {'id': 'udZFGHw6M3d0LhGw', 'name': 'Minerva Web origin key'}}
NOTIFIER = ('7OmumMNCTE8yiiB4', 'Minerva – Notifier (trial-mode aware)')
SAVE_TEAM = ('33KHOAd4LabyRGV4', 'Minerva Tool – Save Team')
REGISTER = ('fOP01ezdzo52p1vv', 'Minerva Tool – Register Data Product')
TEAM_FIELDS = ['area', 'subgroup', 'purpose', 'memberMode', 'dataLeader', 'dataOwner', 'architect', 'dataEngineers', 'dataConsumers', 'dataAnalysts']
PRODUCT_FIELDS = ['teamName', 'displayName', 'description', 'businessPurpose', 'productOwner', 'classification', 'domain', 'sourceSystems', 'outputPorts', 'refreshSla', 'consumers', 'owningEntity', 'dataLayers', 'servingPurpose', 'sources']
NOTIFIER_FIELDS = ['eventType', 'teamId', 'to', 'audience', 'subject', 'body']

AI_SYSTEM = """You check requests from Cargill's Minerva public intake site before a human reviewer decides. You advise; the reviewer decides. Return only the structured output.

If "Request kind" is TEAM:
1. Request mode NEW: compare the requested subgroup (and purpose) with the existing teams in the same corporate area. If it clearly refers to the same group despite abbreviations, typos, word order, plurals or filler words like 'team' or 'group' (for example 'SC Analytics' = 'Supply Chain Analytics'), return decision MATCH_EXISTING with matchedName copied exactly from the list (TEAM_NAME) and canonicalName equal to that team's SUBGROUP. Only match when confidence is at least 0.8; otherwise CREATE_NEW.
2. CREATE_NEW: canonicalName is a clean subgroup in Title Case, filler words ('team', 'group', 'dept') removed, obvious typos fixed, abbreviations expanded only when certain, at most 60 characters.
3. Request mode UPDATE: decision NORMALIZE_ONLY with the cleaned canonicalName; never match a different team.
Leave classification, classificationChanged and domain empty for teams.

If "Request kind" is PRODUCT:
1. Duplicate check: compare with every existing data product. If it clearly describes the same data as an existing product (despite wording, abbreviations or plurals), decision DUPLICATE with matchedName = that PRODUCT_NAME copied exactly and sameTeam true/false. Only when confidence is at least 0.8; otherwise NEW.
2. canonicalName: a short clean Title Case product name (max 60 chars), no team or area prefix, no filler like 'data product' or 'dataset'.
3. classification: keep the requested one unless it is clearly too low for the data described (Restricted for personal, health, safety-incident detail or regulated data; Confidential for commercially sensitive or financial data; Internal for routine operational data; Public only if clearly meant for external release). If you raise it, set classificationChanged true and explain.
4. domain: the requested one, or a concise subject area if blank (e.g. EHS, Supply Chain, Finance, Commercial, HR).

confidence is 0 to 1; reasoning is one or two short sentences for the reviewer."""
AI_SCHEMA = json.dumps({"decision": "NEW", "matchedName": "", "sameTeam": False, "canonicalName": "Incident Metrics", "classification": "Internal",
                        "classificationChanged": False, "domain": "EHS", "confidence": 0.9, "reasoning": "No existing product covers this data."})

def src(name):
    return (B / name).read_text()

nodes, conns = [], {}
def node(name, type_, ver, pos, params, **extra):
    n = {'id': str(uuid.uuid4()), 'name': name, 'type': type_, 'typeVersion': ver, 'position': list(pos), 'parameters': params}
    n.update(extra); nodes.append(n); return n
def link(a, b, out=0, kind='main'):
    c = conns.setdefault(a, {}).setdefault(kind, [])
    while len(c) <= out: c.append([])
    c[out].append({'node': b, 'type': kind, 'index': 0})
def webhook(name, method, path, pos):
    return node(name, 'n8n-nodes-base.webhook', 2.1, pos, {'httpMethod': method, 'path': path, 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}, credentials=HDR)
def snowflake(name, query, pos, **extra):
    return node(name, 'n8n-nodes-base.snowflake', 1.2, pos, {'operation': 'executeQuery', 'query': query}, credentials=SF, **extra)
def code(name, js, pos, **extra):
    return node(name, 'n8n-nodes-base.code', 2, pos, {'mode': 'runOnceForAllItems', 'language': 'javaScript', 'jsCode': js}, **extra)
def respond(name, body_expr, pos, status_expr=None):
    opts = {'responseHeaders': {'entries': [{'name': 'Cache-Control', 'value': 'no-store'}]}}
    if status_expr: opts['responseCode'] = status_expr
    return node(name, 'n8n-nodes-base.respondToWebhook', 1.1, pos, {'respondWith': 'json', 'responseBody': body_expr, 'options': opts})
def execute(name, wf, fields, values, pos, wait):
    schema = [{'id': f, 'displayName': f, 'required': False, 'defaultMatch': False, 'display': True, 'canBeUsedToMatch': True, 'type': 'string'} for f in fields]
    return node(name, 'n8n-nodes-base.executeWorkflow', 1.4, pos, {
        'source': 'database', 'mode': 'once', 'options': {'waitForSubWorkflow': wait},
        'workflowId': {'__rl': True, 'mode': 'id', 'value': wf[0], 'cachedResultName': wf[1]},
        'workflowInputs': {'mappingMode': 'defineBelow', 'matchingColumns': [], 'schema': schema, 'value': values}}, onError='continueRegularOutput')
def cond_eq(left, right):
    return {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'loose', 'version': 2},
            'conditions': [{'id': str(uuid.uuid4()), 'leftValue': left, 'rightValue': right, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}

# ---- GET lists
webhook('Lists', 'GET', 'minerva-web/api/lists', (0, 0))
snowflake('Load Lists', src('web.load_context.sql').strip(), (220, 0))
code('Format Lists', src('web.format_lists.js'), (440, 0))
respond('Respond Lists', '={{ JSON.stringify($json) }}', (660, 0))
for a, b in [('Lists', 'Load Lists'), ('Load Lists', 'Format Lists'), ('Format Lists', 'Respond Lists')]: link(a, b)

# ---- POST submit
webhook('Submit', 'POST', 'minerva-web/api/submit', (0, 300))
snowflake('Load Submit Context', src('web.load_context.sql').strip(), (220, 300))
code('Validate Submission', src('web.validate_submission.js'), (440, 300))
node('Submission Valid?', 'n8n-nodes-base.if', 2.2, (660, 300), {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'loose', 'version': 2},
    'conditions': [{'id': str(uuid.uuid4()), 'leftValue': '={{ $json.valid }}', 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}})
node('AI Review', '@n8n/n8n-nodes-langchain.agent', 3.1, (880, 220), {'promptType': 'define', 'text': '={{ $json.aiPrompt }}', 'hasOutputParser': True, 'options': {'systemMessage': AI_SYSTEM}}, onError='continueRegularOutput')
node('AI Review Model', '@n8n/n8n-nodes-langchain.lmChatAnthropic', 1.6, (820, 420), {'model': {'__rl': True, 'cachedResultName': 'Claude Sonnet 5', 'mode': 'list', 'value': 'claude-sonnet-5'}, 'options': {}},
     credentials={'anthropicApi': {'id': None, 'name': 'Gateway credits', '__aiGatewayManaged': True}})
node('AI Review Parser', '@n8n/n8n-nodes-langchain.outputParserStructured', 1.3, (980, 420), {'jsonSchemaExample': AI_SCHEMA})
code('Build Insert', src('web.build_insert.js'), (1100, 220))
snowflake('Insert Submission', '={{ $json.sql }}', (1320, 220))
execute('Notify Reviewer', NOTIFIER, NOTIFIER_FIELDS, {
    'eventType': 'WEB_REVIEW_REQUESTED', 'teamId': '', 'to': "={{ $('Build Insert').first().json.reviewerTo }}", 'audience': '',
    'subject': "={{ $('Build Insert').first().json.reviewerSubject }}", 'body': "={{ $('Build Insert').first().json.reviewerBody }}"}, (1540, 220), False)
respond('Respond Submitted', "={{ JSON.stringify($('Build Insert').first().json.response) }}", (1760, 220))
respond('Respond Invalid', '={{ JSON.stringify({ ok: false, errors: $json.errors, naming: $json.naming || null }) }}', (880, 480), '={{ $json.httpStatus || 400 }}')
for a, b in [('Submit', 'Load Submit Context'), ('Load Submit Context', 'Validate Submission'), ('Validate Submission', 'Submission Valid?'),
             ('AI Review', 'Build Insert'), ('Build Insert', 'Insert Submission'), ('Insert Submission', 'Notify Reviewer'), ('Notify Reviewer', 'Respond Submitted')]: link(a, b)
link('Submission Valid?', 'AI Review', 0); link('Submission Valid?', 'Respond Invalid', 1)
link('AI Review Model', 'AI Review', kind='ai_languageModel'); link('AI Review Parser', 'AI Review', kind='ai_outputParser')

# ---- GET review
webhook('Review', 'GET', 'minerva-web/api/review', (0, 700))
snowflake('Load Review', src('web.load_by_token.sql').strip(), (220, 700), alwaysOutputData=True)
code('Format Review', src('web.format_review.js'), (440, 700))
respond('Respond Review', '={{ JSON.stringify($json) }}', (660, 700), '={{ $json.httpStatus || 200 }}')
for a, b in [('Review', 'Load Review'), ('Load Review', 'Format Review'), ('Format Review', 'Respond Review')]: link(a, b)

# ---- POST decide
webhook('Decide', 'POST', 'minerva-web/api/decide', (0, 1000))
snowflake('Load Decision', src('web.load_by_token.sql').strip(), (220, 1000), alwaysOutputData=True)
code('Plan Decision', src('web.plan_decision.js'), (440, 1000))
routes = ['reject', 'team', 'product', 'invalid']
node('Decision Route', 'n8n-nodes-base.switch', 3.2, (660, 1000), {'rules': {'values': [{'conditions': cond_eq('={{ $json.route }}', r), 'renameOutput': True, 'outputKey': r} for r in routes]}, 'options': {}})
execute('Run Save Team', SAVE_TEAM, TEAM_FIELDS, {f: "={{ String($('Plan Decision').first().json.args.%s ?? '') }}" % f for f in TEAM_FIELDS}, (900, 900), True)
execute('Run Register Product', REGISTER, PRODUCT_FIELDS, {f: "={{ String($('Plan Decision').first().json.args.%s ?? '') }}" % f for f in PRODUCT_FIELDS}, (900, 1100), True)
code('Record Decision', src('web.record_decision.js'), (1140, 1000))
snowflake('Update Submission', '={{ $json.sql }}', (1360, 1000))
execute('Notify Submitter', NOTIFIER, NOTIFIER_FIELDS, {
    'eventType': "={{ 'WEB_SUBMISSION_' + $('Record Decision').first().json.status }}", 'teamId': '', 'to': "={{ $('Record Decision').first().json.submitterTo }}", 'audience': '',
    'subject': "={{ $('Record Decision').first().json.submitterSubject }}", 'body': "={{ $('Record Decision').first().json.submitterBody }}"}, (1580, 1000), False)
respond('Respond Decision', "={{ JSON.stringify($('Record Decision').first().json.response) }}", (1800, 1000), "={{ $('Record Decision').first().json.response.httpStatus || 200 }}")
respond('Respond Decision Invalid', '={{ JSON.stringify({ ok: false, errors: $json.errors }) }}', (900, 1300), '={{ $json.httpStatus || 400 }}')
for a, b in [('Decide', 'Load Decision'), ('Load Decision', 'Plan Decision'), ('Plan Decision', 'Decision Route'), ('Run Save Team', 'Record Decision'),
             ('Run Register Product', 'Record Decision'), ('Record Decision', 'Update Submission'), ('Update Submission', 'Notify Submitter'), ('Notify Submitter', 'Respond Decision')]: link(a, b)
link('Decision Route', 'Record Decision', 0); link('Decision Route', 'Run Save Team', 1); link('Decision Route', 'Run Register Product', 2); link('Decision Route', 'Respond Decision Invalid', 3)

wf = {'name': NAME, 'nodes': nodes, 'connections': conns, 'settings': {'executionOrder': 'v1', 'availableInMCP': True}}
out = B / 'web_api.workflow.json'
out.write_text(json.dumps(wf, indent=1))
print('wrote', out.relative_to(ROOT), len(nodes), 'nodes')

if '--push' in sys.argv:
    env = {}
    for line in (ROOT / '.env').read_text().splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            k, v = line.split('=', 1); env[k.strip()] = v.split(' #')[0].strip()
    base = env['N8N_BASE_URL'].rstrip('/') + '/api/v1'
    def api(method, path, data=None):
        cmd = ['curl', '-sS', '-X', method, '-H', 'X-N8N-API-KEY: ' + env['N8N_API_KEY'], '-H', 'Content-Type: application/json', base + path]
        if data is not None: cmd += ['--data-binary', '@-']
        r = subprocess.run(cmd, input=json.dumps(data) if data is not None else None, capture_output=True, text=True, check=True)
        return json.loads(r.stdout) if r.stdout.strip() else {}
    found = [w for w in api('GET', '/workflows?limit=250').get('data', []) if w['name'] == NAME]
    if found:
        wid = found[0]['id']; api('PUT', '/workflows/' + wid, wf); print('updated', wid)
    else:
        wid = api('POST', '/workflows', wf)['id']; print('created', wid)
    r = api('POST', '/workflows/' + wid + '/activate')
    print('active', r.get('active'), wid)
