#!/usr/bin/env bash
# Export the Minerva workflows from n8n Cloud into n8n/workflows/<id>__<name>.json.
# Requires N8N_BASE_URL (e.g. https://<instance>.app.n8n.cloud) and N8N_API_KEY
# (n8n Settings > n8n API) in .env, plus jq.
#
# - Exports by ID (the list in n8n/README.md), not by name, so nothing is missed.
# - Credential secrets are never exported by n8n; credential IDs are kept.
# - pinData (saved test data) and staticData (runtime state) are stripped.
# - After export, files are scanned for secrets typed straight into nodes.
#   Review any warning before committing.
#
# The Minerva Orchestrator (RVqlQfj4LvQ8SDLP) is an n8n Agent, not a workflow,
# so the workflows API does not return it.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a
: "${N8N_BASE_URL:?set N8N_BASE_URL in .env}" "${N8N_API_KEY:?set N8N_API_KEY in .env}"
command -v jq >/dev/null || { echo "jq is required: brew install jq" >&2; exit 1; }

WORKFLOW_IDS=(
  vr24fZZS2mVQKW9H  # Tool – Lookup Teams and Products
  33KHOAd4LabyRGV4  # Tool – Save Team
  fOP01ezdzo52p1vv  # Tool – Register Data Product
  xcqiTr7S0PgYhIdf  # Team Setup Form
  TmHY0z2rNeodo0mw  # Git Publisher
  eHLR7UuDqlnOq5EW  # Git Ingest
  odk0z4RfOiP4JpE2  # Access Provisioner
  9abeUESprcj8grJB  # Okta Provisioner
  LUgsiwXiDn1qEE6G  # Product Provisioner
  Fg7CyhoABAuDTlgG  # Environment Promoter
  pW4xw6Qcz7lzCjOf  # Environment Approvals
  aSMk7vWBGe8yNZCN  # Environment Runner
  7OmumMNCTE8yiiB4  # Notifier
  IrYdXqlyJculCdJF  # Area Repo Health Check
  8gn28myeISYmChpT  # Environment Model Migration
  mPFpUXUwXGcVzmhH  # Trial Mode Setup
  Sm6DRqVauSLYBiLl  # Change Management Setup
  bWiS430hvzzHWjrP  # Trial Email Test
  PkPEFIlLEVkP9Q0G  # Create Platform Repo
  xV2asiUCEI1mjBos  # Product Naming Setup (030)
  t9HIyvUyFSEzpedK DN4PvReY30LuqEjm WJM1CGQWBrxbJXEI  # Naming Migration (031/032)
)

OUT=n8n/workflows
mkdir -p "$OUT"
BASE="${N8N_BASE_URL%/}"
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
ok=0; failed=0

for id in "${WORKFLOW_IDS[@]}"; do
  code=$(curl -s -o "$tmp" -w '%{http_code}' -H "X-N8N-API-KEY: $N8N_API_KEY" \
    "$BASE/api/v1/workflows/$id") || code=000
  if [ "$code" != "200" ]; then
    echo "FAILED  $id (HTTP $code)" >&2; failed=$((failed+1)); continue
  fi
  name=$(jq -r '.name' "$tmp" | sed -E 's/[^A-Za-z0-9]+/-/g; s/^-+//; s/-+$//')
  file="$OUT/${id}__${name}.json"
  # Remove any older export of the same workflow under a previous name.
  find "$OUT" -name "${id}__*.json" ! -name "$(basename "$file")" -delete
  jq 'del(.updatedAt, .createdAt, .versionId, .shared, .activeVersion, .pinData, .staticData)' \
    "$tmp" > "$file"
  echo "exported $id  $name"
  ok=$((ok+1))
done

echo
echo "Exported $ok, failed $failed."

# Secret scan: patterns for tokens typed directly into node parameters or code.
echo "Scanning exports for inline secrets..."
pattern='ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY|SSWS [A-Za-z0-9_-]{20,}|Bearer [A-Za-z0-9._-]{20,}|(api[_-]?key|secret|password|token)"?[[:space:]]*[:=][[:space:]]*\\?"[A-Za-z0-9+/._-]{16,}'
if grep -EnoiI "$pattern" "$OUT"/*.json; then
  echo
  echo "WARNING: possible secrets above. Do not commit until they are reviewed and moved into n8n credentials." >&2
  exit 2
else
  echo "No inline secrets found."
fi
[ "$failed" -eq 0 ] || exit 1
