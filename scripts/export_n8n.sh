#!/usr/bin/env bash
# Export every Minerva workflow from n8n Cloud into n8n/workflows/<id>__<name>.json.
# Requires N8N_BASE_URL and N8N_API_KEY (n8n Settings > n8n API). Credential IDs are
# exported, but credential secrets never are.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a
: "${N8N_BASE_URL:?set N8N_BASE_URL}" "${N8N_API_KEY:?set N8N_API_KEY}"
mkdir -p n8n/workflows
cursor=""
while :; do
  url="$N8N_BASE_URL/api/v1/workflows?limit=100${cursor:+&cursor=$cursor}"
  page=$(curl -sf -H "X-N8N-API-KEY: $N8N_API_KEY" "$url")
  echo "$page" | jq -c '.data[] | select(.name | test("^Minerva"))' | while read -r wf; do
    id=$(echo "$wf" | jq -r .id)
    name=$(echo "$wf" | jq -r .name | sed 's/[^A-Za-z0-9]\+/-/g; s/^-//; s/-$//')
    echo "$wf" | jq 'del(.updatedAt, .createdAt, .versionId, .shared, .activeVersion)' > "n8n/workflows/${id}__${name}.json"
    echo "exported $id $name"
  done
  cursor=$(echo "$page" | jq -r '.nextCursor // empty')
  [ -z "$cursor" ] && break
done
