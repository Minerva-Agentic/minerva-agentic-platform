# Data Product Registration — Agentic-First Intake Design

**Date:** 2026-12-07 · **Status:** Proposed (awaiting Jamaal's decisions in §7)
**Source reviewed:** Minerva Central "Step-by-Step Intake Guide — Submitting an Intake Request" (SharePoint screenshot). The screenshot shows Step 1 (Requestor & Key Roles) in full and the top of Step 2 (Data Product Scope). Steps 3 (Source System & Data) and 4 (Governance & Authorization) are named but their fields are not visible, so §1 marks those fields as inferred from the Minerva Platform Policy rather than observed.

---

## 1. What Minerva asks today (four-step form)

| Step | Field | Observed / inferred |
|---|---|---|
| 1 Requestor & Key Roles | Requestor | Observed |
| | Data Leader / Sponsor (Ent/Function D&A leader) | Observed |
| | Enterprise / Function | Observed |
| | Enterprise / Function Subgroup | Observed |
| | Business Leader / Sponsor | Observed |
| | Data Product Manager | Observed |
| | Clarizen ID (platform cost tracking) | Observed |
| | Governance & Access Lead (may be the DPM) | Observed |
| | Person responsible for overall user access design | Observed |
| | Dedicated Analytics Operations team members | Observed |
| | Comment boxes for each of the three roles above | Observed |
| 2 Data Product Scope | Data Product Name ("think of a product in a store") | Observed |
| | Description (255 chars) | Observed |
| | Data Domains Included + Scope Notes | Observed |
| 3 Source System & Data | Source systems, data to be ingested, volumes, refresh | Inferred (§1.5, §1.7, §1.14) |
| 4 Governance & Authorization | Classification, PI, prohibited data, retention, access | Inferred (§1.3, §1.4, §1.10, §1.15) |

**What this form is:** a human types ~20 facts, most of which already exist somewhere (team record, Okta, source registry, cost center), then waits for Intake & Discovery, GIS and Clarizen before any work starts.

---

## 2. Design principle: ask only for intent and accountability

Every data point is sorted into one of four buckets. The agent only *asks* the last two.

| Bucket | Meaning | Who supplies it |
|---|---|---|
| **LOOKUP** | Already in Snowflake, Git, Okta or config | Agent, silently |
| **INFER → CONFIRM** | Agent proposes from the description, source metadata and policy; human confirms or corrects in one click | Agent proposes, human confirms |
| **ASK** | Human intent or business accountability that no record holds | Human |
| **DERIVE** | Produced by the platform later (change number, stage, grants, simulation results); never asked | Platform |

Result: the current ~20 typed fields become **8 questions** in a chat, of which 3 are confirmations.

---

## 3. Field-by-field conversion

| Minerva field | Bucket | How the agent handles it |
|---|---|---|
| Requestor | LOOKUP | The chat identity (Okta SSO once the form has SSO; today the Orchestrator asks for the email once per session). |
| Data Leader / Sponsor | LOOKUP | `TEAM_MEMBER` role DATA_LEADER for the team. |
| Enterprise / Function, Subgroup | LOOKUP | `TEAM.AREA_CODE` and `TEAM_NAME`. The Subgroup Matching agent already resolved this when the team was created. |
| Data Product Manager | LOOKUP | `TEAM_MEMBER` role DATA_OWNER today (DPM after rename D-6). |
| Business Leader / Sponsor | **ASK** | Not in any record. Asked once; stored on the product. |
| Clarizen ID | DERIVE | Replaced by `COST_CENTER` looked up from the team (stub, OC-17). Agent records `CLARIZEN_ID` only if the human offers one. |
| Governance & Access Lead | INFER → CONFIRM | Defaults to the DPM; agent asks "is anyone other than {DPM} the governance & access lead?" |
| Access design owner | INFER → CONFIRM | Same question, same default. |
| Analytics Operations members | **ASK** | "Who, if anyone, is dedicated to Analytics Operations?" Names are validated against `TEAM_MEMBER`; unknown names trigger `save_team` (APPEND). |
| Product Name | INFER → CONFIRM | Agent proposes a user-friendly name and the canonical `SHORT_NAME` (= Minerva `PRODUCT_NAME`) from the description, plus `OWNING_ENTITY` (defaults to the team) and `DATA_LAYERS`. All object names are derived from these (see `naming-conventions.md`). |
| Description | **ASK** | The one free-text question. Everything else is inferred from it. |
| Data Domains | INFER → CONFIRM | Agent classifies the description and source into domains (from a `REF_DATA_DOMAIN` list). |
| Source systems | **ASK** + match | Agent asks whether the requestor knows the source systems, and records each as **source system + instance** (e.g. SAP / TC2; Salesforce / Incident Management). Each answer is matched to `SOURCE_REGISTRY`; if the source already has a pipeline, it proposes reusing it (I-05). "Not sure yet" is allowed and recorded. |
| Data volumes / refresh | **ASK** (short) | "How often must it refresh, and roughly how big is it?" Feeds the UAT simulation and cost estimate. |
| Classification | INFER → CONFIRM | Agent proposes Public/Internal/Confidential/Restricted from the description, domains and PI screen. Confidential/Restricted always needs the human to confirm (T-05). |
| Personal Information | INFER → CONFIRM | Agent screens the description and source columns; lists likely PI attributes; human confirms. Business contact info is auto-tagged (PV-01). |
| Prohibited data | DERIVE | Agent runs PD-01/PD-02 screen. The human is asked only if there is a hit: "this looks like identified injury data; do you have a GIS + Privacy exception ID?" |
| Retention code | INFER → CONFIRM | Agent proposes from source-system retention; human confirms. |
| Access / authorization | DERIVE + 1 ASK | Roles come from the persona matrix; the only question is "who outside the team needs read access, and why?" (AC-01 business justification). |

---

## 4. The agent's registration conversation (new questions)

The Orchestrator asks these in order, skipping any it can answer from records. Each question states what the agent already knows so the human only corrects.

1. **Describe the product.** "In a sentence or two, what is this data product and what decision does it support?" *(ASK — the only free-text question)*
2. **Confirm the name.** "I'd call it **{proposed name}** (`{SHORT_NAME}`), owned by **{owning entity}**, with a **{layers}** layer. Its database will be `{resolved database}` with `{CMP_ schemas}`. Keep it, or change any of these?" *(INFER → CONFIRM)*. If a serving layer is included: "What is the serving layer for, in a word or two (e.g. reporting)?" *(ASK — `SERVING_PURPOSE`)*
3. **Business sponsor.** "Who is the business leader sponsoring this? {Data Leader} is the D&A sponsor on record." *(ASK)*
4. **Roles beyond the defaults.** "{DPM} will be Data Product Manager, governance & access lead and access-design owner. Anyone different for those two, and anyone dedicated to Analytics Operations?" *(INFER → CONFIRM)*
5. **Source systems and refresh.** "Do you know which source systems this data comes from? For each, tell me the **system** and, if it has one, the **instance** — for example SAP, instance TC2; or Salesforce, instance Incident Management. 'Not sure yet' is fine." *(ASK)*. The agent normalizes each answer (`sap` / `tc2`), matches it to `SOURCE_REGISTRY`, and confirms: "**SAP TC2** is already registered and feeds **{existing product}** — I'll reuse that pipeline." If it is not registered: "Is it a system, or a manual source like SharePoint/Excel? Is it CDP data?" (manual → Data Leader alignment, I-06); the new source is added to the registry as a proposal. Then: "How often must it refresh and roughly how many rows?" *(ASK)*
6. **Governance confirmation.** "I propose **{classification}**, domains **{domains}**, retention **{code}**. I found possible PI in {attributes}. Confirm, or tell me what's different." *(INFER → CONFIRM; Confidential/Restricted and PI always stop here)*
7. **Consumers and access.** "Who will consume this besides the team, and for what business purpose?" *(ASK — AC-01)*
8. **Promotion preferences (new, agentic-platform only).** "{Ingestion approver} and {design approver} will sign DEV → UAT, {scheduler} will set the PROD date. Any changes? Any PROD blackout windows?" *(INFER → CONFIRM)*

Then the plan is shown, the Accountable persona (Data Leader for the value case) replies **yes**, and the product lands in SBX with a `[TRIAL]` email to the registration approver.

---

## 5. New data points the Minerva Agentic Platform collects (not on the current form)

These exist because of the environment, change and trial-mode design and are mostly DERIVE:

| Data point | Where | Why |
|---|---|---|
| `BUSINESS_PURPOSE`, `INTENDED_CONSUMERS` | new on `DATA_PRODUCT` | Value case (RACI), need-to-know (AC-08), PV-02 |
| `BUSINESS_SPONSOR_EMAIL`, `GOVERNANCE_LEAD_EMAIL`, `ACCESS_DESIGN_EMAIL`, `ANALYTICS_OPS_EMAILS` | new on `DATA_PRODUCT` | Mirrors Minerva Step 1 without a form |
| `DATA_DOMAINS` (array), `SOURCE_IDS` (array), `REFRESH_FREQUENCY`, `EST_ROW_COUNT` | new on `DATA_PRODUCT`; new `SOURCE_REGISTRY`, `REF_DATA_DOMAIN` | Duplicate-ingestion check (I-05); simulation inputs |
| `SRC_SYS_NAME`, `SRC_SYS_INSTANCE`, `IS_CDP` | new on `SOURCE_REGISTRY` (unique on name + instance) | Q5; Minerva naming of raw source schemas (DEC-24) |
| `OWNING_ENTITY`, `OWNING_ENTITY_LEVEL`, `DATA_LAYERS` (array), `SERVING_PURPOSE`, `SOURCES_UNKNOWN` | new on `DATA_PRODUCT` | Q2 and Q5; Minerva naming (DEC-24) |
| `RESOLVED_NAMES` (variant) | new on `DATA_PRODUCT` | DERIVE — every object name per environment; the Promoter reads it instead of building names |
| `CONTAINS_PI`, `PI_ATTRIBUTES` (array), `PROHIBITED_SCREEN` (variant), `EXCEPTION_RECORD_ID` | new on `DATA_PRODUCT` | PD-01..03, C-03 |
| `RETENTION_CODE`, `EXTERNAL_SOURCE`, `COST_CENTER`, `CLARIZEN_ID` (optional) | new on `DATA_PRODUCT` | I-08, I-09, cost tracking |
| `GIS_ASSESSMENT_ID`, `PRIVACY_ASSESSMENT_ID` | new on `DATA_PRODUCT`, nullable | Required at the DEV → UAT ingestion gate (OC-13), not at registration |
| `PROD_BLACKOUT` (variant), `SIM_REFRESH_SLA_MIN`, `SIM_MAX_MONTHLY_CREDITS` | new on `DATA_PRODUCT` | UAT simulation acceptance and PROD scheduling |
| Approver overrides per gate | `APPROVER_ASSIGNMENT` (exists) | Question 8 |
| `INTAKE_ID` (`INT` + sequence), `INTAKE_PACK` (variant) | new `PRODUCT_INTAKE` table | The agent-drafted equivalent of the Minerva intake record, exportable later to the real form or Clarizen |
| Stage, change number, grants, notifications | existing tables | DERIVE; never asked |

---

## 6. Build plan

| # | Step | Touches |
|---|---|---|
| 1 | Migration: `PRODUCT_INTAKE`, `SOURCE_REGISTRY`, `REF_DATA_DOMAIN`, new `DATA_PRODUCT` columns, view `V_PRODUCT_INTAKE` (renders like the Minerva form for stakeholders) | `snowflake/migrations/030_product_intake.sql` |
| 2 | Lookup tool: return team roles, existing products, source registry hits and domain list in one call | `vr24fZZS2mVQKW9H` |
| 3 | New deterministic tool `screen_product(description, sources)`: proposes name, domains, classification, PI attributes, retention code; runs the prohibited-data screen; returns an intake pack | new workflow |
| 4 | `register_data_product` tool: accept the full intake pack; write `PRODUCT_INTAKE` + new columns; keep the SBX-only registration and `[TRIAL]` notification | `fOP01ezdzo52p1vv` |
| 5 | Orchestrator instructions: the 8-question script in §4, the plan template listing every inferred value and its source, and the Data Leader as approver | `RVqlQfj4LvQ8SDLP` |
| 6 | Approvals form: show `GIS_ASSESSMENT_ID` / `PRIVACY_ASSESSMENT_ID` on the ingestion sign-off and block DEV → UAT until present (OC-13 enforcement) | `pW4xw6Qcz7lzCjOf` |
| 7 | Git: product JSON schema gains the new fields; validator rejects a missing classification, retention code or purpose | `minerva-teams` schema + area-repo validator |
| 8 | Docs: OC-18 in the org-change register; DEC-22 in the decision log | repo + project |

Estimated effort: steps 1–5 are one working session in Claude Code; 6–7 a second.

---

## 7. Decisions for Jamaal

All resolved 2026-12-07 (defaults accepted).

| # | Decision | Resolution |
|---|---|---|
| D-7 | Replace the four-step intake form entirely with the agent conversation, or keep the form as an alternative path? | **Replace; keep `V_PRODUCT_INTAKE`** so stakeholders still see a "form view". |
| D-8 | GIS/Privacy assessment IDs requested at registration or only at the DEV → UAT gate? | **Optional at registration, required at the gate (OC-13).** |
| D-9 | May the agent auto-confirm **Internal** with no PI? | **Yes, auto-confirm Internal/no-PI (T-05).** |
| D-10 | Seed `SOURCE_REGISTRY` by hand or import the Minerva source list? | **Seed by hand (5–10 sources).** |

---

## 8. Org change to register

**OC-18 Intake by conversation, not form.** The Minerva four-step intake (≈20 typed fields, then waiting for Intake & Discovery) becomes an 8-question agent conversation where the agent looks up what exists, proposes what it can infer, and asks only for business intent and accountability. The intake record is still produced (`PRODUCT_INTAKE`) and still gates promotion; the human effort moves from data entry to confirmation. Replaces: Minerva Central intake form + Intake & Discovery queue. Control: every inferred value is shown with its source in the plan; Confidential/Restricted, PI and prohibited-data hits always require explicit human confirmation.
