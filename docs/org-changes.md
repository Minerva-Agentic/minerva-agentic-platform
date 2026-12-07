# Minerva Agentic-First Organizational Change Register

**Purpose:** a running log of every place where the Minerva agentic design deliberately departs from the human-first Minerva operating model, so the organization fits Agentic AI. Each entry records what the human-first model did, what the agentic-first model does, why it is still controlled, and its status.

**How to use:** add a new `OC-nn` entry whenever a design decision changes who does the work, who decides, or which system of record is used. Never delete entries; mark them *Superseded* instead.

**Status values:** Implemented · Designed (not yet built) · Proposed (awaiting decision) · Superseded

**Related docs:** `policy-rules.md` (v1 rules), `policy-optimizations.md` (v2 tiers), `environments.md`, `system-overview.md`, `decisions-and-handoff.md`.

---

## Summary

| ID | Change | Replaces | Status | Date |
|---|---|---|---|---|
| OC-01 | Agents are the programmatic (Proc) identities | Humans as primary actors | Implemented | 2026-12-04 |
| OC-02 | Orchestrated agent team, not a swarm; humans set intent | Manual multi-team coordination | Implemented | 2026-12-02 |
| OC-03 | Autonomous subgroup matching | Manual team assignment | Implemented | 2026-12-03 |
| OC-04 | Git as system of record, agent PRs auto-merge after validation | Manual record keeping, reviewer-merged changes | Implemented | 2026-12-04 |
| OC-05 | Identity on demand via Okta + SSO-only Snowflake | Pre-provisioned platform accounts | Implemented | 2026-12-05 |
| OC-06 | Access grants executed directly in Snowflake by the agent, logged in `ACCESS_GRANT_LOG` | SailPoint request → reviewer → role assignment | Implemented (promotion grants) | 2026-12-07 |
| OC-07 | Policy-as-code approvals and autonomy tiers (T0–T3) | Per-request human approval | Designed | 2026-12-07 |
| OC-08 | Sandbox is registration-only | Sandbox as a build area | Implemented | 2026-12-07 |
| OC-09 | Per-item promotion at the moment of human approval | Batched releases / scheduled CAB | Implemented | 2026-12-07 |
| OC-10 | Two named approvers for DEV → UAT (ingestion + design) | Single release sign-off | Implemented | 2026-12-07 |
| OC-11 | UAT simulations auto-nominate for PROD; human sets only date/time | Human-run UAT and promotion request | Implemented (simulation stubbed) | 2026-12-07 |
| OC-12 | Agent-generated change management in Snowflake + Git (`CHANGE_REQUEST`) | ServiceNow change records written by hand | Implemented | 2026-12-07 |
| OC-13 | Ingestion pipeline testing in DEV before GIS/Privacy assessments finish | Block all development until assessments complete | Decided (gate check not built) | 2026-12-07 |
| OC-14 | Notifications are automatic for every agent action | People chasing status | Implemented | 2026-12-07 |
| OC-15 | Trial mode: all platform communications routed to the demo owner | n/a (go-live safety control) | Implemented | 2026-12-07 |
| OC-16 | Role renames: Data Owner → Data Product Manager; Architect → Technical Analyst | Legacy role names | Designed | 2026-12-07 |
| OC-17 | External enterprise systems (Atlan, Clarizen) treated as stubs | Manual entry into each system | Decided | 2026-12-07 |

---

## Entries

### OC-01 Agents are the Proc identities
- **Human-first:** people create schemas, tables and grants; the Proc role is a background utility.
- **Agentic-first:** every write runs under a `TYPE = SERVICE` identity (`N8N_SVC` → `N8N_AGENT_ROLE` → `<TEAM>_<ENV>_PROC`), which owns all objects. Humans never get write access through the agent.
- **Control:** policy §1.6 already restricts the Proc role to programmatic use; key-pair auth; every action logged.

### OC-02 Orchestrated agent team
- **Human-first:** a platform analyst coordinates team setup, registration and provisioning across tools.
- **Agentic-first:** one Orchestrator agent plans and calls specialist tools (lookup, save_team, register_data_product); writes show a plan and need approval in chat.
- **Control:** deterministic tools, approval on write tools, audit trail.

### OC-03 Autonomous subgroup matching
- **Human-first:** an admin decides which subgroup a new team belongs to.
- **Agentic-first:** the matching agent decides with full autonomy and records its reasoning.
- **Control:** the decision is recorded in Snowflake and in the Git PR, and can be reversed by a human PR.

### OC-04 Git as the system of record
- **Human-first:** changes are recorded in tickets and spreadsheets and reviewed before merging.
- **Agentic-first:** every agent change opens a PR in the area repo and auto-merges after validation. Human PRs are ingested by webhook and applied.
- **Control:** validation before merge, HMAC-verified webhook, full lineage in Snowflake.

### OC-05 Identity on demand
- **Human-first:** members need an existing platform account before they can be added.
- **Agentic-first:** registering a member creates an Okta account, adds it to the Snowflake group and enables SSO login immediately. Snowflake access is SSO-only.
- **Control:** authentication policy `MINERVA_SSO_ONLY`; email allowlist during trial.

### OC-06 Access grants without SailPoint
- **Human-first:** access request → SailPoint IdentityIIQ ticket → reviewer → role assignment, which takes days.
- **Agentic-first:** we assume SailPoint does not support agentic approvals. The agent applies role-based grants directly in Snowflake based on the persona matrix (read for analysts and consumers; create for engineers in DEV; admin for the data owner).
- **Control:** role-based grants only, never direct object grants to people. `ACCESS_GRANT_LOG` records member, role, justification, approver, linked change number, status and a 12-month expiry; it stands in for the SailPoint request ID (AC-02). Resolves open question Q-11 as an assumption.
- **Gap:** grants made at team creation (Save Team → Access Provisioner) are not yet logged; only promotion grants are. Expiry is recorded but not enforced.

### OC-07 Policy-as-code approvals and autonomy tiers
- **Human-first:** the accountable persona approves every request.
- **Agentic-first:** T0 autonomous, T1 standing-approved rule, T2 one-click human decision, T3 prohibited. See `policy-optimizations.md` §2.
- **Status note:** designed. The Orchestrator currently still follows plan → approve → act, as instructed on 2026-12-04.

### OC-08 Sandbox is registration-only
- **Human-first:** sandbox is a free build area.
- **Agentic-first:** everything lands in SANDBOX as a registration. No ingestion or design work happens there.
- **Control:** the Product Provisioner registers in sandbox only and creates no schema.

### OC-09 Per-item promotion at approval
- **Human-first:** items wait for a release window or a CAB meeting.
- **Agentic-first:** SBX → DEV and DEV → UAT happen automatically for each item the moment its human approval is recorded (for example, 5 products today, 10 tomorrow).
- **Control:** `PROMOTION_EVENT` records the timestamp, trigger type and approver email for every promotion.

### OC-10 Two named approvers for DEV → UAT
- **Agentic-first:** an ingestion approver and a design approver must both sign. The item promotes when the second signature arrives.
- **Control:** `PROMOTION_GATE` and `APPROVER_ASSIGNMENT`.

### OC-11 Simulations nominate for PROD
- **Human-first:** people run UAT and raise promotion requests.
- **Agentic-first:** the Environment Runner runs simulations and auto-nominates passing products. A human sets only the PROD date and time, and the agent executes on schedule.
- **Status note:** the simulation is a stub today.

### OC-12 Agent-generated change management (ServiceNow stand-in)
- **Human-first:** a person writes a ServiceNow change record, gathers evidence and attends CAB.
- **Agentic-first:** the Environment Promoter creates a `CHANGE_REQUEST` (CHG number) on every promotion:
  - **Change types:** Standard for SBX → DEV; Normal for DEV → UAT and UAT → PROD; Emergency when triggered that way.
  - **Risk:** LOW (DEV), MEDIUM (UAT), HIGH (PROD).
  - **Approvals:** the gate decisions are the change approvals; approver and source are recorded.
  - **Evidence:** Snowflake objects created, gate IDs, n8n execution, errors; Git PRs are joined in `V_CHANGE_LIST`.
  - **Closure:** closed immediately as Successful or Failed with a validation summary.
  - **ServiceNow later:** pushing records to ServiceNow would be an optional one-way sync.
- **Gaps:** records are created only at promotion (no Assess/Authorize/Scheduled states yet); `ACTUAL_START` is approximate.
- Resolves open question Q-12 as an assumption.

### OC-13 Ingestion testing in DEV before assessments complete
- **Human-first (Minerva policy as written, §1.5):** GIS security and privacy assessments must be complete "prior to development start". Read strictly, no DEV work happens until they return.
- **Agentic-first:** engineers may build and test ingestion pipelines in DEV while the assessments run. The assessment IDs become a required input to the **ingestion approver's DEV → UAT sign-off**, so nothing reaches UAT or PROD without them. Agents draft and submit the assessment packs in parallel.
- **Why:** removes weeks of idle waiting. The risk-bearing step, moving toward production use, stays gated.
- **Control:**
  - prohibited-data screening still runs on every ingestion in DEV
  - DEV access is limited to the team
  - the agent blocks DEV → UAT promotion until the assessment IDs are recorded
- **Resolves:** open question Q-10 and decision D-5 (changed from the "Block" default to "Allow in DEV").
- **Status:** decided. Enforcement of the assessment-ID check at the DEV → UAT gate is still to be built.

### OC-14 Automatic notifications
- **Agentic-first:** every promotion, decision, nomination, registration and team change emails the approver and the informed parties through the Notifier (Gmail), and is logged in `NOTIFICATION_LOG`.

### OC-15 Trial mode
- **Agentic-first control:** until the platform owner declares it ready for real testing (`TRIAL_MODE='false'`), every communication goes only to the demo owner. Each email is tagged `[TRIAL]` and lists its intended recipients. The system fails closed: any other value means trial mode. `V_TRIAL_SHOWCASE` gives a timeline for stakeholder demos.

### OC-16 Role renames
- Data Owner → Data Product Manager; Architect → Technical Analyst, matching the policy's personas. Designed (decision D-6); CORP_EHS migration is pending.

### OC-17 Enterprise systems as stubs
- Atlan and Clarizen are represented by stored IDs and agent-drafted packs in Snowflake (decision D-4). SailPoint and ServiceNow were originally stubs too; OC-06 and OC-12 replaced them with working in-platform equivalents.
