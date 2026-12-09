#!/bin/zsh
# Install (or re-install) the Jobs collector on the Mac Mini. Safe to re-run.
#
#   scripts/jobs-collector-install.sh             install and schedule
#   scripts/jobs-collector-install.sh --check     fail loudly if the install is not healthy
#   scripts/jobs-collector-install.sh --uninstall remove the LaunchAgent (keeps the secret and logs)
#
# What it sets up:
#   ~/Code/keith-hub-jobs-collector        a dedicated checkout (a git worktree of this repo,
#                                          detached at origin/main) that the daily run keeps
#                                          current by itself — so the collector never depends
#                                          on whatever branch the dev checkout is on
#   ~/.config/keith-hub-jobs/env           JOBS_INGEST_SECRET (generated once, chmod 600) and
#                                          JOBS_HUB_URL. NOT in the repo. The same secret must
#                                          be set on the hub (Railway) — this script prints how.
#   ~/Library/LaunchAgents/com.local.keith-hub-jobs.plist   daily at 06:15 local
#   ~/Library/Logs/keith-hub-jobs/         one log per day, a month kept
set -euo pipefail

LABEL="com.local.keith-hub-jobs"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
CHECKOUT="${JOBS_COLLECTOR_DIR:-$HOME/Code/keith-hub-jobs-collector}"
ENV_DIR="$HOME/.config/keith-hub-jobs"
ENV_FILE="$ENV_DIR/env"
SOURCE_REPO="${0:A:h:h}"
HOUR="${JOBS_HOUR:-6}"
MINUTE="${JOBS_MINUTE:-15}"
DOMAIN="gui/$(id -u)"

if [[ "${1:-}" == "--uninstall" ]]; then
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL (kept $ENV_FILE, $CHECKOUT and the logs)"
  exit 0
fi

if [[ "${1:-}" == "--check" ]]; then
  fail=0
  say() { echo "  $1"; }
  bad() { echo "  ✗ $1"; fail=1; }
  [[ -f "$PLIST" ]] && say "✓ LaunchAgent file present" || bad "no LaunchAgent at $PLIST"
  launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1 && say "✓ LaunchAgent loaded" || bad "LaunchAgent not loaded (launchctl print $DOMAIN/$LABEL)"
  [[ -x "$CHECKOUT/scripts/jobs-collector-run.sh" ]] && say "✓ collector checkout present" || bad "no collector checkout at $CHECKOUT"
  if [[ -f "$ENV_FILE" ]]; then
    [[ "$(stat -f %Lp "$ENV_FILE")" == "600" ]] && say "✓ env file is private (600)" || bad "$ENV_FILE should be chmod 600"
    grep -q '^JOBS_INGEST_SECRET=.\{32,\}' "$ENV_FILE" && say "✓ ingest secret present" || bad "no JOBS_INGEST_SECRET in $ENV_FILE"
  else
    bad "no env file at $ENV_FILE"
  fi
  # Does the hub accept this Mini's signature? (401 = the secrets differ or the hub has none.)
  if [[ -f "$ENV_FILE" && -x "$CHECKOUT/scripts/jobs-collector-run.sh" ]]; then
    set -a; source "$ENV_FILE"; set +a
    code=$(cd "$CHECKOUT" && PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON -e '
      const { signRequest } = await import("./lib/jobs/sign.ts");
      const hub = (process.env.JOBS_HUB_URL || "https://hub.keithadair.com").replace(/\/+$/, "");
      const p = "/api/jobs/collector/config";
      const r = await fetch(hub + p, { headers: signRequest(process.env.JOBS_INGEST_SECRET || "", "GET", p, "") }).catch((e) => ({ status: "unreachable: " + e.message }));
      console.log(r.status);' 2>&1 | tail -1)
    [[ "$code" == "200" ]] && say "✓ the hub accepts this Mini's signature" || bad "the hub answered $code to a signed request (${JOBS_HUB_URL:-https://hub.keithadair.com}) — is JOBS_INGEST_SECRET set there, and is the Jobs section deployed?"
  fi
  # (N): no error when there is no log yet. (om[1]): newest first, just the one.
  logs=("$HOME/Library/Logs/keith-hub-jobs"/collect-*.log(Nom[1]))
  last="${logs[1]:-}"
  if [[ -n "$last" ]]; then
    say "last log: $last — $(grep '=== exit' "$last" | tail -1)"
    find "$last" -mtime -2 | grep -q . || bad "the newest log is more than two days old"
  else
    say "no run logged yet"
  fi
  (( fail )) && { echo "jobs collector: NOT healthy"; exit 1; }
  echo "jobs collector: healthy"
  exit 0
fi

echo "1. collector checkout → $CHECKOUT"
if [[ -d "$CHECKOUT/.git" || -f "$CHECKOUT/.git" ]]; then
  echo "   already there"
else
  git -C "$SOURCE_REPO" fetch --quiet origin
  # JOBS_REF only picks where the checkout STARTS (e.g. a branch, before the
  # Jobs section is merged). Daily runs follow origin/main as soon as it holds
  # the collector.
  git -C "$SOURCE_REPO" worktree add --detach "$CHECKOUT" "${JOBS_REF:-origin/main}"
fi
[[ -f "$CHECKOUT/scripts/jobs-collector-run.sh" ]] || {
  echo "   ✗ $CHECKOUT has no scripts/jobs-collector-run.sh — is the Jobs section merged to ${JOBS_REF:-origin/main}?"
  exit 1
}

echo "2. environment file → $ENV_FILE"
mkdir -p "$ENV_DIR"
chmod 700 "$ENV_DIR"
if [[ -f "$ENV_FILE" ]] && grep -q '^JOBS_INGEST_SECRET=.\{32,\}' "$ENV_FILE"; then
  echo "   keeping the existing secret"
else
  umask 077
  {
    echo "# Jobs collector (scripts/jobs-collector-run.sh). Not in any repo."
    echo "JOBS_HUB_URL=https://hub.keithadair.com"
    echo "JOBS_INGEST_SECRET=$(openssl rand -hex 32)"
  } > "$ENV_FILE"
  echo "   generated a new secret"
fi
chmod 600 "$ENV_FILE"

echo "3. LaunchAgent → $PLIST (daily at $(printf '%02d:%02d' "$HOUR" "$MINUTE"))"
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs/keith-hub-jobs"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>$CHECKOUT/scripts/jobs-collector-run.sh</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>$MINUTE</integer></dict>
  <key>RunAtLoad</key><false/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/keith-hub-jobs/launchd.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/keith-hub-jobs/launchd.log</string>
</dict>
</plist>
PLIST
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMAIN" "$PLIST"
echo "   loaded"

cat <<EOF

Done. Two things this script cannot do for you:

  a. Give the hub the same secret (once). From a keith-hub checkout linked to Railway:

       railway variables --set "\$(grep '^JOBS_INGEST_SECRET=' $ENV_FILE)"

  b. Check the whole chain (exits non-zero if anything is off):

       $CHECKOUT/scripts/jobs-collector-install.sh --check

Run it once by hand, without waiting for $(printf '%02d:%02d' "$HOUR" "$MINUTE"):

       launchctl kickstart $DOMAIN/$LABEL

Logs: ~/Library/Logs/keith-hub-jobs/
EOF
