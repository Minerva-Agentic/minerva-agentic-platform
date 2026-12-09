# Minerva AWS stage: DATA_ENV qa on PLAT_ENV dev (dev-lh1 lakehouse + dev-cmp1 compute accounts).
# NOT built by hand. Built by CodeBuild minerva-env-deploy (shared services) when the Environment
# Promoter promotes the first data product into this stage (DEC-33). The guard below refuses any other
# caller, and the PRD accounts' minerva-terraform-exec role trusts only that deployer.
# UAT data (DATA_ENV qa) is hosted on the dev platform accounts (Minerva PLAT_ENV vs DATA_ENV).

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
  backend "s3" {
    bucket       = "minerva-tfstate-573509103721"
    key          = "envs/qa.tfstate"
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

locals {
  data_env = "qa"
  plat_env = "dev"
  lazy_env = true
  region   = "us-east-2"
  accounts = data.terraform_remote_state.org.outputs.accounts
  lh_id    = local.accounts["${local.plat_env}-lh1"]
  cmp_id   = local.accounts["${local.plat_env}-cmp1"]
  tags = {
    project          = "minerva-agentic"
    minerva_platform = "aws"
    minerva_plat_env = local.plat_env
    managed_by       = "terraform"
    stack            = "env-${local.data_env}"
  }
}

data "terraform_remote_state" "org" {
  backend = "s3"
  config  = { bucket = "minerva-tfstate-573509103721", key = "org.tfstate", region = "us-east-2" }
}

data "terraform_remote_state" "platform" {
  backend = "s3"
  config  = { bucket = "minerva-tfstate-573509103721", key = "platform.tfstate", region = "us-east-2" }
}

# The caller's own identity (management account by hand, or the deployer in shared services).
provider "aws" {
  region = local.region
}

provider "aws" {
  alias  = "lh"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${local.lh_id}:role/minerva-terraform-exec" }
  default_tags { tags = merge(local.tags, { minerva_acct_abbr = "${local.plat_env}-lh1" }) }
}

provider "aws" {
  alias  = "cmp"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${local.cmp_id}:role/minerva-terraform-exec" }
  default_tags { tags = merge(local.tags, { minerva_acct_abbr = "${local.plat_env}-cmp1" }) }
}

data "aws_caller_identity" "caller" {}

resource "terraform_data" "deployer_guard" {
  input = data.aws_caller_identity.caller.arn
  lifecycle {
    precondition {
      condition     = !local.lazy_env || strcontains(data.aws_caller_identity.caller.arn, ":assumed-role/minerva-env-deployer/")
      error_message = "${local.data_env} is built only by CodeBuild minerva-env-deploy when the first product is promoted (DEC-33)."
    }
  }
}

module "data_env_lakehouse" {
  source     = "../../modules/data-env"
  providers  = { aws = aws.lh }
  data_env   = local.data_env
  change_id  = var.change_id
  commit_sha = var.commit_sha
  depends_on = [terraform_data.deployer_guard]
}

module "data_env_compute" {
  source     = "../../modules/data-env"
  providers  = { aws = aws.cmp }
  data_env   = local.data_env
  change_id  = var.change_id
  commit_sha = var.commit_sha
  depends_on = [terraform_data.deployer_guard]
}

output "accounts" {
  value = { lakehouse = local.lh_id, compute = local.cmp_id }
}
