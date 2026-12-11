#!/usr/bin/env bash
set -euo pipefail

# All Pages publishers must hold the preview-deployment concurrency group.
# A run may fail after Pages has deployed (for example while posting a comment).
runs=$(gh api --paginate "repos/${GITHUB_REPOSITORY}/actions/runs?status=completed&per_page=100" \
  --jq '.workflow_runs[] | select(.path == ".github/workflows/preview.yml" or .path == ".github/workflows/web-preview.yml") | [.updated_at, (.id|tostring)] | @tsv' \
  | sort -r)

while IFS=$'\t' read -r updated id; do
  [[ -n "$id" ]] || continue
  if gh api "repos/${GITHUB_REPOSITORY}/actions/runs/${id}/jobs?per_page=100" \
      --jq '[.jobs[].steps[]? | select(.name == "Deploy to GitHub Pages" and .conclusion == "success")] | length > 0' \
      | grep -qx true; then
    echo "run_id=$id" >> "$GITHUB_OUTPUT"
    exit 0
  fi
done <<< "$runs"

echo "::error::No previously deployed Pages artifact was found; restore the shared preview site before publishing."
exit 1
