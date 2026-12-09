# Minerva on AWS: architecture (branch `platform/aws`)

**Status:** designed 2026-12-09. Phase 1 (docs, branch) is done. Phase 2 Terraform is written and has not been applied.
**Decisions:** DEC-32 (warehouse choice), DEC-33 (stages built on first promotion), DEC-34 (Minerva multi-account model). **Org change:** OC-27.
**Naming:** `naming-aws.md`, from the Minerva "New Naming Convention (Multi Account)" PDF.

## 1. Rules

- **This branch never merges into `main`.** `main` is merged into it regularly, one way.
- **Snowflake is the system of record for every platform.** Registry, approvals, promotions, change log, grant log and audit events are all written to `MINERVA_AGENTIC.TEAM_SETUP`, whichever warehouse a team picks. AWS (and later Databricks) only decides where the team's data lives and runs.
- **n8n stays the runtime.** Okta, GitHub and the Notifier are unchanged, and every email goes through the Notifier.
- **Hard guardrails are unchanged.** On AWS they are enforced with service control policies (SCPs), as in Minerva.

## 2. Warehouse choice (DEC-32)

- The intake site asks for a **primary warehouse**: Snowflake, AWS, or Databricks (shown as "coming soon").
- The choice is **per team**, stored as `TEAM.TARGET_PLATFORM` (default `SNOWFLAKE`), and fixed after setup.
- **The one change on `main`** (option A, 2026-12-09) is additive:
  - the `TARGET_PLATFORM` column;
  - main's workflows act only on `SNOWFLAKE` teams.

## 3. Accounts (DEC-34): the Minerva multi-account model

```
Management 573509103721 (Organizations, IAM Identity Center, org CloudTrail, budget, Terraform state)
└── OU Minerva                                   SCP minerva-baseline
    ├── Platform           minerva-shared-services-001  (shr)   deployer, event bus, provisioner
    ├── Sandbox            snd-lh1, snd-cmp1                     SCP no-human-data-writes
    ├── NonProd-Lakehouse  dev-lh1                               SCP no-human-data-writes
    ├── NonProd-Compute    dev-cmp1                              SCP nonprod-compute-qa-readonly
    ├── Prod-Lakehouse     prd-lh1                               SCP no-human-data-writes
    └── Prod-Compute       prd-cmp1                              SCP no-human-data-writes
```

**Why separate lakehouse and compute accounts** (Minerva's reasons, kept):
- **Lakehouse accounts** hold source data (`lh_` Glue databases and source buckets), written only by ingestion Proc roles.
- **Compute accounts** hold data products (curated, serving and internal) and the engines people use: Athena, SageMaker Unified Studio.
- **Compute reads lakehouse data through Lake Formation cross-account sharing and resource links** (the standard's "Data Federation" and "Resource Link"). Data is never copied into a compute account by hand.
- Each account is a hard blast-radius, quota and cost boundary.

**Data flow for one product** (`corp_ehs.incidents`, DEV):

```
dev-lh1 (lakehouse)                                     dev-cmp1 (compute)
 s3://dev-lh1-corp-ehs-src-<acct>/raw/current/dev/sap_tc2/
 glue: lh_sap_tc2_dev  ── LF cross-account grant ──▶  resource link lh_sap_tc2_dev
       lh_sap_tc2_dev_raw_serving                      glue: corp_ehs_incidents_dev_curated / _serving_* / _internal
 role: corp_ehs_dev_procingestionengineer              s3://dev-cmp1-corp-ehs-dp-<acct>/curated/dev/corp_ehs/incidents/
                                                       role: corp_ehs_dev_procdataengineer · Athena corp_ehs_dev_wg
```

## 4. Stages (DEC-33)

| Stage | DATA_ENV | Accounts | Built by | When |
|---|---|---|---|---|
| SBX | `snd` | snd-lh1, snd-cmp1 | `envs/snd` | setup |
| DEV | `dev` | dev-lh1, dev-cmp1 | `envs/dev` | setup |
| UAT | `qa` | dev-lh1, dev-cmp1 (hosted on the dev platform) | `envs/qa` | **first product promoted to UAT** |
| PROD | `prd` | prd-lh1, prd-cmp1 | `envs/prd` | **first product promoted to PROD** |

The prd accounts are created empty at setup, which costs nothing. Their contents, from the account baseline up, are built only on the first PROD promotion.

**First-promotion flow** (AWS path of the Environment Promoter):

1. The Promoter reads `PLATFORM_ENVIRONMENT` (platform, stage) in Snowflake.
2. **`READY`:** the product is promoted.
3. **`NOT_DEPLOYED`:**
   - The product is held as `WAITING_FOR_ENVIRONMENT`.
   - An `ENV_DEPLOY` change record and an audit event are written.
   - The provisioner starts CodeBuild `minerva-env-deploy`, in shared services, with `MINERVA_ENV`, `TF_VAR_change_id` and the pinned commit.
   - The status becomes `DEPLOYING`.
4. **`DEPLOYING`:** the product joins the waiting list. Only one build runs per stage.
5. **Build succeeded** (EventBridge sends the result to n8n):
   - the status becomes `READY`;
   - the plan and outputs are stored as evidence;
   - the Notifier emails;
   - the waiting products are promoted, each with its usual records.
6. **Build failed:** the status becomes `FAILED`, the waiting promotions fail and are logged, and the Notifier emails. Nothing retries on its own.

**Controls that keep QA and PRD going through the Promoter:**
- The stack guard refuses any caller except `minerva-env-deployer`.
- PRD accounts' `minerva-terraform-exec` role trusts only that deployer.
- The buildspec refuses commits that aren't on `platform/aws`.
- A Snowflake `change_id` is required.

## 5. What is built where

| Layer | Built by | Where |
|---|---|---|
| Organization, OUs, SCPs, accounts, org trail, budget, `minerva-terraform-exec` | `org/` (by hand, management account) | management |
| Deployer, event bus, alerts topic, GitHub connection; provisioner Lambda (phase 5) | `platform/` (by hand) | shr |
| Account baseline: KMS, Lake Formation settings (LF-only, cross-account v4), Proc and human boundaries, `minerva-provisioner-exec`, LF location role, event forwarding, ops bucket | `envs/snd`, `envs/dev`, `envs/prd` | each lh and cmp account |
| Stage receipt (`/minerva/aws/env/<data_env>/config`) | `envs/<stage>` | lh and cmp accounts of the hosting PLAT_ENV |
| Owning-entity buckets, Glue databases, Proc roles, workgroups, Lake Formation tags, grants, resource links, SageMaker Unified Studio projects | provisioner Lambda through `minerva-provisioner-exec` | at approval and promotion |

## 6. Guardrails

| Guardrail | Enforcement |
|---|---|
| No human write access in PROD | SCP `no-human-data-writes` on Prod-Lakehouse and Prod-Compute: only Proc roles (`*_proc*`), platform roles (`minerva-*`) and AWS service roles may write S3 objects, change Glue catalogs or grant Lake Formation permissions. |
| Lakehouse is Proc-only (every stage); SBX holds empty containers only | The same SCP on Sandbox and NonProd-Lakehouse. |
| People never write UAT data | SCP `nonprod-compute-qa-readonly` on dev-cmp1: no human writes to `*/qa/*` prefixes, `*_qa_*` databases, or grants. |
| Never add humans to Proc roles | SCP `minerva-baseline`: only `minerva-*` roles may assume `*_proc*` roles. Proc roles also carry `MinervaProcBoundary`, which denies IAM, SSO and `sts:AssumeRole`, and the provisioner can create a Proc role only with that boundary attached. |
| Promote only through the Environment Promoter | Only the provisioner creates QA and PRD objects, and only the deployer can build QA and PRD (§4). |
| Platform roles can't be tampered with | SCP `minerva-baseline` protects `minerva-*` and `*_proc*` roles. |
| Audit trail stays on | Org CloudTrail, which member accounts can't stop. Write API calls in every account go to the `minerva-platform` bus, then n8n, then Snowflake `AUDIT_EVENT`, and the DEC-31 sync turns them into change records. |
| Region | Everything runs in us-east-2 (SCP). |

SCPs don't apply to the management account, so it holds no Minerva data.

## 7. Identity

- **IAM Identity Center** is set up as an organization instance in the management account. Okta connects to it for sign-in (SAML) and automatic user and group sync (SCIM).
- Okta groups (`[TEAM]_[ENV]_[PERSONA]`) become Identity Center groups. They map to:
  - SageMaker Unified Studio project membership in the compute accounts (domain in shr, compute accounts associated);
  - Lake Formation grants.
- Personas follow the standard: `dataengineer`, `techanalyst` and others.

## 8. Platform contract (Databricks later)

These provisioner actions are the contract every warehouse implements:
- `create_team_env`
- `create_product_env`
- `grant`
- `revoke`
- `promote_product`
- `retire_team`
- `retire_product`
- `deploy_environment`
- `describe` (used by the drift check)

Each is idempotent and returns exactly what changed, and n8n logs the result to Snowflake.

## 9. Phases

| # | Phase | Status |
|---|---|---|
| 1 | Branch, docs, DEC-32/33/34, OC-27 | Done |
| 2 | `bootstrap/` → `org/` → `platform/` → `envs/snd` → `envs/dev` | bootstrap and org applied 2026-12-09; platform partly applied (waiting for AWS to activate the new accounts); envs not yet |
| 3 | Identity Center + Okta; SageMaker Unified Studio domain (shr) with compute accounts associated | Not started (console steps for Jamaal) |
| 4 | Registry: `TARGET_PLATFORM`, `REF_TARGET_PLATFORM`, `PLATFORM_ENVIRONMENT` (main, migration 036) and the Snowflake-only guard; AWS renderer `n8n/lib/naming_aws.js` | Done 2026-12-09 |
| 5 | Provisioner Lambda + n8n workflows; event bus and SNS → n8n → Snowflake | Workflows built 2026-12-09 (DEC-38): AWS Provisioner `I9cr3HVeG1UFHFdB` (published; records + queue) and AWS Operation Runner `HpWQVrYT96Sawiyd` (draft until the n8n AWS (IAM) credential exists). Lambda `minerva-provisioner` (`modules/platform/provisioner/handler.py`) and its Terraform are written, not applied. Event bus to n8n is still to do. |
| 6 | Promotion (including first-promotion builds), retirement | Not started |
| 7 | Intake site selector on its own CloudFront distribution | Not started |
| 8 | Nightly drift check logged to Snowflake | Not started |

## 10. Apply order and manual steps

1. `bootstrap/`: the state bucket, applied with local state.
2. `org/`: two-step apply (see the file header). Needs `terraform.tfvars` with `account_email_pattern`, which isn't committed.
3. `bootstrap/` again, with `shared_services_id`, so the deployer can use the state.
4. `platform/`. Then finish the GitHub connection handshake in the shr console.
5. `envs/snd`, then `envs/dev`, each with the Snowflake change ID that authorizes it.
6. `envs/qa` and `envs/prd` are never applied by hand.

**Other notes:**
- **Account limits:** a new organization allows 10 accounts. This plan uses 7.
- **Closing an account** takes 90 days, and these accounts are guarded with `prevent_destroy`.
- **Existing resources in the management account are untouched:** the 2025 SageMaker domains, the stock, dbt and training Glue databases, Lake Formation settings, and the resume-assistant budget. They aren't in the Minerva OU, so no Minerva SCP applies to them, because SCPs never apply to the management account.
