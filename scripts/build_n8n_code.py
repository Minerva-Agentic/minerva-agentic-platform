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
for f in sorted(src.iterdir()):
    text = f.read_text()
    if '/*@naming*/' in text:
        text = text.replace('/*@naming*/', '// ---- begin n8n/lib/naming.js ----\n' + lib.strip() + '\n// ---- end n8n/lib/naming.js ----')
    (out / f.name).write_text(text)
    print('built', f.name, len(text))

# Syntax-check every built Code node (n8n runs them as a function body).
import subprocess
for f in sorted(out.glob('*.js')):
    r = subprocess.run(['node', '-e', 'new Function(require("fs").readFileSync(process.argv[1], "utf8"))', str(f)], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit('syntax error in ' + f.name + ':\n' + r.stderr[-800:])
print('syntax ok')

# Generated migration SQL (same statements the Naming Migration workflow runs).
gen = r"""
const fs=require('fs'); const items=new Function(fs.readFileSync(process.argv[1],'utf8'))();
const head='-- 031_source_catalog_and_rename.sql\n-- GENERATED from n8n/lib/nodes/migration.plan.js (+ n8n/lib/naming.js) by scripts/build_n8n_code.py. Do not edit by hand.\n-- Run by the n8n workflow "Minerva – Naming Migration (031/032)" (t9HIyvUyFSEzpedK) as N8N_SVC / N8N_AGENT_ROLE,\n-- which also writes CHANGE_REQUEST, AUDIT_EVENT and ACCESS_GRANT_LOG. Phase 031: source catalog + D-6 persona map.\n-- Phase 032: DEC-24 rename of the CORP_EHS sandbox objects (decision C). Statements run one by one, in order.\n';
fs.writeFileSync(process.argv[2], head + items.map(i=>'\n-- ['+i.json.phase+' / '+i.json.kind+']\n'+i.json.sql+';').join('\n')+'\n');
"""
subprocess.run(['node', '-e', gen, str(out / 'migration.plan.js'), str(root / 'snowflake/migrations/031_source_catalog_and_rename.sql')], check=True)
print('generated snowflake/migrations/031_source_catalog_and_rename.sql')
