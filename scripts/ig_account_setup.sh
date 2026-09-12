#!/usr/bin/env bash
# Resolve the Instagram Business Account ID + Page token for a second IG
# account, so it can be added as INSTAGRAM_METACREATION_* in .env.
#
# Usage:  ./scripts/ig_account_setup.sh <USER_ACCESS_TOKEN>
#
# Get <USER_ACCESS_TOKEN> from Graph API Explorer while logged in as the
# account that ADMINS the Metacreation Lab Instagram, with these scopes:
#   pages_show_list, instagram_basic, instagram_content_publish,
#   pages_read_engagement, pages_manage_posts, business_management
set -euo pipefail

TOKEN="${1:-}"
if [ -z "$TOKEN" ]; then
  echo "usage: $0 <USER_ACCESS_TOKEN>" >&2
  exit 1
fi

GRAPH="https://graph.facebook.com/v19.0"

echo "== Pages this token can see, with any linked Instagram account =="
curl -s "${GRAPH}/me/accounts?fields=name,id,access_token,instagram_business_account{id,username}&access_token=${TOKEN}" \
  | python3 -c '
import json,sys
d = json.load(sys.stdin)
if "error" in d:
    print("ERROR:", d["error"].get("message")); sys.exit(1)
rows = d.get("data", [])
if not rows:
    print("No Pages visible. The IG account must be a Business/Creator account")
    print("linked to a Facebook Page that this login administers.")
for p in rows:
    ig = p.get("instagram_business_account")
    print(f"\nPage: {p['name']}  (id {p['id']})")
    if ig:
        print(f"  INSTAGRAM_METACREATION_ACCOUNT_ID={ig['id']}   # @{ig.get('username','?')}")
        print(f"  INSTAGRAM_METACREATION_ACCESS_TOKEN={p['access_token']}")
    else:
        print("  (no Instagram account linked to this Page)")
'
echo
echo "Copy the pair under the Metacreation Lab page into .env, web/.env.local,"
echo "and Vercel production. Verify the token never expires with:"
echo "  curl -s \"${GRAPH}/debug_token?input_token=<PAGE_TOKEN>&access_token=${TOKEN}\" | python3 -m json.tool | grep expires_at"
echo "expires_at:0 means permanent, which is what you want."
