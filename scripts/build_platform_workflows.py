"""Generate the Provisioner and Operation Runner workflows for one platform (DEC-38) from a branch build.

Usage: python3 scripts/build_platform_workflows.py <repo> <aws|dbx> <AWS|DATABRICKS> <Label> <executor Lambda ARN> <outdir>
Run scripts/build_n8n_code.py on the branch first; upload the JSON with the n8n API (PUT keeps the workflow ID).
"""
import json, sys, pathlib, uuid
repo, pfx, plat, label, fn_arn, outdir = sys.argv[1:7]
b = pathlib.Path(repo) / 'n8n/lib/build'
code = lambda f: (b / f).read_text()
SF = {"snowflake": {"id": "JCY35q9NMV7bbuFF", "name": "Snowflake account"}}
def node(name, typ, ver, params, pos, **kw):
    n = {"parameters": params, "id": str(uuid.uuid4()), "name": name, "type": typ, "typeVersion": ver, "position": pos}
    n.update(kw); return n
def js(name, src, pos): return node(name, "n8n-nodes-base.code", 2, {"jsCode": src}, pos)
def sf(name, pos, q="{{ $json.sql }}"): return node(name, "n8n-nodes-base.snowflake", 1.2, {"operation": "executeQuery", "query": q}, pos, credentials=SF)
def conn(*pairs):
    c = {}
    for a, z, *o in pairs:
        out = o[0] if o else 0
        c.setdefault(a, {"main": []})
        while len(c[a]["main"]) <= out: c[a]["main"].append([])
        c[a]["main"][out].append({"node": z, "type": "main", "index": 0})
    return c
inputs = ["submissionId", "kind", "teamName", "targetPlatform", "payload", "naming", "reviewer", "dryRun"]
prov_nodes = [
    node("Provision Request", "n8n-nodes-base.executeWorkflowTrigger", 1.3, {"inputSource": "workflowInputs", "workflowInputs": {"values": [{"name": i, "type": "string"} for i in inputs]}}, [0, 300]),
    js("Prepare", code(pfx + '.provision_prepare.js'), [220, 300]),
    sf("Load Context", [440, 300], "{{ $json.contextSql }}"),
    js("Plan", code(pfx + '.provision_plan.js'), [660, 300]),
    node("Apply?", "n8n-nodes-base.if", 2.2, {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"}, "combinator": "and", "conditions": [
        {"leftValue": "={{ $json.valid }}", "operator": {"type": "boolean", "operation": "true", "singleValue": True}},
        {"leftValue": "={{ $json.dryRun }}", "operator": {"type": "boolean", "operation": "false", "singleValue": True}}]}}, [880, 300]),
    js("One Statement Per Item", "return $input.first().json.statements.map(sql => ({ json: { sql } }));", [1100, 200]),
    sf("Apply Records", [1320, 200]),
    js("Result", "// Contract output (docs/platform-contract.md): what the Web API records and emails.\nreturn [{ json: $('Plan').first().json.result }];", [1540, 200]),
    js("Report", "// Rejected request, or dryRun: nothing was written.\nconst p = $('Plan').first().json;\nreturn [{ json: p.valid ? Object.assign({}, p.result, { statements: p.statements }) : p.result }];", [1100, 420]),
]
prov = {"name": f"Minerva – {label} Provisioner", "nodes": prov_nodes,
        "connections": conn(("Provision Request", "Prepare"), ("Prepare", "Load Context"), ("Load Context", "Plan"), ("Plan", "Apply?"), ("Apply?", "One Statement Per Item", 0), ("Apply?", "Report", 1), ("One Statement Per Item", "Apply Records"), ("Apply Records", "Result")),
        "settings": {"executionOrder": "v1", "availableInMCP": True}}
run_nodes = [
    node("Every 15 minutes", "n8n-nodes-base.scheduleTrigger", 1.2, {"rule": {"interval": [{"field": "minutes", "minutesInterval": 15}]}}, [0, 200]),
    node("Run now", "n8n-nodes-base.manualTrigger", 1, {}, [0, 400]),
    js("Build Query", code(pfx + '.runner_query.js'), [220, 300]),
    sf("Load Ready Operations", [440, 300]),
    js("Claim", code(pfx + '.runner_claim.js'), [660, 300]),
    sf("Claim Operations", [880, 300]),
    js("Executor Payloads", code('platform.runner_payloads.js'), [1100, 300]),
    node("Invoke Provisioner", "n8n-nodes-base.awsLambda", 1.1, {"authentication": "iam", "operation": "invoke", "function": fn_arn, "qualifier": "$LATEST", "invocationType": "RequestResponse", "payload": "={{ JSON.stringify($json.payload) }}"}, [1320, 300], onError="continueRegularOutput", credentials={"aws": {"id": "gkEOKErPQBVBIVZ4", "name": "AWS (IAM) account"}}),
    js("Record Results", code(pfx + '.runner_record.js'), [1540, 300]),
    sf("Apply Results", [1760, 300]),
]
runner = {"name": f"Minerva – {label} Operation Runner", "nodes": run_nodes,
          "connections": conn(("Every 15 minutes", "Build Query"), ("Run now", "Build Query"), ("Build Query", "Load Ready Operations"), ("Load Ready Operations", "Claim"), ("Claim", "Claim Operations"), ("Claim Operations", "Executor Payloads"), ("Executor Payloads", "Invoke Provisioner"), ("Invoke Provisioner", "Record Results"), ("Record Results", "Apply Results")),
          "settings": {"executionOrder": "v1", "availableInMCP": True}}
for k, wf in (("provisioner", prov), ("runner", runner)):
    p = pathlib.Path(outdir) / f"{pfx}.{k}.json"; p.write_text(json.dumps(wf, indent=1)); print(p, len(p.read_text()))
