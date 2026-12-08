#!/usr/bin/env bash
# PreToolUse hook on mcp__pixellab__.* (.claude/settings.json): the PixelLab budget. Free tools
# (reads and polls) pass; before every paid call it reads the balance and blocks at the floor
# (always) and at the session's cap (only when IOT_NIGHTLY=1). The rules are in pixellab-budget.mjs.
#
# Exit 0 lets the call through; exit 2 blocks it, with the reason on stderr for the session. Any
# other failure (node missing, a crash, a timeout) is turned into a block: fail closed.
set -u
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
timeout 25 node "$here/pixellab-budget.mjs"
status=$?
if [ "$status" -ne 0 ] && [ "$status" -ne 2 ]; then
  echo "pixellab-budget: the hook failed or timed out (exit $status), so the PixelLab call is blocked." >&2
  exit 2
fi
exit "$status"
