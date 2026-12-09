# Databricks deployer in the shared-services account (DEC-36): CodeBuild project
# minerva-dbx-env-deploy builds infra/databricks/envs/<env> from branch platform/databricks.
# It reuses the AWS branch's minerva-env-deployer role (the only principal the PRD accounts trust)
# and adds an inline policy for the Databricks state keys and the Databricks credentials secret.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws     = { source = "hashicorp/aws", version = "~> 6.0" }
    archive = { source = "hashicorp/archive", version = "~> 2.7" }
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

# ---------------------------------------------------------------- provisioner (phase 5, DEC-38)
# Runs one queued PLATFORM_OPERATION at a time for the n8n "Minerva – Databricks Operation Runner":
# Proc service principals, SQL warehouses, product catalogs and grants, with the account service
# principal's OAuth credentials from the secret above (they never reach n8n). Code: provisioner/handler.py.
data "archive_file" "provisioner" {
  type        = "zip"
  source_file = "${path.module}/provisioner/handler.py"
  output_path = "${path.module}/.build/provisioner.zip"
}

resource "aws_iam_role" "provisioner" {
  name = "minerva-dbx-provisioner"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_cloudwatch_log_group" "provisioner" {
  name              = "/aws/lambda/minerva-dbx-provisioner"
  retention_in_days = 400
}

resource "aws_iam_role_policy" "provisioner" {
  name = "read-databricks-secret"
  role = aws_iam_role.provisioner.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = aws_secretsmanager_secret.databricks.arn },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.provisioner.arn}:*" },
    ]
  })
}

resource "aws_lambda_function" "provisioner" {
  function_name    = "minerva-dbx-provisioner"
  role             = aws_iam_role.provisioner.arn
  runtime          = "python3.13"
  handler          = "handler.handler"
  filename         = data.archive_file.provisioner.output_path
  source_code_hash = data.archive_file.provisioner.output_base64sha256
  timeout          = 600
  memory_size      = 256
  environment {
    variables = { DATABRICKS_SECRET_ID = aws_secretsmanager_secret.databricks.name }
  }
  depends_on = [aws_cloudwatch_log_group.provisioner]
}

# n8n Cloud calls the provisioner with this user's access key (n8n credential type "AWS (IAM)").
# It may only invoke this function. Create the access key by hand and paste it straight into n8n.
resource "aws_iam_user" "n8n_invoker" {
  name = "minerva-n8n-dbx-invoker"
}

resource "aws_iam_user_policy" "n8n_invoker" {
  name = "invoke-dbx-provisioner"
  user = aws_iam_user.n8n_invoker.name
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.provisioner.arn }]
  })
}

output "provisioner_function_arn" { value = aws_lambda_function.provisioner.arn }
output "codebuild_project" { value = aws_codebuild_project.dbx_env_deploy.name }
output "secret_arn" { value = aws_secretsmanager_secret.databricks.arn }
