# Minerva Databricks stage: DATA_ENV prd on PLAT_ENV prd (DEC-36, DEC-33).
# Built by CodeBuild minerva-dbx-env-deploy on the first promotion into PROD (DEC-33).
# Builds the lakehouse and compute workspaces (paired with prd-lh1 and prd-cmp1), Unity
# Catalog storage in each AWS account, and the lakehouse catalog lh_prd. Per-team and per-product
# objects (catalogs, schemas, warehouses, grants) are made at run time by the n8n Databricks
# provisioner from naming_dbx.js, and logged in Snowflake.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws        = { source = "hashicorp/aws", version = "~> 6.0" }
    databricks = { source = "databricks/databricks", version = ">= 1.80, < 2.0" }
  }
  backend "s3" {
    bucket       = "minerva-tfstate-573509103721"
    key          = "databricks/envs/prd.tfstate"
    region       = "us-east-2"
    use_lockfile = true
    encrypt      = true
  }
}

variable "change_id" {
  description = "Snowflake CHANGE_REQUEST.CHANGE_ID authorizing this deployment (required)"
  type        = string
  validation {
    condition     = can(regex("^[0-9A-Za-z-]{6,64}$", var.change_id))
    error_message = "change_id must be the Snowflake change record ID for this deployment."
  }
}
variable "commit_sha" {
  type    = string
  default = "local"
}
variable "databricks_account_id" { type = string }
variable "deployer_principal_id" {
  description = "Account-level numeric ID of the Databricks deployer service principal"
  type        = number
}
variable "deployer_application_id" {
  description = "Application ID of the Databricks deployer service principal (catalog owner)"
  type        = string
}
variable "owning_entities" {
  description = "Owning entities with Databricks buckets in this stage (added by PR from the provisioner)"
  type        = list(string)
  default     = []
}

locals {
  data_env = "prd"
  plat_env = "prd"
  lazy_env = true
  region   = "us-east-2"
  accounts = {
    "snd-lh1" = "203967157252", "snd-cmp1" = "328450220029",
    "dev-lh1" = "406647706920", "dev-cmp1" = "767950760209",
    "prd-lh1" = "103218011436", "prd-cmp1" = "971402661764",
  }
  lh_abbr  = "${local.plat_env}-lh1"
  cmp_abbr = "${local.plat_env}-cmp1"
  alias    = { lh1 = "lakehouse-001", cmp1 = "compute-001" }
  ws_env   = local.plat_env == "prd" ? "prod" : local.plat_env
  tags = {
    project          = "minerva-agentic"
    minerva_platform = "databricks"
    minerva_plat_env = local.plat_env
    managed_by       = "terraform"
    stack            = "databricks-env-${local.data_env}"
  }
}

data "terraform_remote_state" "account" {
  backend = "s3"
  config  = { bucket = "minerva-tfstate-573509103721", key = "databricks/account.tfstate", region = "us-east-2" }
}

provider "aws" { region = local.region }

provider "aws" {
  alias  = "lh"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${local.accounts[local.lh_abbr]}:role/minerva-terraform-exec" }
  default_tags { tags = merge(local.tags, { minerva_acct_abbr = local.lh_abbr }) }
}

provider "aws" {
  alias  = "cmp"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${local.accounts[local.cmp_abbr]}:role/minerva-terraform-exec" }
  default_tags { tags = merge(local.tags, { minerva_acct_abbr = local.cmp_abbr }) }
}

provider "databricks" {
  alias      = "account"
  host       = "https://accounts.cloud.databricks.com"
  account_id = var.databricks_account_id
}

data "aws_caller_identity" "caller" {}

# UAT and PROD are built only by the deployer on the first promotion into them (DEC-33).
resource "terraform_data" "deployer_guard" {
  input = var.change_id
  lifecycle {
    precondition {
      condition     = !local.lazy_env || strcontains(data.aws_caller_identity.caller.arn, ":assumed-role/minerva-env-deployer/")
      error_message = "This stage is deployed only by the minerva-dbx-env-deploy CodeBuild project on the first promotion into it."
    }
  }
}

module "ws_lh" {
  source                = "../../modules/workspace"
  providers             = { databricks = databricks.account }
  name                  = "minerva-${local.ws_env}-${local.alias.lh1}"
  region                = local.region
  databricks_account_id = var.databricks_account_id
  metastore_id          = data.terraform_remote_state.account.outputs.metastore_id
  admin_principal_id    = var.deployer_principal_id
  tags                  = merge(local.tags, { minerva_acct_abbr = local.lh_abbr })
  depends_on            = [terraform_data.deployer_guard]
}

module "ws_cmp" {
  source                = "../../modules/workspace"
  providers             = { databricks = databricks.account }
  name                  = "minerva-${local.ws_env}-${local.alias.cmp1}"
  region                = local.region
  databricks_account_id = var.databricks_account_id
  metastore_id          = data.terraform_remote_state.account.outputs.metastore_id
  admin_principal_id    = var.deployer_principal_id
  tags                  = merge(local.tags, { minerva_acct_abbr = local.cmp_abbr })
  depends_on            = [terraform_data.deployer_guard]
}

provider "databricks" {
  alias = "lh"
  host  = module.ws_lh.workspace_url
}

provider "databricks" {
  alias = "cmp"
  host  = module.ws_cmp.workspace_url
}

module "storage_lh" {
  source          = "../../modules/uc-storage"
  providers       = { aws = aws.lh, databricks = databricks.lh }
  abbr            = local.lh_abbr
  account_id      = local.accounts[local.lh_abbr]
  purposes        = ["src", "engasset"]
  owning_entities = var.owning_entities
  depends_on      = [module.ws_lh]
}

module "storage_cmp" {
  source          = "../../modules/uc-storage"
  providers       = { aws = aws.cmp, databricks = databricks.cmp }
  abbr            = local.cmp_abbr
  account_id      = local.accounts[local.cmp_abbr]
  purposes        = ["dp", "engasset"]
  owning_entities = var.owning_entities
  depends_on      = [module.ws_cmp]
}

module "lakehouse_catalog" {
  source                 = "../../modules/lakehouse-catalog"
  providers              = { databricks = databricks.lh }
  data_env               = local.data_env
  storage_root           = "s3://${module.storage_lh.platform_bucket}/catalog/lh/${local.data_env}/"
  lakehouse_workspace_id = module.ws_lh.workspace_id
  compute_workspace_id   = module.ws_cmp.workspace_id
  owner                  = var.deployer_application_id
  depends_on             = [module.storage_lh]
}

output "workspaces" {
  value = {
    lakehouse = { name = module.ws_lh.name, id = module.ws_lh.workspace_id, url = module.ws_lh.workspace_url }
    compute   = { name = module.ws_cmp.name, id = module.ws_cmp.workspace_id, url = module.ws_cmp.workspace_url }
  }
}
output "storage" {
  value = {
    lakehouse = { credential = module.storage_lh.storage_credential, buckets = module.storage_lh.buckets, external_locations = module.storage_lh.external_locations, platform_bucket = module.storage_lh.platform_bucket }
    compute   = { credential = module.storage_cmp.storage_credential, buckets = module.storage_cmp.buckets, external_locations = module.storage_cmp.external_locations, platform_bucket = module.storage_cmp.platform_bucket }
  }
}
output "lakehouse_catalog" { value = module.lakehouse_catalog.catalog }
output "deployment" {
  value = { data_env = local.data_env, plat_env = local.plat_env, change_id = var.change_id, commit_sha = var.commit_sha }
}
