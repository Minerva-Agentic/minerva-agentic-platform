# Databricks deployer in the shared-services account (DEC-36): CodeBuild project
# minerva-dbx-env-deploy builds infra/databricks/envs/<env> from branch platform/databricks.
# It reuses the AWS branch's minerva-env-deployer role (the only principal the PRD accounts trust)
# and adds an inline policy for the Databricks state keys and the Databricks credentials secret.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
  backend "s3" {
    bucket       = "minerva-tfstate-573509103721"
    key          = "databricks/platform.tfstate"
    region       = "us-east-2"
    use_lockfile = true
    encrypt      = true
  }
}

variable "shared_services_id" {
  type    = string
  default = "284615794278"
}
variable "deploy_branch" {
  type    = string
  default = "platform/databricks"
}
variable "terraform_version" {
  type    = string
  default = "1.17.3"
}

locals {
  state_bucket = "minerva-tfstate-573509103721"
  tags         = { project = "minerva-agentic", minerva_platform = "databricks", managed_by = "terraform", stack = "databricks-platform" }
}

provider "aws" {
  region = "us-east-2"
  assume_role { role_arn = "arn:aws:iam::${var.shared_services_id}:role/minerva-terraform-exec" }
  default_tags { tags = local.tags }
}

data "aws_iam_role" "deployer" { name = "minerva-env-deployer" }
data "aws_codestarconnections_connection" "github" { name = "minerva-github" }

# Databricks account service principal for Terraform (OAuth M2M). The value is set by hand
# in the console or CLI, never in git: {"account_id","client_id","client_secret","principal_id","application_id"}.
resource "aws_secretsmanager_secret" "databricks" {
  name        = "minerva/databricks/terraform"
  description = "Databricks account service principal used by minerva-dbx-env-deploy"
}

resource "aws_cloudwatch_log_group" "dbx_deploy" {
  name              = "/minerva/dbx-env-deploy"
  retention_in_days = 400
}

resource "aws_iam_role_policy" "deployer_databricks" {
  name = "deploy-databricks-stacks"
  role = data.aws_iam_role.deployer.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource = "arn:aws:s3:::${local.state_bucket}/databricks/*" },
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = aws_secretsmanager_secret.databricks.arn },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.dbx_deploy.arn}:*" },
    ]
  })
}

resource "aws_codebuild_project" "dbx_env_deploy" {
  name          = "minerva-dbx-env-deploy"
  description   = "Builds a Minerva Databricks stage on its first promotion (DEC-33, DEC-36)"
  service_role  = data.aws_iam_role.deployer.arn
  build_timeout = 60

  source {
    type            = "GITHUB"
    location        = "https://github.com/Minerva-Agentic/minerva-agentic-platform.git"
    buildspec       = "infra/databricks/buildspec/env-deploy.yml"
    git_clone_depth = 0
    auth {
      type     = "CODECONNECTIONS"
      resource = data.aws_codestarconnections_connection.github.arn
    }
  }
  source_version = var.deploy_branch

  artifacts {
    type      = "S3"
    location  = "shr-minerva-deploy-artifacts-${var.shared_services_id}"
    path      = "databricks"
    packaging = "NONE"
  }

  environment {
    compute_type = "BUILD_GENERAL1_SMALL"
    image        = "aws/codebuild/amazonlinux-x86_64-standard:5.0"
    type         = "LINUX_CONTAINER"
    environment_variable {
      name  = "TF_VERSION"
      value = var.terraform_version
    }
    environment_variable {
      name  = "DEPLOY_BRANCH"
      value = var.deploy_branch
    }
  }

  logs_config {
    cloudwatch_logs { group_name = aws_cloudwatch_log_group.dbx_deploy.name }
  }
}

output "codebuild_project" { value = aws_codebuild_project.dbx_env_deploy.name }
output "secret_arn" { value = aws_secretsmanager_secret.databricks.arn }
