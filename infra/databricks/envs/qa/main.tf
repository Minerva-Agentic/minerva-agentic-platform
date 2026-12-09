# Minerva Databricks stage: DATA_ENV qa (UAT) hosted on PLAT_ENV dev (DEC-36, DEC-33).
# Built by CodeBuild minerva-dbx-env-deploy on the first promotion into UAT. Adds only the
# lakehouse catalog lh_qa to the dev workspaces; product catalogs <oe>_<product>_qa are made by
# the provisioner at promotion time.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws        = { source = "hashicorp/aws", version = "~> 6.0" }
    databricks = { source = "databricks/databricks", version = ">= 1.80, < 2.0" }
  }
  backend "s3" {
    bucket       = "minerva-tfstate-573509103721"
    key          = "databricks/envs/qa.tfstate"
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
variable "deployer_application_id" { type = string }

locals {
  data_env = "qa"
  plat_env = "dev"
  lazy_env = true
  dev      = data.terraform_remote_state.dev.outputs
}

data "terraform_remote_state" "dev" {
  backend = "s3"
  config  = { bucket = "minerva-tfstate-573509103721", key = "databricks/envs/dev.tfstate", region = "us-east-2" }
}

provider "aws" { region = "us-east-2" }

provider "databricks" {
  alias = "lh"
  host  = local.dev.workspaces.lakehouse.url
}

data "aws_caller_identity" "caller" {}

resource "terraform_data" "deployer_guard" {
  input = var.change_id
  lifecycle {
    precondition {
      condition     = !local.lazy_env || strcontains(data.aws_caller_identity.caller.arn, ":assumed-role/minerva-env-deployer/")
      error_message = "UAT is deployed only by the minerva-dbx-env-deploy CodeBuild project on the first promotion into it."
    }
  }
}

module "lakehouse_catalog" {
  source                 = "../../modules/lakehouse-catalog"
  providers              = { databricks = databricks.lh }
  data_env               = local.data_env
  storage_root           = "s3://${local.dev.storage.lakehouse.platform_bucket}/catalog/lh/${local.data_env}/"
  lakehouse_workspace_id = local.dev.workspaces.lakehouse.id
  compute_workspace_id   = local.dev.workspaces.compute.id
  owner                  = var.deployer_application_id
  depends_on             = [terraform_data.deployer_guard]
}

output "lakehouse_catalog" { value = module.lakehouse_catalog.catalog }
output "deployment" {
  value = { data_env = local.data_env, plat_env = local.plat_env, change_id = var.change_id, commit_sha = var.commit_sha }
}
