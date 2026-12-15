#!/usr/bin/env bash
# islands-uptime: asks staging's /health and watches the disks; messages the phone on a CHANGE of
# state, never once per failed check. Runs on the home server from a systemd timer, once a minute.
# The runbook is docs/design-book/operations.md -> Monitoring.
#
# Settings and secrets come from the env file (default /etc/islands-uptime/env, mode 600, owned by
# the user that runs this). Nothing secret is in the repo, and nothing secret is ever put on a
# command line: curl gets its whole request on stdin.
# Env file only (a variable of that name in the environment is ignored, also when the file leaves
# it unset): STAGING_HEALTH_URL, VPS_DISK_CMD, NOTIFY_CHANNEL, NTFY_URL, TELEGRAM_TOKEN,
# TELEGRAM_CHAT_ID, WEBHOOK_URL. The plain settings (SETTINGS below) may also be given in the
# environment for one run.
#
# Options: --dry-run      print what would happen; send nothing, write nothing
#          --test-notify  send one test message and stop
#          --disks        read the disks now (otherwise only every 10th minute)
# Exit:    0 fine (a disk that cannot be read is logged and, after 3 reads in a row, reported to
#          the phone; it is not an exit 1); 1 a message was not delivered or the state could not
#          be written (the next run tries again); 2 the settings are wrong.
set -u
umask 077
export LC_ALL=C

die() { echo "islands-uptime: $*" >&2; exit 2; }

ENV_FILE=${IOT_UPTIME_ENV:-/etc/islands-uptime/env}
DRY=0
MODE=run
FORCE_DISKS=0
for a in "$@"; do
  case $a in
    --dry-run) DRY=1; FORCE_DISKS=1 ;;
    --test-notify) MODE="test" ;;
    --disks) FORCE_DISKS=1 ;;
    *) echo "usage: islands-uptime [--dry-run] [--test-notify] [--disks]" >&2; exit 2 ;;
  esac
done

# ---- settings ----
# A plain setting given in the environment wins over the env file, so a test run can say
# `env STATE_DIR=... FORCE_FAIL=1 islands-uptime` whatever the file holds. The names in FILE_ONLY
# come from the file only: they are unset before the file is read.
FILE_ONLY="STAGING_HEALTH_URL VPS_DISK_CMD NOTIFY_CHANNEL NTFY_URL TELEGRAM_TOKEN TELEGRAM_CHAT_ID
  WEBHOOK_URL"
SETTINGS="STATE_DIR FAIL_AFTER OK_AFTER TIMEOUT REMIND_SECS DISK_PATHS DISK_WARN_PCT
  DISK_REMIND_SECS VPS_DISK_TIMEOUT HEARTBEAT_HOUR FORCE_FAIL"
declare -A OVERRIDE=()
for k in $SETTINGS; do
  if [ -n "${!k+x}" ]; then OVERRIDE[$k]=${!k}; fi
done

[ -f "$ENV_FILE" ] && [ -r "$ENV_FILE" ] || die "cannot read the env file $ENV_FILE"
case $(stat -L -c %a "$ENV_FILE") in
  600 | 400) ;;
  *) die "the env file must be mode 600" ;;
esac
[ "$(stat -L -c %u "$ENV_FILE")" = "$(id -u)" ] ||
  die "the env file must belong to the user that runs this (use: sudo -u islands-uptime ...)"
# shellcheck disable=SC2086 # a list of names, split on purpose
unset -v $FILE_ONLY
# shellcheck disable=SC1090
. "$ENV_FILE"
for k in "${!OVERRIDE[@]}"; do printf -v "$k" '%s' "${OVERRIDE[$k]}"; done

: "${STATE_DIR:=/var/lib/islands-uptime}"
: "${FAIL_AFTER:=3}" "${OK_AFTER:=2}" "${TIMEOUT:=10}" "${REMIND_SECS:=10800}"
: "${DISK_PATHS:=/}" "${DISK_WARN_PCT:=85}" "${DISK_REMIND_SECS:=86400}" "${VPS_DISK_TIMEOUT:=30}"
: "${HEARTBEAT_HOUR:=9}" "${NOTIFY_CHANNEL:=}" "${FORCE_FAIL:=0}"

# Whole numbers only; "09" is read as nine, not as a broken octal number.
need_int() {
  local k
  for k in "$@"; do
    [[ ${!k} =~ ^[0-9]{1,9}$ ]] || die "$k must be a whole number"
    printf -v "$k" '%d' "$((10#${!k}))"
  done
}
need_int FAIL_AFTER OK_AFTER TIMEOUT REMIND_SECS DISK_WARN_PCT DISK_REMIND_SECS VPS_DISK_TIMEOUT
[ "$FAIL_AFTER" -ge 1 ] && [ "$OK_AFTER" -ge 1 ] && [ "$TIMEOUT" -ge 1 ] ||
  die "FAIL_AFTER, OK_AFTER and TIMEOUT must be at least 1"
# Under a minute (0 above all) a reminder would go out on every run while the state is bad.
[ "$REMIND_SECS" -ge 60 ] && [ "$DISK_REMIND_SECS" -ge 60 ] ||
  die "REMIND_SECS and DISK_REMIND_SECS must be at least 60"
if [ "$HEARTBEAT_HOUR" != off ]; then
  need_int HEARTBEAT_HOUR
  [ "$HEARTBEAT_HOUR" -le 23 ] || die "HEARTBEAT_HOUR must be 0 to 23, or off"
fi

# One clock reading per run. IOT_TEST_NOW (an epoch) is for the tests only.
NOW=${IOT_TEST_NOW:-}
[ -n "$NOW" ] || printf -v NOW '%(%s)T' -1
[[ $NOW =~ ^[0-9]{1,12}$ ]] || die "IOT_TEST_NOW must be an epoch"
printf -v HOUR '%(%H)T' "$NOW"   # local time (the machine's time zone, or TZ)
printf -v MINUTE '%(%M)T' "$NOW"
printf -v TODAY '%(%F)T' "$NOW"
HOUR=$((10#$HOUR))
MINUTE=$((10#$MINUTE))

VERBOSE=0
if [ "$DRY" = 1 ] || [ -t 1 ]; then VERBOSE=1; fi
RC=0

# >>> notify: the same text in islands-uptime.sh and islands-backup-pull.sh (a test compares them)
# The channel is the only place that knows how the phone is reached.

# A value inside a quoted string of a curl config file.
cfg_quote() {
  local s=$1
  s=${s//\\/\\\\}
  s=${s//\"/\\\"}
  s=${s//$'\n'/ }
  s=${s//$'\r'/ }
  printf '%s' "$s"
}

# Prints what is wrong with the channel's settings; prints nothing when they are complete.
channel_problem() {
  case ${NOTIFY_CHANNEL:-} in
    ntfy) [ -n "${NTFY_URL:-}" ] || echo "NTFY_URL is not set" ;;
    telegram)
      [ -n "${TELEGRAM_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ] ||
        echo "TELEGRAM_TOKEN and TELEGRAM_CHAT_ID must both be set"
      ;;
    webhook) [ -n "${WEBHOOK_URL:-}" ] || echo "WEBHOOK_URL is not set" ;;
    "") echo "NOTIFY_CHANNEL is not set" ;;
    *) echo "NOTIFY_CHANNEL must be ntfy, telegram or webhook" ;;
  esac
}

# notify TITLE MESSAGE: returns 0 only if the channel took the message (HTTP 2xx).
# The whole request (URL, token, text) reaches curl on stdin, so `ps` shows only `curl -K -`.
# curl's own error text is dropped because it can name the host; its exit code is logged.
notify() {
  local title=$1 msg=$2 code rc
  if [ "${DRY:-0}" = 1 ]; then
    echo "[dry-run] would send: $title - $msg"
    return 0
  fi
  code=$(
    case ${NOTIFY_CHANNEL:-} in
      ntfy)
        printf 'url = "%s"\nheader = "Title: %s"\ndata-raw = "%s"\n' \
          "$(cfg_quote "${NTFY_URL:-}")" "$(cfg_quote "$title")" "$(cfg_quote "$msg")"
        ;;
      telegram)
        printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' \
          "$(cfg_quote "${TELEGRAM_TOKEN:-}")"
        printf 'data-urlencode = "chat_id=%s"\ndata-urlencode = "text=%s"\n' \
          "$(cfg_quote "${TELEGRAM_CHAT_ID:-}")" "$(cfg_quote "$title: $msg")"
        ;;
      webhook)
        printf 'url = "%s"\ndata-urlencode = "title=%s"\ndata-urlencode = "message=%s"\n' \
          "$(cfg_quote "${WEBHOOK_URL:-}")" "$(cfg_quote "$title")" "$(cfg_quote "$msg")"
        ;;
    esac | curl -q -s -m 15 -o /dev/null -w '%{http_code}' -K - 2>/dev/null 9>&-
  )
  rc=$?
  if [ "$rc" -eq 0 ] && [[ $code == 2?? ]]; then return 0; fi
  echo "notify: not delivered (curl exit $rc, HTTP ${code:-none})" >&2
  return 1
}
# <<< notify

problem=$(channel_problem)
if [ -n "$problem" ]; then
  # A dry run sends nothing, so it may go on and show the rest.
  if [ "$DRY" = 1 ] && [ "$MODE" = run ]; then echo "warning: $problem" >&2; else die "$problem"; fi
fi

if [ "$MODE" = test ]; then
  if notify "Uptime check test" "If you read this, alerts reach this phone."; then
    echo "sent"
    exit 0
  fi
  exit 1
fi

if [ "$FORCE_FAIL" != 1 ] && [ -z "${STAGING_HEALTH_URL:-}" ]; then die "STAGING_HEALTH_URL is not set"; fi

# ---- state folder and lock ----
# Without a writable state folder nothing is sent at all: a change that cannot be recorded
# would be sent again every minute.
if [ "$DRY" = 0 ]; then
  mkdir -p "$STATE_DIR" 2>/dev/null
  { printf 'state folder check %s\n' "$NOW" >"$STATE_DIR/.probe"; } 2>/dev/null ||
    die "cannot write to the state folder $STATE_DIR"
  exec 9>"$STATE_DIR/lock" || die "cannot open the lock in $STATE_DIR"
  flock -n 9 || exit 0 # the last run is still going
fi

# ---- state: one small file per check, read as data (never run as shell) ----
get() {
  S_status=up S_bad=0 S_good=0 S_since=0 S_last=0
  local k v
  [ -r "$STATE_DIR/$1" ] || return 0
  while IFS='=' read -r k v; do
    case $k in
      S_status) if [ "$v" = down ]; then S_status=down; fi ;;
      S_bad | S_good | S_since | S_last)
        if [[ $v =~ ^[0-9]{1,12}$ ]]; then printf -v "$k" '%s' "$v"; fi
        ;;
    esac
  done <"$STATE_DIR/$1"
}
put() {
  [ "$DRY" = 1 ] && return 0
  if printf 'S_status=%s\nS_bad=%s\nS_good=%s\nS_since=%s\nS_last=%s\n' \
    "$S_status" "$S_bad" "$S_good" "$S_since" "$S_last" >"$STATE_DIR/$1.tmp" 2>/dev/null &&
    mv "$STATE_DIR/$1.tmp" "$STATE_DIR/$1"; then
    return 0
  fi
  echo "cannot write the state of $1" >&2
  RC=1
}

dur() {
  local s=$1
  if [ "$s" -ge 86400 ]; then
    echo "$((s / 86400)) d $((s % 86400 / 3600)) h"
  elif [ "$s" -ge 3600 ]; then
    echo "$((s / 3600)) h $((s % 3600 / 60)) min"
  else
    echo "$((s / 60)) min"
  fi
}

# track NAME BAD(0|1) NEED_BAD NEED_OK REMIND_SECS TITLE_BAD TITLE_STILL TITLE_OK MSG_BAD MSG_OK
# One message when the state changes, a reminder every REMIND_SECS while it stays bad, one when
# it is good again. A change is recorded only once its message was delivered, so an undelivered
# one is sent by the next run. @DUR@ in MSG_OK becomes how long it lasted, counted from the
# first bad check.
track() {
  local name=$1 bad=$2 need_bad=$3 need_ok=$4 remind=$5
  local title_bad=$6 title_still=$7 title_ok=$8 msg_bad=$9 msg_ok=${10}
  get "$name"
  # A clock that was set back must not silence the reminders.
  if [ "$S_last" -gt "$NOW" ]; then S_last=$NOW; fi
  if [ "$S_since" -gt "$NOW" ]; then S_since=$NOW; fi
  if [ "$bad" = 1 ]; then
    if [ "$S_status" = up ] && [ "$S_bad" -eq 0 ]; then S_since=$NOW; fi
    if [ "$S_bad" -lt 1000000 ]; then S_bad=$((S_bad + 1)); fi
    S_good=0
    if [ "$S_status" = up ] && [ "$S_bad" -ge "$need_bad" ]; then
      if notify "$title_bad" "$msg_bad"; then S_status=down; S_last=$NOW; else RC=1; fi
    elif [ "$S_status" = down ] && [ $((NOW - S_last)) -ge "$remind" ]; then
      if notify "$title_still" "$msg_bad (for $(dur $((NOW - S_since))))"; then S_last=$NOW; else RC=1; fi
    fi
  else
    if [ "$S_good" -lt 1000000 ]; then S_good=$((S_good + 1)); fi
    S_bad=0
    if [ "$S_status" = down ] && [ "$S_good" -ge "$need_ok" ]; then
      if notify "$title_ok" "${msg_ok//@DUR@/$(dur $((NOW - S_since)))}"; then S_status=up; else RC=1; fi
    fi
  fi
  put "$name"
}

# ---- staging /health ----
# Down: no answer in TIMEOUT seconds, anything but HTTP 200 (redirects are not followed), or a
# body without "status":"ok". The reason never holds the URL.
REASON=""
check_health() {
  if [ "$FORCE_FAIL" = 1 ]; then REASON="forced failure (test)"; return 1; fi
  local out rc code body
  out=$(printf 'url = "%s"\n' "$(cfg_quote "$STAGING_HEALTH_URL")" |
    curl -q -s -m "$TIMEOUT" --connect-timeout 5 -w '\n%{http_code}' -K - 2>/dev/null 9>&-)
  rc=$?
  if [ "$rc" -ne 0 ]; then REASON="no answer (curl exit $rc)"; return 1; fi
  code=${out##*$'\n'}
  body=${out%$'\n'*}
  if [ "$code" != 200 ]; then REASON="HTTP $code"; return 1; fi
  if ! printf '%s' "$body" | grep -q '"status" *: *"ok"'; then REASON="answered, but not ok"; return 1; fi
  return 0
}

if check_health; then bad=0; else bad=1; fi
if [ "$bad" = 1 ]; then
  echo "health: FAIL ($REASON)"
elif [ "$VERBOSE" = 1 ]; then
  echo "health: ok"
fi
track staging-health "$bad" "$FAIL_AFTER" "$OK_AFTER" "$REMIND_SECS" \
  "Staging DOWN" "Staging still down" "Staging recovered" \
  "/health: $REASON" "/health answers again (was down for @DUR@)"

# ---- disks (every 10th minute, or on --disks / --dry-run) ----
# stdin -> a whole percentage 0..100, or nothing if the input is anything else.
read_pct() {
  local v
  v=$(tr -d ' \t\r\n%')
  if [[ $v =~ ^[0-9]{1,3}$ ]] && [ "$v" -le 100 ]; then echo "$v"; fi
}
disk_track() { # NAME LABEL PCT
  local name=$1 label=$2 pct=$3 limit=$DISK_WARN_PCT b=0
  get "$name"
  # Back to normal only 5 points under the line, so a disk at the line does not flap.
  if [ "$S_status" = down ]; then limit=$((DISK_WARN_PCT > 5 ? DISK_WARN_PCT - 5 : 0)); fi
  if [ "$pct" -ge "$limit" ]; then b=1; fi
  if [ "$VERBOSE" = 1 ]; then echo "disk $label: $pct%"; fi
  track "$name" "$b" 1 1 "$DISK_REMIND_SECS" \
    "Disk warning" "Disk still full" "Disk back to normal" \
    "$label: $pct% used (warning at $DISK_WARN_PCT%)" \
    "$label: $pct% used (was over the line for @DUR@)"
}
# "Cannot read" is a state of its own per disk, so a broken key or a tunnel that is down cannot
# hide a filling disk behind the heartbeat: one message after 3 failed reads in a row, a reminder
# every DISK_REMIND_SECS, one message at the first good read. A failed read is not an exit 1; an
# undelivered message is. The message never holds the command, an error text or an address.
unreadable_track() { # NAME LABEL BAD(0|1)
  track "$1" "$3" 3 1 "$DISK_REMIND_SECS" \
    "Disk unreadable" "Disk still unreadable" "Disk readable again" \
    "$2: cannot read the disk use" "$2: readable again (was unreadable for @DUR@)"
}
# A disk that is no longer watched (its path left DISK_PATHS, or VPS_DISK_CMD was unset) would keep
# its state file for ever, and a warning that was open would never be closed. Its files are removed
# here; if one of them says "down", the phone is told once that the warning is closed without a
# reading, and the file goes only once that message was delivered (else the next disk read tries
# again). The message names the state file, never a path: the file's name is all that is left of it.
drop_unwatched() {
  local f name
  [ "$DRY" = 1 ] && return 0
  for f in "$STATE_DIR"/disk-*; do
    [ -f "$f" ] || continue
    name=${f##*/}
    case $name in *.tmp) continue ;; esac
    [ -n "${watched[$name]:-}" ] && continue
    get "$name"
    if [ "$S_status" = down ] &&
      ! notify "Disk no longer watched" "$name: its warning is closed without a new reading (it was open for $(dur $((NOW > S_since ? NOW - S_since : 0))))"; then
      RC=1
      continue
    fi
    rm -f -- "$f" || RC=1
  done
}
if [ "$FORCE_DISKS" = 1 ] || [ $((MINUTE % 10)) -eq 0 ]; then
  declare -A watched=()
  read -r -a disk_paths <<<"$DISK_PATHS"
  for p in "${disk_paths[@]}"; do
    key=${p//[^a-zA-Z0-9]/_}
    watched[disk-home-$key]=1
    watched[disk-unreadable-home-$key]=1
    pct=$(timeout 10 df --output=pcent -- "$p" 2>/dev/null 9>&- | tail -n 1 | read_pct)
    if [ -n "$pct" ]; then
      unreadable_track "disk-unreadable-home-$key" "home server $p" 0
      disk_track "disk-home-$key" "home server $p" "$pct"
    else
      # The full-disk state stays as it is: a disk that was over the line is still "over" until
      # a real reading says otherwise.
      echo "cannot read the disk use of $p" >&2
      unreadable_track "disk-unreadable-home-$key" "home server $p" 1
    fi
  done
  if [ -n "${VPS_DISK_CMD:-}" ]; then
    watched[disk-vps]=1
    watched[disk-unreadable-vps]=1
    # The command is David's (the env file); it gets a time limit so it can never hold the lock.
    pct=$(timeout "$VPS_DISK_TIMEOUT" bash -c "$VPS_DISK_CMD" 2>/dev/null 9>&- </dev/null | read_pct)
    if [ -n "$pct" ]; then
      unreadable_track disk-unreadable-vps "VPS" 0
      disk_track disk-vps "VPS" "$pct"
    else
      echo "cannot read the VPS disk use" >&2
      unreadable_track disk-unreadable-vps "VPS" 1
    fi
  fi
  drop_unwatched
fi

# ---- daily heartbeat: if the check itself dies, the missing message is the sign ----
if [ "$HEARTBEAT_HOUR" != off ] && [ "$HOUR" -ge "$HEARTBEAT_HOUR" ]; then
  last_beat=""
  if [ -r "$STATE_DIR/heartbeat" ]; then read -r last_beat <"$STATE_DIR/heartbeat" || true; fi
  if [ "$last_beat" != "$TODAY" ]; then
    get staging-health
    if notify "Uptime check alive" "Still watching. Staging is $S_status."; then
      if [ "$DRY" = 0 ]; then
        echo "$TODAY" >"$STATE_DIR/heartbeat" || { echo "cannot write the heartbeat day" >&2; RC=1; }
      fi
    else
      RC=1
    fi
  fi
fi
exit "$RC"
