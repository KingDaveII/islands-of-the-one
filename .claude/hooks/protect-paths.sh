#!/usr/bin/env bash
# PreToolUse hook on Edit|Write|NotebookEdit|MultiEdit and Bash (.claude/settings.json), active only
# when IOT_NIGHTLY=1: blocks edits to the guard's protected paths, pushes to branches that are not
# claude/…, force-pushes and PixelLab API calls from Bash. The rules are in protect-paths.mjs.
#
# Exit 0 lets the call through; exit 2 blocks it, with the reason on stderr for the session. Any
# other failure (node missing, a crash, a timeout) is turned into a block: fail closed.
set -u
[ "${IOT_NIGHTLY:-}" = "1" ] || exit 0

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
timeout 15 node "$here/protect-paths.mjs"
status=$?
if [ "$status" -ne 0 ] && [ "$status" -ne 2 ]; then
  echo "protect-paths: the hook failed (exit $status), so the call is blocked." >&2
  exit 2
fi
exit "$status"
