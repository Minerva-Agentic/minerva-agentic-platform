# Minerva — Environments & Human Hand-offs (built 2026-12-07)

## Lifecycle
```
Register (form / Orchestrator) ─▶ SBX ── Registration approver ──▶ DEV   (immediate, per item)
DEV: ingestion pipelines + product design ── Ingestion approver + Design approver ──▶ UAT (immediate, per product, when both signed)
UAT: simulations (every 5 min) ── pass ──▶ NOMINATED (automatic)
NOMINATED ── human sets date/time ──▶ SCHEDULED ── at that time ──▶ PROD (automatic)
```
- **Per-item promotion:** confirming 5 of 20 sandbox products promotes exactly those 5 at the moment of approval. The rest stay in SBX until they are confirmed. There is no batching and no delay.
- A team must be confirmed (SBX → DEV) before its products can be confirmed.
- SBX holds teams, members, roles and product registrations, plus each product's **empty** database and schemas (`…_SND`, DEC-25). No data, no ingestion, no design.
- Ingestion pipelines may be built and tested in DEV before the GIS/Privacy assessments finish. The assessment IDs gate the DEV → UAT ingestion sign-off (OC-13; enforcement not yet built).
- **Deliberate deviation from the Minerva Platform Policy:** the policy's SBX has no promotion path. Here, SBX is the registration stage that promotes to DEV.

## Snowflake (MINERVA_AGENTIC.TEAM_SETUP)

**Stage columns on `TEAM` and `DATA_PRODUCT`:**
- `ENV_STAGE`: SBX / DEV / UAT / PROD
- `STAGE_STATUS`: REGISTERED, IN_DEV, IN_UAT, SIMULATION_FAILED, NOMINATED, SCHEDULED, LIVE
- `STAGE_UPDATED_AT`

**Tables:**
- `PROMOTION_GATE` records every human decision:
  - gate type: REGISTRATION / INGESTION / DESIGN / PROD_SCHEDULE
  - decision, approver email, approver basis, comments, `DECIDED_AT`
- `PROMOTION_EVENT` records every promotion, nomination, scheduling and failure:
  - `EVENT_AT` timestamp
  - `TRIGGER_TYPE`: HUMAN_APPROVAL, SIMULATION, SCHEDULED
  - `APPROVER_EMAIL`, `GATE_IDS`, created objects and errors
- `CHANGE_REQUEST` and `ACCESS_GRANT_LOG`: one change record and one row per member grant, written on every promotion (OC-12, OC-06).
- `SIMULATION_RUN`, `PROMOTION_SCHEDULE`.
- `APPROVER_ASSIGNMENT`:
  - CORP_EHS: jamaal_smith approves all four gates.
  - Defaults for other teams: Registration = Data Leader; Ingestion = Data Engineer/Architect; Design and PROD scheduling = Data Owner.

**Views:** `V_PROMOTION_HISTORY`, `V_ENVIRONMENT_STATUS`, `V_CHANGE_LIST`, `V_ACCESS_GRANTS_ACTIVE`, `V_TRIAL_SHOWCASE`.

**Objects created per environment on promotion:**
*As built today. DEC-25 replaces this with one database per product per environment (`LH_`/`CMP_` schemas, XSMALL warehouses in SND and DEV); see `naming-conventions.md` §4.*
- Database `<TEAM>_<ENV>` and warehouse `<TEAM>_<ENV>_WH`.
- Roles `<TEAM>_<ENV>_READER` < `_ENGINEER`, plus `_PROC`, which owns the DB, warehouse and schemas and is granted to N8N_AGENT_ROLE.
- Product schema `<TEAM>_<ENV>.<PRODUCT>` (managed access).
- Engineers write only in DEV; everyone is read-only in PROD.

Sandbox objects keep their existing names (`<TEAM>_DB`, `<TEAM>_WH` and the existing roles) for now. **DEC-24:** all objects move to the Minerva naming convention (`naming-conventions.md`): environment tokens `snd`/`dev`/`qa`/`prd` (e.g. `CORP_EHS_SND`), shared `LAKEHOUSE_<ENV>` for raw source data, persona role suffixes. Rename not yet built.

## n8n
| Workflow | ID | Role |
|---|---|---|
| Minerva – Environment Model Migration | 8gn28myeISYmChpT | One-off DDL (run) |
| Minerva – Environment Promoter | Fg7CyhoABAuDTlgG | Sub-workflow. Promotes one team or product; records the timestamp, approver, change record and grant log |
| Minerva – Environment Approvals | pW4xw6Qcz7lzCjOf | Published form `/form/minerva-approvals`. Checks the approver, records the gate, promotes immediately |
| Minerva – Environment Runner | aSMk7vWBGe8yNZCN | Published, runs every 5 min. UAT simulation stub, auto-nominates, executes due PROD schedules |
| Minerva – Notifier | 7OmumMNCTE8yiiB4 | Emails every step; trial mode redirects all of them to the owner |
| Product Provisioner | LUgsiwXiDn1qEE6G | Sandbox-only registration (no schema today; DEC-25 adds the empty `…_SND` product database) |

## Placeholders to refine
- The simulation is a stub. Resilience = a clean UAT promotion; cost = a refresh-SLA estimate on XSMALL vs `SIM_MAX_MONTHLY_CREDITS` = 50.
- "Ingestion pipelines" and "design" exist only as sign-off gates; the actual pipeline tooling in DEV is not built.
- The approvals form takes a typed email; there is no SSO on the form yet.
