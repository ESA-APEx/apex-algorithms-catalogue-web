#!/usr/bin/env bash
set -euo pipefail

# All Pages publishers must hold the preview-deployment concurrency group.
# A run may fail after Pages has deployed (for example while posting a comment).
runs=$(gh api --paginate "repos/${GITHUB_REPOSITORY}/actions/runs?per_page=100" \
  --jq '.workflow_runs[] | select(.path == ".github/workflows/preview.yml" or .path == ".github/workflows/web-preview.yml") | [.updated_at, (.id|tostring)] | @tsv' \
  | sort -r)

latest_time=
latest_id=
while IFS=$'\t' read -r updated id; do
  [[ -n "$id" ]] || continue
  [[ "$id" != "$GITHUB_RUN_ID" ]] || continue
  if [[ -n "$latest_time" && "$updated" < "$latest_time" ]]; then
    break
  fi
  deployed=$(gh api "repos/${GITHUB_REPOSITORY}/actions/runs/${id}/jobs?filter=all&per_page=100" \
    --jq '[.jobs[].steps[]? | select(.name == "Deploy to GitHub Pages" and .conclusion == "success") | .completed_at] | max // empty')
  if [[ -n "$deployed" && ( -z "$latest_time" || "$deployed" > "$latest_time" ) ]]; then
    latest_time=$deployed
    latest_id=$id
  fi
done <<< "$runs"

if [[ -n "$latest_id" ]]; then
  echo "run_id=$latest_id" >> "$GITHUB_OUTPUT"
  exit 0
fi

echo "::error::No previously deployed Pages artifact was found; restore the shared preview site before publishing."
exit 1
