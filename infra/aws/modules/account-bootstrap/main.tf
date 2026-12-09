# minerva-terraform-exec: the only role Terraform uses inside a member account.
# Trusted by the environment deployer (CodeBuild, shared services) and, for SBX/DEV/shared services only,
# by the management account for the first hand-run build. PRD accounts trust the deployer alone, so
# PRD is built only through the Environment Promoter (DEC-33).

variable "shared_services_id" {
  type = string
}

variable "management_account_id" {
  type = string
}

variable "allow_management_apply" {
  type = bool
}

locals {
  deployer_arn = "arn:aws:iam::${var.shared_services_id}:role/minerva-env-deployer"
  trusted = concat(
    [{ account = var.shared_services_id, principals = [local.deployer_arn] }],
    var.allow_management_apply ? [{ account = var.management_account_id, principals = ["arn:aws:iam::${var.management_account_id}:*"] }] : []
  )
}

resource "aws_iam_role" "exec" {
  name                 = "minerva-terraform-exec"
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [for t in local.trusted : {
      Effect    = "Allow"
      Principal = { AWS = "arn:aws:iam::${t.account}:root" }
      Action    = "sts:AssumeRole"
      Condition = { ArnLike = { "aws:PrincipalArn" = t.principals } }
    }]
  })
}

# Account-scoped administrator. Its reach is capped by the Minerva SCPs (org/main.tf).
resource "aws_iam_role_policy_attachment" "exec_admin" {
  role       = aws_iam_role.exec.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}

output "exec_role_arn" {
  value = aws_iam_role.exec.arn
}
