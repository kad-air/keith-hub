#!/bin/zsh
# The Jobs collector's launchd entry point (LaunchAgent com.local.keith-hub-jobs,
# installed by scripts/jobs-collector-install.sh). Runs on the Mac Mini.
#
# What it does, in order:
#   1. brings this checkout up to origin/main, so collector fixes follow a
#      merge without anyone touching the Mini (set JOBS_REF to track something
#      else, JOBS_NO_UPDATE=1 to run exactly what is here);
#   2. loads the environment file (the ingest secret lives there, never here);
#   3. runs scripts/jobs-collect.ts with a Node new enough to run TypeScript
#      directly, logging to ~/Library/Logs/keith-hub-jobs/.
#
# Everything is inside main() so zsh has read the whole file before step 1
# replaces it on disk.
# (Inside a zsh function $0 is the function's name, so the script's own path is
# taken here, before main.)
JOBS_RUN_SCRIPT="${0:A}"
main() {
  local repo="${JOBS_RUN_SCRIPT:h:h}"
  local env_file="${JOBS_ENV_FILE:-$HOME/.config/keith-hub-jobs/env}"
  local log_dir="$HOME/Library/Logs/keith-hub-jobs"
  mkdir -p "$log_dir"
  local log="$log_dir/collect-$(date +%Y-%m-%d).log"
  exec >>"$log" 2>&1
  echo "=== $(date '+%Y-%m-%d %H:%M:%S %Z') · $repo ==="

  if [[ -f "$env_file" ]]; then
    set -a
    source "$env_file"
    set +a
  else
    echo "no environment file at $env_file — the collector will have no secret"
  fi

  export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

  if [[ "${JOBS_NO_UPDATE:-}" != "1" ]]; then
    local ref="${JOBS_REF:-origin/main}"
    git -C "$repo" fetch --quiet origin || echo "git fetch failed — using what was fetched last"
    # Never move to a commit that doesn't hold the collector: that would delete
    # this very script from the checkout and the job could not start again.
    if ! git -C "$repo" cat-file -e "${ref}:scripts/jobs-collect.ts" 2>/dev/null; then
      echo "$ref has no scripts/jobs-collect.ts — staying on $(git -C "$repo" rev-parse --short HEAD 2>/dev/null)"
    elif git -C "$repo" checkout --quiet --detach "$ref"; then
      echo "checkout at $(git -C "$repo" rev-parse --short HEAD) ($ref)"
    else
      echo "could not update to $ref — running what is here ($(git -C "$repo" rev-parse --short HEAD 2>/dev/null))"
    fi
  fi

  # Node 24+ runs the .ts files as they are.
  local node=""
  for candidate in /opt/homebrew/bin/node /usr/local/bin/node "$(command -v node 2>/dev/null)"; do
    [[ -x "$candidate" ]] || continue
    if (( $("$candidate" -p 'process.versions.node.split(".")[0]') >= 24 )); then
      node="$candidate"
      break
    fi
  done
  if [[ -z "$node" ]]; then
    echo "no Node 24+ found (looked in /opt/homebrew/bin and /usr/local/bin)"
    return 1
  fi

  # Keep a month of logs.
  find "$log_dir" -name 'collect-*.log' -mtime +30 -delete 2>/dev/null

  "$node" --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$repo/scripts/jobs-collect.ts" "$@"
  local code=$?
  echo "=== exit $code · $(date '+%H:%M:%S') ==="
  return $code
}
# One line, so nothing is left to read from the file after main returns.
main "$@"; exit $?
