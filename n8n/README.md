# n8n workflows and agent

Instance: https://jdsmithsandboxhdsi.app.n8n.cloud · project `G5iA93PZUdLBImXy`

Workflow JSON exports go in `workflows/`. To refresh them, run `scripts/export_n8n.sh`; it needs an n8n API key in `.env`.

| Component | ID | Type | State |
|---|---|---|---|
| Minerva Orchestrator (n8n Agent, claude-sonnet-5) | RVqlQfj4LvQ8SDLP | Agent (chat) | Published |
| Minerva Tool – Lookup Teams and Products | vr24fZZS2mVQKW9H | Agent tool | Published |
| Minerva Tool – Save Team | 33KHOAd4LabyRGV4 | Agent tool (requires approval) | Published |
| Minerva Tool – Register Data Product | fOP01ezdzo52p1vv | Agent tool (requires approval) | Published |
| Minerva – Team Setup Form | xcqiTr7S0PgYhIdf | Form (alternative intake) | Draft |
| Minerva – Git Publisher (area repos) | TmHY0z2rNeodo0mw | Sub-workflow | Published |
| Minerva – Git Ingest (area repos) | eHLR7UuDqlnOq5EW | Org webhook `/webhook/minerva-github-v2` | Published |
| Minerva – Access Provisioner | odk0z4RfOiP4JpE2 | Sub-workflow | Published |
| Minerva – Okta Provisioner | 9abeUESprcj8grJB | Sub-workflow | Published |
| Minerva – Product Provisioner | LUgsiwXiDn1qEE6G | Sub-workflow (SBX registration only) | Published |
| Minerva – Environment Promoter | Fg7CyhoABAuDTlgG | Sub-workflow (writes promotion, change and grant records) | Published |
| Minerva – Environment Approvals | pW4xw6Qcz7lzCjOf | Form `/form/minerva-approvals` | Published |
| Minerva – Environment Runner | aSMk7vWBGe8yNZCN | Schedule (every 5 min) | Published |
| Minerva – Notifier (trial-mode aware) | 7OmumMNCTE8yiiB4 | Sub-workflow (Gmail) | Published |
| Minerva – Area Repo Health Check | IrYdXqlyJculCdJF | Manual | — |
| Minerva – Environment Model Migration | 8gn28myeISYmChpT | One-off DDL | Run |
| Minerva – Trial Mode Setup | mPFpUXUwXGcVzmhH | One-off DDL | Run |
| Minerva – Change Management Setup | Sm6DRqVauSLYBiLl | One-off DDL | Run |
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
