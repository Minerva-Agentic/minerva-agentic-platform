# Minerva Agentic Workflow — Team Setup System

*Phase 1 design as of 2026-12-03. Later changes are in `environments.md` and `decisions-and-handoff.md`.*

**Goal:** an agentic-first redesign of Minerva team creation, data product registration and cloud infrastructure provisioning.

**Architecture:** orchestration (an orchestrator plus specialist workers), not a swarm.

## End-to-end flow

1. **Intake:** the Orchestrator chat or an n8n multi-page form. A GitHub PR is the human path.
2. **Subgroup Matching Agent:** decides autonomously between three outcomes:
   - MATCH_EXISTING: append to that team.
   - CREATE_NEW: create the canonical subgroup.
   - NORMALIZE_ONLY: updates only.

   The decision, confidence and reasoning are logged.
3. **Snowflake:** persists the team, members, request and audit events.
4. **Git Publisher:** opens an `agent/<request_id>` PR in the area repo. A validation Action runs and **auto-merges** agent PRs.
5. **Git Ingest:** an org webhook on merged PRs.
   - Agent PRs get PR and commit lineage stamped.
   - Human PRs are synced into Snowflake (SOURCE = GITHUB).
   - Deleted files retire teams.
6. **Access Provisioner:** for each team it:
   - creates roles, a database and a warehouse
   - creates an SSO-only Snowflake user per member
   - grants or revokes roles
7. **Okta Provisioner:** creates and activates the Okta account, sending email only to allowlisted addresses, and adds the person to the access group. They then sign in to Snowflake through Okta SSO.

**Verified:**
- a form-created team
- a human PR sync
- an engineer SSO login (created a schema and a table)
- an analyst flow for a new Okta user

## Naming and rules
- Areas and their codes: Food=FOOD, Specialized=SPEC, Ag&Trade=AGT, Corporate Functions=CORP. Each area has its own repo: `minerva-food`, `minerva-spec`, `minerva-agt`, `minerva-corp`. The control repo is `minerva-teams`.
- Team name = `[AREA_CODE]_[SUBGROUP]`, e.g. `CORP_EHS`.
- Emails are `firstname_lastname@cargill.com`, regex `^[a-z]+(-[a-z]+)*_[a-z]+(-[a-z]+)*@cargill\.com$`. Test exception list: `config/test_emails.json` in minerva-teams.
- Roles: Data Leader, Data Owner and Architect are required, one each. Data Engineers, Data Consumers and Data Analysts allow up to 15 each. Renaming these to policy personas is pending (D-6).

## Access model (Snowflake, sandbox)
For each team `<T>`:
- Database `<T>_DB` and warehouse `<T>_WH` (XSMALL, auto-suspend 60s).
- Role hierarchy: `<T>_READER` < `<T>_ENGINEER` < `<T>_OWNER` < SYSADMIN.

| Role | Privileges |
|---|---|
| READER | Usage on the DB and warehouse; SELECT on all and future tables and views |
| ENGINEER | Everything READER has, plus CREATE SCHEMA and CREATE TABLE/VIEW (all and future schemas) |
| OWNER | Owns the DB and warehouse |

Users are created with email as the login, TYPE=PERSON and no password, under the auth policy `MINERVA_AGENTIC.SECURITY.MINERVA_SSO_ONLY` (SAML only).

## Systems

**Snowflake**
- Account `TPRFGUJ-JNC76647`.
- Service user `N8N_SVC` (key-pair auth; key re-encrypted with aes-256-cbc because n8n rejects des3), role `N8N_AGENT_ROLE`, warehouse `N8N_WH`.
- SAML integration `MINERVA_SSO`.

**Okta**
- Integrator org `integrator-9977563`.
- SAML app "Minerva Snowflake" (`0oa1akse94fWzO9GB698`). NameID = EmailAddress.
- Group "Minerva Snowflake Users" (`00g1aktmi36kbtXno698`). Group membership = access.

**GitHub**
- Org `Minerva-Agentic`, private repos.

## Decisions (Phase 1)
- Orchestration over a swarm: the LLM proposes and the rules decide.
- The agent has full autonomy for team creation. Agent PRs auto-merge after validation; human PRs need a person to merge.
- Team files are JSON, because n8n Cloud can't parse YAML.
- Access goes only to users the automation creates. Login is only through Okta SAML.
- Email only allowlisted addresses. Everyone else is activated in Okta without an email.
