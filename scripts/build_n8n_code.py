#!/usr/bin/env python3
"""Build n8n Code-node sources: paste n8n/lib/naming.js wherever a node file has /*@naming*/.

Output goes to n8n/lib/build/ (generated, committed so reviewers see exactly what runs in n8n).
"""
import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
lib = (root / 'n8n/lib/naming.js').read_text()
src = root / 'n8n/lib/nodes'
out = root / 'n8n/lib/build'
out.mkdir(exist_ok=True)
# Libraries pasted after naming.js where a node has /*@<name>*/; their require() of naming.js becomes
# the globals. platform_records.js (DEC-38) is platform-agnostic; naming_aws.js and naming_dbx.js exist
# only on their platform branches.
import re
extra = {}
for name in ('platform_records.js', 'naming_aws.js', 'naming_dbx.js', 'dbx_free.js'):
    fp = root / 'n8n/lib' / name
    if fp.exists():
        t = fp.read_text()
        t = re.sub(r"\(typeof module !== 'undefined' && module\.exports\) \? require\('\./naming\.js'\) : (\{[^}]*\});", r"\1;", t)
        assert 'require(' not in t, name
        extra[name] = t
for f in sorted(src.iterdir()):
    text = f.read_text()
    if '/*@naming*/' in text:
        text = text.replace('/*@naming*/', '// ---- begin n8n/lib/naming.js ----\n' + lib.strip() + '\n// ---- end n8n/lib/naming.js ----')
    for name, t in extra.items():
        marker = '/*@' + name.replace('.js', '') + '*/'
        if marker in text:
            text = text.replace(marker, '// ---- begin n8n/lib/' + name + ' ----\n' + t.strip() + '\n// ---- end n8n/lib/' + name + ' ----')
    (out / f.name).write_text(text)
    print('built', f.name, len(text))

# Syntax-check every built Code node (n8n runs them as a function body).
import subprocess
for f in sorted(out.glob('*.js')):
    r = subprocess.run(['node', '-e', 'new Function(require("fs").readFileSync(process.argv[1], "utf8"))', str(f)], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit('syntax error in ' + f.name + ':\n' + r.stderr[-800:])
print('syntax ok')

# Generated migration SQL (same statements the Naming Migration workflow runs), one file per migration.
gen = r"""
const fs=require('fs'); const items=new Function(fs.readFileSync(process.argv[1],'utf8'))();
const by=(ph)=>items.filter(i=>ph.includes(i.json.phase));
const body=(xs)=>xs.map(i=>'\n-- ['+i.json.phase+' / '+i.json.kind+']\n'+i.json.sql+';').join('\n')+'\n';
const gen='-- GENERATED from n8n/lib/nodes/migration.plan.js (+ n8n/lib/naming.js) by scripts/build_n8n_code.py. Do not edit by hand.\n-- Run by the n8n workflow "Minerva – Naming Migration" (t9HIyvUyFSEzpedK) as N8N_SVC / N8N_AGENT_ROLE,\n-- which also writes CHANGE_REQUEST and AUDIT_EVENT (and ACCESS_GRANT_LOG for 032). Statements run one by one, in order.\n';
fs.writeFileSync(process.argv[2]+'/031_source_catalog_and_rename.sql', '-- 031_source_catalog_and_rename.sql\n'+gen+'-- Phase 031: source catalog + D-6 persona map. Phase 032: DEC-24 rename of the CORP_EHS sandbox objects (decision C).\n'+body(by(['031','032'])));
fs.writeFileSync(process.argv[2]+'/035_change_log_coverage.sql', '-- 035_change_log_coverage.sql\n'+gen+'-- Complete change log (DEC-31): every AUDIT_EVENT, intake decision, Okta account change and access grant becomes a closed CHANGE_REQUEST via SP_SYNC_CHANGE_LOG, called every 10 minutes by the n8n workflow Minerva – Change Log Sync.\n'+body(by(['035'])));
fs.writeFileSync(process.argv[2]+'/036_target_platform.sql', '-- 036_target_platform.sql\n'+gen+'-- Primary warehouse per team (DEC-32): TEAM.TARGET_PLATFORM (default SNOWFLAKE), REF_TARGET_PLATFORM (what the intake site offers) and PLATFORM_ENVIRONMENT (one row per platform and stage, DEC-33). Main workflows act only on SNOWFLAKE teams.\n'+body(by(['036'])));
fs.writeFileSync(process.argv[2]+'/037_platform_contract.sql', '-- 037_platform_contract.sql\n'+gen+'-- Global intake site (DEC-37): REF_TARGET_PLATFORM gets the n8n workflow IDs that preview, set up teams and register products for each warehouse; WEB_SUBMISSION records the chosen warehouse.\n'+body(by(['037'])));
fs.writeFileSync(process.argv[2]+'/038_platform_operations.sql', '-- 038_platform_operations.sql\n'+gen+'-- Platform operations queue (DEC-38): PLATFORM_OPERATION holds what a non-Snowflake platform must build; its runner applies it when the stage is READY and records the outcome. ACCESS_GRANT_LOG gets PLATFORM; the AWS and Databricks provisioners are registered (platforms stay closed).\n'+body(by(['038'])));
fs.writeFileSync(process.argv[2]+'/039_open_databricks.sql', '-- 039_open_databricks.sql\n'+gen+'-- Open Databricks for intake requests (DEC-40): the site accepts it as a primary warehouse and approvals hand off to the Databricks Provisioner. Work waits in PLATFORM_OPERATION until the Databricks sandbox is READY and its runner is on.\n'+body(by(['039'])));
fs.writeFileSync(process.argv[2]+'/034_web_intake.sql', '-- 034_web_intake.sql\n'+gen+'-- Public intake site (DEC-30): WEB_SUBMISSION holds requests until a reviewer in WEB_REVIEWERS approves or rejects; WEB_BASE_URL is the CloudFront site.\n'+body(by(['034'])));
fs.writeFileSync(process.argv[2]+'/033_owning_entity.sql', '-- 033_owning_entity.sql\n'+gen+'-- Owning-entity list (DEC-28): REF_OWNING_ENTITY (enterprises seeded; functions added by a steward) and V_OWNING_ENTITY (adds every active team as a SUBGROUP).\n'+body(by(['033'])));
"""
subprocess.run(['node', '-e', gen, str(out / 'migration.plan.js'), str(root / 'snowflake/migrations')], check=True)
print('generated snowflake/migrations/031, 033, 034, 035, 036, 037, 038 and 039 sql')
