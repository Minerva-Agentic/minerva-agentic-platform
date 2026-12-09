# Shared-services account (minerva-shared-services-001): the platform's own AWS tooling.
#  - minerva-env-deploy (CodeBuild): builds envs/<env> into the lakehouse/compute accounts (DEC-33)
#  - central EventBridge bus: every Minerva account forwards its changes here; phase 5 sends them
#    to n8n, which writes them to Snowflake (Snowflake is the system of record for all logs)
#  - alerts topic (n8n Notifier subscribes in phase 5; no direct email, CLAUDE.md)
# The provisioner Lambda (phase 5) also lives here.

variable "organization_id" {
  type = string
}

variable "state_bucket" {
  type = string
}

variable "github_repo" {
  type = string
}

variable "deploy_branch" {
  type    = string
  default = "platform/aws"
}

variable "terraform_version" {
  type = string
}

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  acct = data.aws_caller_identity.current.account_id
}

# ---------------------------------------------------------------- central event bus
resource "aws_cloudwatch_event_bus" "platform" {
  name = "minerva-platform"
}

resource "aws_cloudwatch_event_bus_policy" "platform" {
  event_bus_name = aws_cloudwatch_event_bus.platform.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "OrgAccountsPut"
      Effect    = "Allow"
      Principal = "*"
      Action    = "events:PutEvents"
      Resource  = aws_cloudwatch_event_bus.platform.arn
      Condition = { StringEquals = { "aws:PrincipalOrgID" = var.organization_id } }
    }]
  })
}

resource "aws_sns_topic" "alerts" {
  name = "minerva-platform-alerts"
}

# ---------------------------------------------------------------- environment deployer
resource "aws_codeconnections_connection" "github" {
  name          = "minerva-github"
  provider_type = "GitHub"
  # Created PENDING: finish the handshake once in the console
  # (Developer Tools > Settings > Connections > minerva-github > Update pending connection).
}

resource "aws_s3_bucket" "artifacts" {
  bucket = "shr-minerva-deploy-artifacts-${local.acct}"
}

resource "aws_s3_bucket_public_access_block" "artifacts" {
  bucket                  = aws_s3_bucket.artifacts.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_cloudwatch_log_group" "env_deploy" {
  name              = "/minerva/env-deploy"
  retention_in_days = 365
}

resource "aws_iam_role" "env_deployer" {
  name = "minerva-env-deployer"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "codebuild.amazonaws.com" }
      Action    = "sts:AssumeRole"
      Condition = { StringEquals = { "aws:SourceAccount" = local.acct } }
    }]
  })
}

resource "aws_iam_role_policy" "env_deployer" {
  name = "deploy-env-stacks"
  role = aws_iam_role.env_deployer.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AssumeExecInMinervaAccounts"
        Effect    = "Allow"
        Action    = "sts:AssumeRole"
        Resource  = "arn:aws:iam::*:role/minerva-terraform-exec"
        Condition = { StringEquals = { "aws:ResourceOrgID" = var.organization_id } }
      },
      {
        Sid      = "StateList"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = "arn:aws:s3:::${var.state_bucket}"
      },
      {
        Sid      = "EnvState"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "arn:aws:s3:::${var.state_bucket}/envs/*"
      },
      {
        Sid      = "ReadOrgAndPlatformState"
        Effect   = "Allow"
        Action   = "s3:GetObject"
        Resource = ["arn:aws:s3:::${var.state_bucket}/org.tfstate", "arn:aws:s3:::${var.state_bucket}/platform.tfstate"]
      },
      {
        Sid      = "Artifacts"
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:GetObject", "s3:GetBucketLocation"]
        Resource = [aws_s3_bucket.artifacts.arn, "${aws_s3_bucket.artifacts.arn}/*"]
      },
      {
        Sid      = "Logs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.env_deploy.arn}:*"
      },
      {
        Sid      = "GitHubSource"
        Effect   = "Allow"
        Action   = ["codeconnections:UseConnection", "codeconnections:GetConnectionToken", "codestar-connections:UseConnection", "codestar-connections:GetConnectionToken"]
        Resource = aws_codeconnections_connection.github.arn
      },
      {
        Sid      = "Identity"
        Effect   = "Allow"
        Action   = "sts:GetCallerIdentity"
        Resource = "*"
      },
    ]
  })
}

resource "aws_codebuild_project" "env_deploy" {
  name          = "minerva-env-deploy"
  description   = "Applies infra/aws/envs/<MINERVA_ENV> from a pinned platform/aws commit (DEC-33)"
  service_role  = aws_iam_role.env_deployer.arn
  build_timeout = 45

  source {
    type            = "GITHUB"
    location        = "https://github.com/${var.github_repo}.git"
    buildspec       = "infra/aws/buildspec/env-deploy.yml"
    git_clone_depth = 0
    auth {
      type     = "CODECONNECTIONS"
      resource = aws_codeconnections_connection.github.arn
    }
  }
  source_version = var.deploy_branch

  artifacts {
    type      = "S3"
    location  = aws_s3_bucket.artifacts.bucket
    packaging = "NONE"
    path      = "env-deploy"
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
    # MINERVA_ENV and TF_VAR_change_id are supplied per build by the provisioner.
  }

  logs_config {
    cloudwatch_logs { group_name = aws_cloudwatch_log_group.env_deploy.name }
  }
}

# ---------------------------------------------------------------- provisioner (phase 5, DEC-38)
# Runs one queued PLATFORM_OPERATION at a time for the n8n "Minerva – AWS Operation Runner".
# It works in the workload accounts only through their minerva-provisioner-exec role, which trusts
# exactly this role (workload-baseline). Code: provisioner/handler.py.
data "archive_file" "provisioner" {
  type        = "zip"
  source_file = "${path.module}/provisioner/handler.py"
  output_path = "${path.module}/.build/provisioner.zip"
}

resource "aws_iam_role" "provisioner" {
  name = "minerva-provisioner"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy" "provisioner" {
  name = "assume-workload-exec"
  role = aws_iam_role.provisioner.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Action    = "sts:AssumeRole"
        Resource  = "arn:aws:iam::*:role/minerva-provisioner-exec"
        Condition = { StringEquals = { "aws:ResourceOrgID" = var.organization_id } }
      },
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.provisioner.arn}:*"
      },
    ]
  })
}

resource "aws_cloudwatch_log_group" "provisioner" {
  name              = "/aws/lambda/minerva-provisioner"
  retention_in_days = 365
}

resource "aws_lambda_function" "provisioner" {
  function_name    = "minerva-provisioner"
  role             = aws_iam_role.provisioner.arn
  runtime          = "python3.13"
  handler          = "handler.handler"
  filename         = data.archive_file.provisioner.output_path
  source_code_hash = data.archive_file.provisioner.output_base64sha256
  timeout          = 300
  memory_size      = 256
  depends_on       = [aws_cloudwatch_log_group.provisioner]
}

# n8n Cloud calls the provisioner with this user's access key (n8n credential type "AWS (IAM)").
# It may only invoke the provisioner. Create its access key by hand in the console and paste it
# straight into n8n; never into git, chat or Terraform state.
resource "aws_iam_user" "n8n_invoker" {
  name = "minerva-n8n-aws-invoker"
}

resource "aws_iam_user_policy" "n8n_invoker" {
  name = "invoke-provisioner"
  user = aws_iam_user.n8n_invoker.name
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.provisioner.arn }]
  })
}

output "provisioner_function_arn" {
  value = aws_lambda_function.provisioner.arn
}

output "env_deployer_role_arn" {
  value = aws_iam_role.env_deployer.arn
}

output "event_bus_arn" {
  value = aws_cloudwatch_event_bus.platform.arn
}

output "alerts_topic_arn" {
  value = aws_sns_topic.alerts.arn
}

output "github_connection_status" {
  value = aws_codeconnections_connection.github.connection_status
}
