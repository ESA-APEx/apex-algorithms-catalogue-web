#!/usr/bin/env bash
set -euo pipefail

pr=$(jq -r '.pull_request.number // .issue.number' "$GITHUB_EVENT_PATH")
[[ "$pr" =~ ^[1-9][0-9]*$ ]]
echo "pr=$pr" >> "$GITHUB_OUTPUT"
gh api "repos/$GITHUB_REPOSITORY/pulls/$pr" > "$RUNNER_TEMP/pr.json"
state=$(jq -r '.state' "$RUNNER_TEMP/pr.json")
sha=$(jq -r '.head.sha' "$RUNNER_TEMP/pr.json")
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
echo "sha=$sha" >> "$GITHUB_OUTPUT"
operation=none
message=

if [[ "$GITHUB_EVENT_NAME" == pull_request_target ]]; then
  action=$(jq -r '.action' "$GITHUB_EVENT_PATH")
  event_sha=$(jq -r '.pull_request.head.sha' "$GITHUB_EVENT_PATH")
  if [[ "$action" == closed && "$state" == closed ]]; then
    operation=cleanup
    message="The PR is closed. Removing its static preview."
  elif [[ "$action" != closed && "$state" == open && "$event_sha" == "$sha" ]]; then
    head_repo=$(jq -r '.head.repo.full_name // ""' "$RUNNER_TEMP/pr.json")
    if [[ "$head_repo" == "$GITHUB_REPOSITORY" ]]; then
      operation=deploy
      message="Building the static preview for commit \`$sha\`."
    else
      operation=wait
      message="Fork preview for commit \`$sha\` awaits maintainer approval. A maintainer can comment \`/approve-preview $sha\` after reviewing the code. Each new commit requires approval."
    fi
  fi
else
  body=$(jq -r '.comment.body' "$GITHUB_EVENT_PATH")
  author=$(jq -r '.comment.user.login' "$GITHUB_EVENT_PATH")
  if [[ "$state" == open && "$body" == "/approve-preview $sha" && "$author" =~ ^[a-zA-Z0-9-]+$ ]]; then
    permission=$(gh api "repos/$GITHUB_REPOSITORY/collaborators/$author/permission" --jq .permission)
    if [[ "$permission" == admin || "$permission" == maintain || "$permission" == write ]]; then
      operation=deploy
      message="Building the approved static preview for commit \`$sha\`."
    fi
  fi
fi

echo "operation=$operation" >> "$GITHUB_OUTPUT"
if [[ -n "$message" ]]; then
  PR_NUMBER=$pr PREVIEW_MESSAGE="$message" bash scripts/web-preview-comment.sh
fi
