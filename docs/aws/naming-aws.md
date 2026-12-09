# Minerva naming on AWS (branch `platform/aws`)

**Source:** Minerva Central "New Naming Convention (Multi Account)", the SharePoint page printed to PDF on 2026-12-07 (Jamaal's copy). The Snowflake translation is in `../naming-conventions.md`. On AWS the standard applies almost as written, because it was written for AWS.

**Renderer:** `n8n/lib/naming_aws.js` turns the same registration as `naming.js` (`normalizeRegistration`) into every AWS name for all four stages, and checks the AWS limits. Tests: `node --test n8n/lib/naming_aws.test.js`. It works in Node and in the browser (after `naming.js`). Names are never typed by hand.

**Caveat:** the printed PDF cuts off the right edge of every convention table, so each pattern stops partway through. Where the end is unknown, this doc gives our assumed ending and marks it *(assumed)*. Collapsed sections in the PDF, also unread: Resource Policy Template, Glue Crawler, Glue Connections, Data Federation, Resource Link, Athena Workgroup, Glue Usage Profile, SageMaker Unified Studio (role and project, project profile, domain units), Secrets Manager, Security Group. **Getting the full page text from SharePoint closes both gaps.**

## 1. Accounts (AWS_ACCT_ABBR)

The legend's accounts are created as real accounts in the Minerva AWS Organization (DEC-34). The `-001` accounts are built now. Dev and prod compute `-002` to `-004` are added only when an account reaches its service limits, as the standard intends.

| Account alias | AWS_ACCT_ABBR | OU | Built |
|---|---|---|---|
| minerva-snd-lakehouse-001 | `snd-lh1` | Sandbox | setup |
| minerva-snd-compute-001 | `snd-cmp1` | Sandbox | setup |
| minerva-dev-lakehouse-001 | `dev-lh1` | NonProd-Lakehouse | setup |
| minerva-dev-compute-001 | `dev-cmp1` | NonProd-Compute | setup |
| minerva-prod-lakehouse-001 | `prd-lh1` | Prod-Lakehouse | created empty at setup; contents on first PROD promotion |
| minerva-prod-compute-001 | `prd-cmp1` | Prod-Compute | created empty at setup; contents on first PROD promotion |
| minerva-shared-services-001 | `shr` *(our addition)* | Platform | setup: the platform's own tooling |

## 2. Environments: PLAT_ENV vs DATA_ENV

The standard separates *where something is hosted* (PLAT_ENV) from *what stage the data is in* (DATA_ENV). The platform's four stages map like this:

| Stage | DATA_ENV | PLAT_ENV (accounts) | Built |
|---|---|---|---|
| SBX | `snd` | `snd` (snd-lh1, snd-cmp1) | at setup |
| DEV | `dev` | `dev` (dev-lh1, dev-cmp1) | at setup |
| UAT | `qa` | `dev` (dev-lh1, dev-cmp1) | first UAT promotion (DEC-33) |
| PROD | `prd` | `prd` (prd-lh1, prd-cmp1) | first PROD promotion (DEC-33) |

The standard's PLAT_ENV values are only `dev` and `prd`. We add `snd`, taken from its own account legend, for the sandbox accounts.

## 3. Patterns

`[ ]` marks a mandatory value and `< >` an optional one. Values are lowercase. In S3 names, underscores in a value become hyphens, because S3 doesn't allow underscores.

| Object | Account | Pattern (standard → as built) | Example |
|---|---|---|---|
| Glue DB, raw | Lakehouse | `lh_<CDP>_[SRC_SYS_NAME]_<SRC_SYS_INSTANCE>_…` → `…_[DATA_ENV]` *(assumed)* | `lh_sap_tc2_dev`, `lh_cdp_sap_tc2_dev` |
| Glue DB, product-specific CDP raw | Lakehouse | `lh_<CDP>_[OWNING_ENTITY]_[PRODUCT_NAME]_…` → `…_[DATA_ENV]` *(assumed)* | `lh_cdp_corp_ehs_incidents_dev` |
| Glue DB, raw_serving | Lakehouse | `lh_[SRC_SYS_NAME]_<SRC_SYS_INSTANCE>_<DA…` → `…_[DATA_ENV]_raw_serving` *(assumed)* | `lh_sap_tc2_dev_raw_serving` |
| Glue DB, curated / serving / internal | Compute | `[OWNING_ENTITY]_[PRODUCT_NAME]_<DATA_ENV…` → `…_[DATA_ENV]_[DATA_LAYER]<_PURPOSE>` *(assumed)* | `corp_ehs_incidents_qa_curated`, `corp_ehs_incidents_prd_serving_reporting` |
| S3 bucket, data product | Compute | `[AWS_ACCT_ABBR]-[OWNING_ENTITY]-[dp/s…` → `…-dp-[ACCOUNT_ID]` | `dev-cmp1-corp-ehs-dp-<acct>` |
| S3 bucket, source | Lakehouse | `[AWS_ACCT_ABBR]-[OWNING_ENTITY]-[…` → `…-src-[ACCOUNT_ID]` | `dev-lh1-corp-ehs-src-<acct>` |
| S3 bucket, scripts / eng-assets | both | `[AWS_ACCT_ABBR]-[OWNING_ENTITY]-…` → `…-scripts-` / `…-engasset-[ACCOUNT_ID]` | `dev-cmp1-corp-ehs-scripts-<acct>` |
| S3 bucket, operations | both | TBD in the standard → `[AWS_ACCT_ABBR]-minerva-ops-[ACCOUNT_ID]` (Terraform) | `prd-lh1-minerva-ops-<acct>` |
| S3 prefix, raw | Lakehouse | `[LAYER]/[CDP/CURRENT]/[DATA_ENV]/…` | `raw/current/dev/sap_tc2/` |
| S3 prefix, raw serving | Lakehouse | `[LAYER]/[DATA_ENV]/src/[SRC_SYS_NAME]…` | `raw_serving/dev/src/sap_tc2/` |
| S3 prefix, curated / serving / internal | Compute | `[LAYER]/[DATA_ENV]/[OWNING_ENTITY]/[DATA_PRODUCT]…` | `curated/qa/corp_ehs/incidents/` |
| S3 prefix, scripts / logs / Athena | both | `[ENV]/[SUBGROUP]/[ENGINE]/` (lakehouse), `[ENV]/[<SUBGROUP>_<DATA_PRODUCT_TEAM>]…` (compute; we leave out DATA_PRODUCT_TEAM) | `main/ehs/glue/` |
| IAM Proc role | each account | `[OWNING_ENTITY]_[PLAT_ENV]_[ROLE_NAME]…` | `corp_ehs_dev_procdataengineer` (in dev-cmp1), `corp_ehs_dev_procingestionengineer` (in dev-lh1) |
| Crawler role | Lakehouse / Compute | `[OWNING_SUBGROUP]_[SRC_SYS…` / `[OWNING_ENTITY]_[PRODUCT_N…` | defined with the ingestion workflow |
| Athena workgroup | Compute | collapsed in the PDF → `[OWNING_ENTITY]_[DATA_ENV]<_[WG_PURPOSE]>_wg` *(assumed)* | `corp_ehs_dev_wg` |

ROLE_NAME values come from the standard: `procingestionengineer`, `procintegratedingestionengineer`, `procdataengineer` and `procegressengineer`. Ingestion roles live in Lakehouse accounts ("likely won't be required for now in Compute"). Each account has its own IAM namespace, so the lakehouse and compute roles never collide.

## 4. Deviations from the standard (all logged)

1. **An account ID suffix on bucket names.** S3 names are global. These accounts sit outside Cargill's own Minerva estate, so a name like `dev-cmp1-corp-ehs-dp` could already exist, or later be claimed by the real Minerva accounts. The suffix avoids both and is AWS's recommended practice. `naming.js` checks the 63-character limit.
2. **`snd` as a PLAT_ENV value** (see §2).
3. **`shr` shared-services account**, for the platform's own tooling: the environment deployer, central event bus and provisioner.
4. **Assumed endings** where the PDF is cut off, marked above. They will be replaced once the full page text is available.
5. **Destroy requests** ("Exceptions and Destroy Requests") go through the platform's retirement PR and approval rather than a Minerva Central issue. Every Terraform-managed bucket has `prevent_destroy`.
