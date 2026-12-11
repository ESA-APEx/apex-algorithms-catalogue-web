#!/usr/bin/env bash
set -euo pipefail

[[ "$PR_NUMBER" =~ ^[1-9][0-9]*$ ]]
marker='<!-- web-pr-preview -->'
body=$(printf '%s\n%s' "$marker" "$PREVIEW_MESSAGE")
comment_ids=$(gh api --paginate "repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments?per_page=100" \
  --jq '.[] | select(.user.login == "github-actions[bot]" and (.body | contains("<!-- web-pr-preview -->"))) | .id')
comment_id=${comment_ids%%$'\n'*}

if [[ -n "$comment_id" ]]; then
  gh api --method PATCH "repos/${GITHUB_REPOSITORY}/issues/comments/${comment_id}" -f "body=$body" > /dev/null
else
  gh api --method POST "repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments" -f "body=$body" > /dev/null
fi
