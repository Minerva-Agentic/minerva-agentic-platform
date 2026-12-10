# Minerva on Databricks: architecture (branch `platform/databricks`)

Databricks on AWS with Unity Catalog, built to the Minerva multi-account model in the *New Naming Convention (Multi Account)*. It does what main does on Snowflake: teams, data products, the SBX → DEV → UAT → PROD stages, persona access and promotion. Decisions: DEC-32, DEC-33, DEC-35, DEC-36. Departure from the operating model: OC-28.

## 1. Rules

- **Branch.** All Databricks work lives on `platform/databricks`. It never merges into main; main is merged into it, one way only. It is independent of `platform/aws` and shares only the AWS Organization and the Terraform state bucket with it.
- **Snowflake records everything (DEC-32).** Every Databricks action a Minerva workflow takes writes the same Snowflake rows as on Snowflake: `CHANGE_REQUEST`, `AUDIT_EVENT`, `ACCESS_GRANT_LOG`, and `PROMOTION_EVENT` for promotions. Databricks' own account audit log is also delivered to S3 in the shared-services account and loaded into Snowflake (section 8). Databricks only hosts the team's data and compute.
- **One intake site.** People request teams and products only through the global intake site (main's `web/`, DEC-30). The site's warehouse selector sends a Databricks team to this platform's workflows (section 9). There is no Databricks-only site.
- **Same guardrails.** No human writes in PROD. People never get a Proc identity. Promotion only through the Environment Promoter. Every promotion writes `PROMOTION_EVENT`, `CHANGE_REQUEST` and `ACCESS_GRANT_LOG`.
- **Same name limit.** A data product's name (its compute catalog) is at most 63 characters (DEC-35).

## 2. The multi-account model, translated

The PDF splits each platform environment into a **lakehouse** account (source data, `lh1`) and **compute** accounts (data products, `cmp1`), and keeps PLAT_ENV (where it runs) apart from DATA_ENV (what stage the data is in). On Databricks:

| PDF (AWS) | Databricks |
|---|---|
| Lakehouse account `<plat>-lh1` | Lakehouse workspace `minerva-<plat>-lakehouse-001`, paired with that AWS account. Its data stays in that account's S3. |
| Compute account `<plat>-cmp1` | Compute workspace `minerva-<plat>-compute-001`, paired with that AWS account. |
| Glue database `lh_...` (lakehouse) | Catalog `lh_<data_env>`, one schema per source system: `[cdp_]<sys>_<inst>` (raw) and `<sys>_<inst>_raw_serving`. |
| Glue database `[oe]_[product]_[data_env]_[layer]` (compute) | Catalog `<oe>_<product>_<data_env>` (the product's name, as the Snowflake database), schemas `curated`, `serving_<purpose>`, `internal`. |
| Resource links / federation into compute | `lh_<data_env>` is bound **read-only** into the compute workspace (catalog–workspace binding). Product catalogs are `ISOLATED` and bound only to their stage's compute workspace. |
| S3 buckets `[abbr]-[oe]-[dp/src/scripts/engasset]-[id]` | `[abbr]-[oe]-dbx-[src/dp/engasset]-[id]`, reached through Unity Catalog external locations. `scripts` is not needed: code lives in Git folders. |
| Proc IAM roles `[oe]_[plat_env]_[role]` | Service principals with the same names: `<oe>_<plat>_procingestionengineer` (owns `lh_` schemas), `<oe>_<plat>_procdataengineer` (owns the product catalog). |
| Persona groups | Account groups `<TEAM>_<DATA_ENV>_DATAENGINEER` / `_DATACONSUMER`, synced from Okta by SCIM (same names as Snowflake). |
| Athena workgroup / Snowflake warehouse | Serverless SQL warehouse `<team>_<data_env>_wh` in the compute workspace. |
| AWS accounts dev-cmp2..4, prd-cmp2..4 | Not used yet; a new compute workspace per extra account when it is needed. |

Not applicable on Databricks, so not built: Glue crawlers and crawler roles, Glue connections and usage profiles, Athena workgroup prefixes, SageMaker Unified Studio objects, the Snowflake catalog federation roles.

## 3. Stages (DEC-33)

| Stage | DATA_ENV | PLAT_ENV | Workspaces | Built |
|---|---|---|---|---|
| SBX | snd | snd | `minerva-snd-lakehouse-001`, `minerva-snd-compute-001` | at setup |
| DEV | dev | dev | `minerva-dev-lakehouse-001`, `minerva-dev-compute-001` | at setup |
| UAT | qa | dev | the dev workspaces; adds `lh_qa` | on the first promotion into UAT |
| PROD | prd | prd | `minerva-prod-lakehouse-001`, `minerva-prod-compute-001` | on the first promotion into PROD |

UAT and PROD are in Terraform (`infra/databricks/envs/qa`, `envs/prd`) and are applied only by CodeBuild `minerva-dbx-env-deploy` in the shared-services account. A precondition refuses any other caller. The run is started by the Databricks provisioner when the Environment Promoter first promotes a product into that stage, with the Snowflake change ID; the result is written to `PLATFORM_ENVIRONMENT` (`DATABRICKS`, stage) and `CHANGE_REQUEST`.

## 4. What is built where

| Layer | Who builds it | What |
|---|---|---|
| Account (`infra/databricks/account`) | Terraform, once, by hand | Unity Catalog metastore `minerva-us-east-2` (no root storage); audit log delivery to `shr-minerva-dbx-audit-284615794278`. |
| Platform (`infra/databricks/platform`) | Terraform, once | CodeBuild `minerva-dbx-env-deploy`, secret `minerva/databricks/terraform`, log group; reuses the `minerva-env-deployer` role. |
| Stage (`infra/databricks/envs/<env>`) | Terraform (setup or first promotion) | Two serverless workspaces; per account: platform bucket, owning-entity buckets, IAM role `minerva-dbx-uc-<abbr>`, storage credential, external locations; catalog `lh_<data_env>` with its bindings. |
| Team (per stage) | n8n provisioner at run time | SQL warehouse, warehouse permissions, account groups (via Okta), Proc service principals. |
| Product (per stage) | n8n provisioner at run time | Product catalog, layer schemas, `lh_` source schemas, ownership, grants, tags (`buildDbxEnvDdl` in `naming_dbx.js`). |

Owning-entity buckets need IAM and a storage credential, so they are added to `owning_entities` in the stage root by a pull request the provisioner opens. That keeps the GitHub paper trail and avoids giving n8n AWS write access.

## 5. Access

| Stage | Data consumers | Data engineers | Proc data engineer SP | Proc ingestion engineer SP |
|---|---|---|---|---|
| SBX | none (registration only) | none | owns product catalog | owns `lh_snd` source schemas |
| DEV | read layer schemas | read + `CREATE TABLE`, `MODIFY` | owns | owns |
| UAT | read | read | owns | owns |
| PROD | read | read (engineers are consumers in PROD) | owns | owns |

People never own objects and never get `servicePrincipal.user` on a Proc service principal. Workspace admin is held only by the deployer service principal.

## 6. Identity

Okta stays the identity provider: SAML sign-in to the Databricks account and SCIM provisioning of users and the persona groups (the same Okta groups the Snowflake path uses, phase 3). The Okta Provisioner workflow is called directly, as on AWS.

## 7. Cost

Serverless workspaces have no fixed cost (no NAT gateway or VPC). Money is spent only while serverless SQL warehouses run: 2X-Small, auto-stop after 5 minutes, sizes from the team's T-size outside SBX and DEV. S3 costs follow data volume. The AWS budget `minerva-agentic-monthly` ($50) covers the S3 side; Databricks DBUs are billed by Databricks and need their own budget policy in the account console.

## 8. Logging into Snowflake

1. **Workflow actions:** every n8n Databricks workflow writes the Snowflake rows listed in section 1, the same way main's workflows do.
2. **Databricks audit log:** account log delivery writes JSON to `s3://shr-minerva-dbx-audit-284615794278/audit/`. Snowflake reads it through a storage integration and external stage, and a scheduled task loads it into a platform audit table that `SP_SYNC_CHANGE_LOG` (DEC-31) reads, so changes made outside Minerva workflows still show up. The storage integration needs ACCOUNTADMIN once (manual step).
3. **Drift check (phase 8):** a nightly workflow compares grants and owners in Unity Catalog with `ACCESS_GRANT_LOG` and reports differences.

## 8a. Sandbox on Databricks Free Edition (DEC-39, temporary)

Until the full Databricks-on-AWS account arrives, the Databricks sandbox (SBX) is a Free Edition workspace:

| Full design (SBX) | Free Edition stand-in |
|---|---|
| `minerva-snd-lakehouse-001` and `minerva-snd-compute-001` | one workspace for both |
| Catalogs on owning-entity S3 buckets (external locations) | Databricks-managed storage |
| Catalog bound to the compute workspace | no bindings (one workspace) |
| Proc service principals own the objects | the Minerva automation service principal owns them; no person owns anything |
| One serverless SQL warehouse per team | one shared warehouse |
| `lh_snd` built by Terraform | `lh_snd` created on first use |

Flow:
1. The **Databricks SBX Runner (Free Edition)** (`Rgb3PiEvlStAGzdx`) takes SBX operations only.
2. `n8n/lib/dbx_free.js` turns each one into SQL that Free Edition can run.
3. The SQL runs through the Statement Execution API, one statement at a time. Tag failures don't fail an operation; any other failure does.
4. Every step it leaves out is listed in the operation's result in Snowflake.

DEV, UAT and PROD wait for the full account; the Lambda runner takes only those stages.

**To switch to the full account:**
1. Rebuild SBX there.
2. Put `'SBX'` back in `dbx.runner_query.js`.
3. Retire the Free Edition runner.

## 9. Platform contract with the global intake site

Main stays platform-agnostic. `REF_TARGET_PLATFORM` (main, migration 036) lists the warehouses; the intake site shows them, and approval hands the request to the workflow registered for the chosen platform. For Databricks that is a set of n8n workflows built from this branch:

| Contract step | Databricks workflow (phase 5) |
|---|---|
| Name preview | renders `resolveDbxNames` for the site |
| Save team | Okta groups + service principals + SQL warehouses per built stage |
| Register product | `buildDbxEnvDdl(SBX)` through the SQL Statement API, run as the stage's Proc SP |
| Promote | Environment Promoter calls it; first promotion into UAT/PROD starts `minerva-dbx-env-deploy` |
| Retire | drop catalog after the Minerva destroy approval (PDF "Exceptions and Destroy Requests") |

Each step writes Snowflake before it returns.

## 10. Phases

| # | Phase | State |
|---|---|---|
| 1 | Design, naming renderer (`n8n/lib/naming_dbx.js`, tests) | Done |
| 2 | Terraform: account, platform, stages (validated, not applied) | Written; needs a Databricks account service principal and the AWS accounts to finish activating |
| 3 | Okta SAML + SCIM to the Databricks account | Not started |
| 4 | Snowflake: storage integration and audit load | Not started (needs ACCOUNTADMIN) |
| 5 | n8n Databricks workflows behind the platform contract | Built 2026-12-09 (DEC-38): Databricks Provisioner `0rcPGM1iGZxrWWxV` (published; records + queue) and Databricks Operation Runner `gA2thQJiLIZdjf75` (draft until the n8n AWS (IAM) credential exists). Lambda `minerva-dbx-provisioner` (`platform/provisioner/handler.py`) applies the queued calls with the account service principal from Secrets Manager, and hands ownership to the Proc service principals. Written, not applied. |
| 6 | Promotion and retirement | Not started |
| 7 | Global intake site lists Databricks with live previews | Depends on the main-side platform contract |
| 8 | Drift check | Not started |

## 11. Apply order

1. AWS accounts active (same blocker as `platform/aws`).
2. Databricks account (on AWS, us-east-2): create an account-admin service principal with an OAuth secret. Put `DATABRICKS_ACCOUNT_ID`, `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET` in `.env`; never commit them.
3. `infra/databricks/account`: `terraform apply`.
4. `infra/databricks/platform`: `terraform apply`, then store the secret value.
5. `envs/snd` and `envs/dev`: `terraform apply -var change_id=<Snowflake ENV_DEPLOY change>`.
6. `envs/qa` and `envs/prd`: never by hand; first promotion only.
