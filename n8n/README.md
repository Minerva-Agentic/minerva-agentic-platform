# n8n workflows and agent

Instance: https://jdsmithsandboxhdsi.app.n8n.cloud · project `G5iA93PZUdLBImXy`

Workflow JSON exports go in `workflows/`. To refresh them, run `scripts/export_n8n.sh`; it needs an n8n API key in `.env`.

| Component | ID | Type | State |
|---|---|---|---|
| Minerva Orchestrator (n8n Agent, claude-sonnet-5) | RVqlQfj4LvQ8SDLP | Agent (chat) | Published 2026-12-07 with the naming questions and the controlled source list; owning-entity menu (DEC-28) published 2026-12-07 |
| Minerva Tool – Lookup Teams and Products | vr24fZZS2mVQKW9H | Agent tool (returns each team's owning-entity choices, DEC-28) | Published |
| Minerva Tool – Save Team | 33KHOAd4LabyRGV4 | Agent tool (requires approval) | Published |
| Minerva Tool – Register Data Product | fOP01ezdzo52p1vv | Agent tool (requires approval) | Published |
| Minerva – Team Setup Form | xcqiTr7S0PgYhIdf | Form `/form/96e2902e-3b69-4483-88f4-fd565d11af47` (alternative intake; source and owning-entity pull-downs, DEC-26/28) | Published 2026-12-07 |
| Minerva – Git Publisher (area repos) | TmHY0z2rNeodo0mw | Sub-workflow | Published |
| Minerva – Git Ingest (area repos) | eHLR7UuDqlnOq5EW | Org webhook `/webhook/minerva-github-v2` | Published |
| Minerva – Access Provisioner | odk0z4RfOiP4JpE2 | Sub-workflow | Published 2026-12-07 on DEC-24/27 naming (`n8n/lib/nodes/access.plan_access.js`); all teams reconciled (execution 131). Okta failures are recorded as `OKTA_PROVISION_FAILED` and don't fail the run (DEC-29) |
| Minerva – Okta Provisioner | 9abeUESprcj8grJB | Sub-workflow | Published; hands-off (DEC-29): activates STAGED users on re-run, activation email to the person only when trial mode is off or allowlisted |
| Minerva – Product Provisioner | LUgsiwXiDn1qEE6G | Sub-workflow: creates the empty `<OWNING_ENTITY>_<PRODUCT>_SND` database at registration (DEC-25) | Published |
| Minerva – Environment Promoter | Fg7CyhoABAuDTlgG | Sub-workflow (DEV/QA/PRD product databases from `RESOLVED_NAMES`; writes promotion, change and grant records) | Published |
| Minerva – Environment Approvals | pW4xw6Qcz7lzCjOf | Form `/form/minerva-approvals` | Published |
| Minerva – Environment Runner | aSMk7vWBGe8yNZCN | Schedule (every 5 min) | Published |
| Minerva – Notifier (trial-mode aware) | 7OmumMNCTE8yiiB4 | Sub-workflow (Gmail) | Published |
| Minerva – Area Repo Health Check | IrYdXqlyJculCdJF | Manual | — |
| Minerva – Environment Model Migration | 8gn28myeISYmChpT | One-off DDL | Run |
| Minerva – Trial Mode Setup | mPFpUXUwXGcVzmhH | One-off DDL | Run |
| Minerva – Change Management Setup | Sm6DRqVauSLYBiLl | One-off DDL | Run |
| Minerva – Product Naming Setup | xV2asiUCEI1mjBos | One-off DDL (migration 030) | Run |
| Minerva – Web API (public intake) | DN4PvReY30LuqEjm | 4 webhooks behind CloudFront `/api/*` (lists, submit, review, decide); built by `scripts/build_web_api.py` from `lib/nodes/web.*` | Published 2026-12-07 (DEC-30); site code in `web/` |
| Minerva – Change Log Sync | WJM1CGQWBrxbJXEI | Every 10 minutes: `CALL SP_SYNC_CHANGE_LOG()` so every activity has a change record | Published 2026-12-07 (DEC-31) |
| Minerva – Naming Migration (031/032) | t9HIyvUyFSEzpedK | One-off DDL + rename (migration 031/032) | Run 2026-12-07 (executions 128, 130): CORP_EHS renamed, empty `CORP_EHS_DB` and `CORP_EHS_OWNER` retired. Migration 033 (owning-entity list) run 2026-12-07 (execution 135). Migration 034 (public intake: `WEB_SUBMISSION`, `WEB_REVIEWERS`, `WEB_BASE_URL`) run 2026-12-07 (execution 241). Migration 035 (complete change log, DEC-31) run 2026-12-07 (execution 324). Migration 036 (primary warehouse per team: `TARGET_PLATFORM`, `PLATFORM_ENVIRONMENT`, DEC-32) run 2026-12-09 (execution 1090). In n8n it now only runs phase 036, which is safe to re-run |
| Minerva – Trial Email Test | bWiS430hvzzHWjrP | Manual test | Passed |
| Minerva – Create Platform Repo | PkPEFIlLEVkP9Q0G | One-off (created this repo) | Run |
| Old Git Publisher / old Git Ingest | BBckGqMUtnPGcyYX / RnkhYRlBDp9LriUC | — | Unpublished; archive |

The credentials are referenced by ID only; no secrets are stored here.

| Credential | ID |
|---|---|
| Snowflake account | JCY35q9NMV7bbuFF |
| GitHub account | PBA759tz9PZSwMO3 |
| Okta account | s8BTC09zPwCBMrVm |
| Anthropic account | hzfnlIbItmbuTRtv |
| Gmail account | ncYGgWHIEF9zRCNt |

## Platform contract (DEC-37)

The Web API serves `/api/preview` and hands approved non-Snowflake requests to the workflows registered in `REF_TARGET_PLATFORM`. Inputs, outputs and duties of those workflows: `docs/platform-contract.md`.

## Shared code (`n8n/lib`)

The naming logic lives once in `n8n/lib/naming.js` (tests: `node --test n8n/lib/naming.test.js`). Code-node sources are in `n8n/lib/nodes/`; `python3 scripts/build_n8n_code.py` pastes `naming.js` in place of the `/*@naming*/` marker and writes `n8n/lib/build/`. Paste the built files into the matching nodes of Register Data Product and Product Provisioner. Never edit the naming code inside n8n directly.

**Snowflake-only guard (DEC-32, 2026-12-09).** The Product Provisioner, Environment Promoter, Git Ingest and Access Provisioner load only teams whose `TARGET_PLATFORM` is `SNOWFLAKE`, so a team on AWS or Databricks never gets Snowflake objects or grants. Those teams are handled by their own platform workflows, which also call the Okta Provisioner directly, because the Access Provisioner no longer reaches them.
