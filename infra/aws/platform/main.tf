# Shared-services stack. Applied by hand once from the management account (after org/).

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
  backend "s3" {
    bucket       = "minerva-tfstate-573509103721"
    key          = "platform.tfstate"
    region       = "us-east-2"
    use_lockfile = true
    encrypt      = true
  }
}

variable "terraform_version" {
  description = "Terraform version the environment deployer installs; keep equal to the local version"
  type        = string
}

data "terraform_remote_state" "org" {
  backend = "s3"
  config  = { bucket = "minerva-tfstate-573509103721", key = "org.tfstate", region = "us-east-2" }
}

provider "aws" {
  region = "us-east-2"
  assume_role { role_arn = "arn:aws:iam::${data.terraform_remote_state.org.outputs.accounts["shr"]}:role/minerva-terraform-exec" }
  default_tags {
    tags = { project = "minerva-agentic", minerva_platform = "aws", managed_by = "terraform", stack = "platform", minerva_acct_abbr = "shr" }
  }
}

module "platform" {
  source            = "../modules/platform"
  organization_id   = data.terraform_remote_state.org.outputs.organization_id
  state_bucket      = "minerva-tfstate-573509103721"
  github_repo       = "Minerva-Agentic/minerva-agentic-platform"
  deploy_branch     = "platform/aws"
  terraform_version = var.terraform_version
}

output "env_deployer_role_arn" {
  value = module.platform.env_deployer_role_arn
}

output "event_bus_arn" {
  value = module.platform.event_bus_arn
}

output "alerts_topic_arn" {
  value = module.platform.alerts_topic_arn
}

output "provisioner_function_arn" {
  value = module.platform.provisioner_function_arn
}

output "github_connection_status" {
  value = module.platform.github_connection_status
}
