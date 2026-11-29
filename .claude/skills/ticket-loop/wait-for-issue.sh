#!/usr/bin/env bash
# Waits until the set of open, ready issues opened by you (the gh user running the loop)
# changes, then prints it and exits. The ticket loop runs this in the background when it
# has nothing to do.
#
# Usage: wait-for-issue.sh [interval-seconds]   (default: 60)
set -euo pipefail

interval="${1:-60}"
me="$(gh api user -q .login)"   # not the repo owner: in an org repo that is the org

ready_issues() {
  gh issue list --state open --label ready --author "$me" \
    --search "-label:needs-human" --json number -q '[.[].number] | sort | join(" ")'
}

start="$(ready_issues)"
echo "waiting for a change in open ready issues (now: ${start:-none})" >&2

while true; do
  sleep "$interval"
  now="$(ready_issues)" || continue   # a network hiccup is not a reason to stop
  if [[ "$now" != "$start" ]]; then
    echo "open ready issues: ${now:-none}"
    exit 0
  fi
done
