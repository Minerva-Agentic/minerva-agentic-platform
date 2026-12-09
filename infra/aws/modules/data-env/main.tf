# One Minerva DATA_ENV inside one workload account (Minerva PLAT_ENV vs DATA_ENV):
#   snd -> snd accounts, dev -> dev accounts, qa -> dev accounts, prd -> prd accounts.
# Holds what the provisioner needs to place a product in this stage: the S3 prefix and Glue name
# tokens and the deployment receipt. Deployment status itself is in Snowflake (PLATFORM_ENVIRONMENT).

variable "data_env" {
  type = string
  validation {
    condition     = contains(["snd", "dev", "qa", "prd"], var.data_env)
    error_message = "data_env must be one of snd, dev, qa, prd."
  }
}

variable "change_id" {
  description = "CHANGE_REQUEST.CHANGE_ID in Snowflake that authorizes this deployment"
  type        = string
}

variable "commit_sha" {
  type = string
}

# The account receipt written by workload-baseline; fails the plan if the hosting platform
# environment has not been built (e.g. qa before dev).
data "aws_ssm_parameter" "account" {
  name = "/minerva/aws/account/config"
}

locals {
  account  = jsondecode(data.aws_ssm_parameter.account.value)
  stage    = { snd = "SBX", dev = "DEV", qa = "UAT", prd = "PROD" }[var.data_env]
  expected = { snd = "snd", dev = "dev", qa = "dev", prd = "prd" }[var.data_env]
}

resource "aws_ssm_parameter" "data_env" {
  name = "/minerva/aws/env/${var.data_env}/config"
  type = "String"
  value = jsonencode({
    data_env   = var.data_env
    stage      = local.stage
    plat_env   = local.account.plat_env
    acct_abbr  = local.account.acct_abbr
    kind       = local.account.kind
    change_id  = var.change_id
    commit_sha = var.commit_sha
  })

  lifecycle {
    precondition {
      condition     = local.account.plat_env == local.expected
      error_message = "DATA_ENV ${var.data_env} must be hosted on PLAT_ENV ${local.expected}, not ${local.account.plat_env}."
    }
  }
}

output "parameter" {
  value = aws_ssm_parameter.data_env.name
}
