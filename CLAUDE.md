# Instructions for Claude Code

This repo holds the design and code for the Minerva agentic platform. Runtime is n8n Cloud; data, records and grants are in Snowflake; identity is Okta; the paper trail is GitHub.

## Read first
1. `docs/decisions-and-handoff.md`: decisions (DEC-xx), build inventory with IDs, known gaps, and the handoff plan. Start here.
2. `docs/environments.md`, `docs/policy-rules.md` (v1), `docs/policy-optimizations.md` (v2 tiers).
3. `docs/org-changes.md`: the register of organizational changes (OC-xx).
4. `docs/naming-conventions.md`: Minerva naming translated to Snowflake (DEC-24). Every object name comes from `DATA_PRODUCT.RESOLVED_NAMES`; never hand-build names.

## Standing rules
- **Log every departure from the human-first Minerva operating model** as a new `OC-nn` entry in `docs/org-changes.md`. Never delete entries; mark them Superseded.
- **Record each major design decision** as a `DEC-nn` row in `docs/decisions-and-handoff.md`.
- **Trial mode stays on** (`MINERVA_CONFIG.TRIAL_MODE='true'`) until Jamaal explicitly says the platform is ready for real testing. Trial mode fails closed: any value other than `'false'` means trial mode. All emails go through the Notifier workflow (`7OmumMNCTE8yiiB4`); never send email any other way.
- **Hard guardrails:**
  - No human write access in PROD.
  - Never add humans to `_PROC` roles.
  - Promote only through the Environment Promoter.
  - Every promotion writes `PROMOTION_EVENT`, `CHANGE_REQUEST` and `ACCESS_GRANT_LOG`.
- **Snowflake is the only platform deviation** (it stands in for AWS SageMaker Unified Studio). Policy rules come from the Minerva Platform Policy.
- **Autonomy tiers (D-1 adopted 2026-12-07).** The Orchestrator moves from "always plan → approve → act" to a tier router: T0 (read-only, DEV containers, metadata, Proc grants) and T1 (standing-approved rules) act then report with a revoke option; T2 (PROD, elevated write, Confidential/Restricted, PI, exceptions) is one-click human approval; T3 is refused. The hard guardrails below are unchanged and never relaxed by any tier. Until the tier router is built, keep the current plan → approve → act behavior.

## Secrets
Never commit secrets. This applies to the Snowflake private key, Okta API token, GitHub token and webhook secret, the Anthropic key, Gmail OAuth, and any n8n API key. Credential **IDs** in n8n exports are fine. Use `.env` locally and keep `.env.example` current.

## n8n workflow SDK notes
- Write SQL as plain strings with `{{ }}`, one statement per item, fed to a Snowflake `executeQuery` node.
- Sub-workflow calls use the Resource Mapper schema (`workflowInputs.schema`).
- n8n Agents need their own model credential (`hzfnlIbItmbuTRtv`); gateway credits don't work for them.
- Republish a workflow after editing; a parent can't be published while a sub-workflow it calls is unpublished.
