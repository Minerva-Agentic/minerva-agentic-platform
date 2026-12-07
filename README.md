# Minerva Agentic Platform

An **agentic-first redesign** of how Minerva data teams are created, how data products are registered, and how they move from sandbox to production.

Built as part of the Harvard Agentic AI intensive. Owner: Jamaal Smith.

> **Status: working prototype, trial mode on.** Every email the platform sends goes only to the project owner and is tagged `[TRIAL]`. Snowflake stands in for AWS SageMaker Unified Studio; this is the only deliberate platform difference from Cargill's Minerva.

## What it does

| Today (human-first) | This design (agentic-first) |
|---|---|
| Forms, tickets and admins create teams and accounts | An **Orchestrator agent** plans the change, a human approves it in chat, and tools create the team, Okta account, Snowflake access and Git record |
| SailPoint request → reviewer → role assignment | The agent grants Snowflake roles directly and logs each grant in `ACCESS_GRANT_LOG` |
| Hand-written ServiceNow change records and CAB meetings | Agents create and close change records (`CHANGE_REQUEST`, CHG numbers) with Git and promotion evidence |
| Batched releases | **Per-item promotion** SBX → DEV → UAT the moment a named human approves; UAT simulations nominate for PROD; a human picks the PROD date and time |
| Development waits weeks for security and privacy assessments | Ingestion pipelines can be built in DEV right away; the assessments gate DEV → UAT |

Every deliberate departure from the current operating model is logged in [`docs/org-changes.md`](docs/org-changes.md).

## Architecture

```
            ┌──────────────────────── Orchestrator Agent (n8n, Claude) ───────────────────────┐
 chat ────▶ │ lookup ▸ plan ▸ human "yes" ▸ save_team / register_data_product                 │
            └───────────────┬─────────────────────────────────────────────────────────────────┘
                            ▼
   Snowflake (records, grants, environments) ◀──▶ GitHub (area repos, PRs auto-merge) ◀── human PRs
                            │
   Okta (accounts, SSO)     ▼
            SBX ──approve──▶ DEV ──ingestion + design sign-off──▶ UAT ──simulation──▶ nominate
                                                                     human sets date ──▶ PROD
   Every step ──▶ Notifier (trial mode) ──▶ email     Every promotion ──▶ CHANGE_REQUEST + ACCESS_GRANT_LOG
```

- **Orchestration, not a swarm:** one agent coordinates fixed, tested tools.
- **Runtime:** n8n Cloud. **Data and records:** Snowflake (`MINERVA_AGENTIC.TEAM_SETUP`). **Identity:** Okta SAML SSO. **Paper trail:** GitHub org `Minerva-Agentic`.

## Repo layout

| Path | Contents |
|---|---|
| `docs/` | Design docs: architecture diagrams, workflow diagrams, decision log and handoff, environments, policy rules (v1), agentic-first optimizations (v2), org-change register, system overview |
| `n8n/` | Index of the n8n workflows and the agent. Exported workflow JSON goes in `n8n/workflows/` (see `scripts/export_n8n.sh`) |
| `snowflake/migrations/` | DDL for the environment model, trial mode and change management |
| `scripts/` | Utility scripts (n8n export) |
| `CLAUDE.md` | Instructions for Claude Code sessions continuing this work |

## Try it (demo flow)

1. **Orchestrator chat** in n8n: create a team or register a data product. It lands in Sandbox.
2. **Approvals form** (`/form/minerva-approvals`): confirm a registration (SBX → DEV), give the ingestion and design sign-offs (DEV → UAT), or schedule PROD.
3. **Runner** (every 5 minutes, automatic): runs UAT simulations, nominates products for PROD and executes scheduled promotions.
4. **Evidence:** `[TRIAL]` emails, plus these Snowflake views:
   - `V_TRIAL_SHOWCASE`: full timeline
   - `V_CHANGE_LIST`: change register
   - `V_ACCESS_GRANTS_ACTIVE`: who has access

## Where to start reading

1. [`docs/architecture.md`](docs/architecture.md): **visual guide** — system context, the approve → promote flow, environment lifecycle, trial mode, data model
2. [`docs/workflows.md`](docs/workflows.md): every n8n workflow, node by node
3. [`docs/decisions-and-handoff.md`](docs/decisions-and-handoff.md): decisions, inventory, known gaps, next steps
4. [`docs/environments.md`](docs/environments.md): the SBX → DEV → UAT → PROD lifecycle
5. [`docs/org-changes.md`](docs/org-changes.md): what changes organizationally, and why
