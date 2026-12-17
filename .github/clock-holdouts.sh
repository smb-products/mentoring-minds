#!/usr/bin/env bash
# .github/clock-holdouts.sh: CI's `clock` job (.github/workflows/ci.yml). Runs holdouts with the runner's clock set
# to each of CLOCK_TIMES (default 00:30 12:00 23:30) in America/New_York, Vienne's time zone, on today's date there.
# Time-of-day bugs only show near midnight or noon, so a holdout that passes at CI's real hour can fail on main
# later (S50, R17 and one before stopped the line in one week, 2026-12).
#
# The whole runner's clock moves (sudo date), not a fake inside one process: the Next.js server, the test
# runners, the browser and the postgres service container all share the kernel clock, so they agree on "now"
# the way they do in production. Time sync is stopped first so it doesn't pull the clock back mid-run. The real
# time is put back after each run and on exit.
#
# Env: TESTS (vitest holdout files), SPECS (Playwright holdout specs), ALL=1 for every holdout instead.
set -uo pipefail
set -f  # file names come from the PR: no globbing
ZONE=America/New_York
TIMES="${CLOCK_TIMES:-00:30 12:00 23:30}"
TESTS="${TESTS:-}" SPECS="${SPECS:-}" ALL="${ALL:-0}"
[ "$ALL" = 1 ] && TESTS="" SPECS=""

day=$(TZ=$ZONE date +%F)
boot=$(( $(date +%s) - $(cut -d. -f1 /proc/uptime) ))  # real now = boot + uptime, whatever `date -s` did
restore() { sudo date -s "@$(( boot + $(cut -d. -f1 /proc/uptime) ))" >/dev/null; }
trap restore EXIT
sudo timedatectl set-ntp false 2>/dev/null || true
sudo systemctl stop chrony chronyd systemd-timesyncd 2>/dev/null || true

failed=()
for t in $TIMES; do
  want=$(TZ=$ZONE date -d "$day $t" +%s)
  sudo date -s "@$want" >/dev/null
  echo "::group::holdouts with the clock at $t $ZONE ($(TZ=$ZONE date '+%F %T %Z'))"
  ok=1
  if [ "$ALL" = 1 ] || [ -n "$TESTS" ]; then
    npx vitest run --project holdout $TESTS || ok=0
  fi
  if [ "$ALL" = 1 ] || [ -n "$SPECS" ]; then
    npx playwright test --project=holdout $SPECS || ok=0
    [ -d playwright-report ] && mv playwright-report "playwright-report-${t/:/}"
  fi
  # The clock moved with the run: a jump back means something reset it, and the run didn't test $t.
  [ "$(date +%s)" -ge "$want" ] || { echo "::error::the clock was reset during the $t run"; ok=0; }
  echo "::endgroup::"
  restore
  if [ $ok = 1 ]; then echo "holdouts pass at $t $ZONE"; else failed+=("$t"); echo "::error::holdouts fail with the clock at $t $ZONE"; fi
done
[ ${#failed[@]} = 0 ] || { echo "Failing at: ${failed[*]} ($ZONE). The holdout or the feature mishandles that time of day."; exit 1; }
