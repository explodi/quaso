# Optional: `terraform apply` creates the database and the bucket, then runs Wrangler, the only tool
# that can create the container. Without Terraform, ignore this file: Wrangler creates everything.
# Terraform and Wrangler both read CLOUDFLARE_API_TOKEN.

terraform {
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30"
    }
  }
}

variable "account_id" {
  description = "Your Cloudflare account's ID"
  type        = string
}

locals {
  config = file("${path.module}/wrangler.jsonc")
}

resource "cloudflare_d1_database" "quaso" {
  account_id = var.account_id
  name       = regex("\"database_name\":\\s*\"([^\"]+)\"", local.config)[0]

  # Cloudflare's default. Left out, every apply would change the database again.
  read_replication = { mode = "disabled" }

  # Terraform must never delete the translations.
  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket" "quaso" {
  account_id = var.account_id
  name       = regex("\"bucket_name\":\\s*\"([^\"]+)\"", local.config)[0]

  lifecycle {
    prevent_destroy = true
  }
}

# Deploys again when wrangler.jsonc or the checked-out commit changes: an update that forgets the
# image's version then stops with Wrangler's message.
resource "terraform_data" "deploy" {
  depends_on = [cloudflare_d1_database.quaso, cloudflare_r2_bucket.quaso]
  triggers_replace = [
    sha256(local.config),
    try(file("${path.module}/../../.git/HEAD"), ""),
  ]

  provisioner "local-exec" {
    working_dir = path.module
    # Only the first deploy needs setup.env: Cloudflare keeps the key. Terraform never reads it.
    command     = "npx wrangler deploy ${fileexists("${path.module}/setup.env") ? "--secrets-file setup.env" : ""}"
    environment = { CLOUDFLARE_ACCOUNT_ID = var.account_id }
  }
}
