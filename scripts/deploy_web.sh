#!/usr/bin/env bash
# Deploy the public intake site (web/) to S3 + CloudFront (DEC-30).
# Needs AWS CLI credentials for account 573509103721 and, in .env: WEB_BUCKET, WEB_DISTRIBUTION_ID, WEB_BASE_URL.
# naming.js is copied from n8n/lib/naming.js so the browser preview and n8n run the same code.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
: "${WEB_BUCKET:?set WEB_BUCKET in .env}" "${WEB_DISTRIBUTION_ID:?set WEB_DISTRIBUTION_ID in .env}"
STAGE=$(mktemp -d)
cp web/*.html web/*.js web/*.css "$STAGE"/
cp n8n/lib/naming.js "$STAGE"/naming.js
aws s3 sync "$STAGE" "s3://$WEB_BUCKET/" --delete --exclude "*" --include "*.html" --cache-control "no-cache" --content-type "text/html; charset=utf-8"
aws s3 sync "$STAGE" "s3://$WEB_BUCKET/" --exclude "*" --include "*.js"  --cache-control "max-age=300" --content-type "application/javascript; charset=utf-8"
aws s3 sync "$STAGE" "s3://$WEB_BUCKET/" --exclude "*" --include "*.css" --cache-control "max-age=300" --content-type "text/css; charset=utf-8"
aws cloudfront create-invalidation --distribution-id "$WEB_DISTRIBUTION_ID" --paths "/*" >/dev/null
rm -rf "$STAGE"
echo "deployed to ${WEB_BASE_URL:-https://$WEB_DISTRIBUTION_ID.cloudfront.net}"
