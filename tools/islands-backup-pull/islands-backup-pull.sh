#!/usr/bin/env bash
# islands-backup-pull: pulls the nightly Postgres dumps from the VPS (read-only, over SSH inside the
# tunnel), verifies each one, keeps a retention set and messages the phone when the newest verified
# copy is too old or a copy is damaged. Runs on the home server from a systemd timer, once an hour.
# The runbook is docs/design-book/operations.md -> Backups.
#
# Settings and secrets come from the env file (default /etc/islands-backup/env, mode 600, owned by
# the user that runs this). Nothing secret is in the repo or on a command line of curl.
# Env file only (a variable of that name in the environment is ignored, also when the file leaves
# it unset): SRC, NOTIFY_CHANNEL, NTFY_URL, TELEGRAM_TOKEN, TELEGRAM_CHAT_ID, WEBHOOK_URL. The
# plain settings (SETTINGS below) may also be given in the environment for one run.
#
# Options: (none)         pull, verify, check, prune, alert
#          --dry-run      list what would be fetched; change nothing, send nothing
#          --status       check what is stored (each recorded copy exists, the damaged list);
#                         print "ok" or "problem"; change nothing, send nothing
#          --test-notify  send one test message and stop
#          --recheck      hash every stored copy now, not only at the first run of the UTC day;
#                         alone (a real run) or with --dry-run (shows the result, writes nothing)
# Exit:    0 fine (a run that reported its problems to the phone is fine too); 1 a message was not
#          delivered, or --status found a problem; 2 the settings are wrong.
set -u -o pipefail
umask 077
export LC_ALL=C

die() { echo "islands-backup-pull: $*" >&2; exit 2; }
log() { echo "$*"; }

ENV_FILE=${IOT_BACKUP_ENV:-/etc/islands-backup/env}
usage() {
  echo "usage: islands-backup-pull [--recheck] | --dry-run [--recheck] | --status | --test-notify" >&2
  exit 2
}
mode=""
RECHECK=0
for a in "$@"; do
  case $a in
    --dry-run) [ -z "$mode" ] || usage; mode=dry ;;
    --status) [ -z "$mode" ] || usage; mode=status ;;
    --test-notify) [ -z "$mode" ] || usage; mode=notify ;;
    --recheck) RECHECK=1 ;;
    *) usage ;;
  esac
done
: "${mode:=run}"
if [ "$RECHECK" = 1 ] && [ "$mode" != run ] && [ "$mode" != dry ]; then usage; fi
DRY=0
if [ "$mode" = dry ]; then DRY=1; fi

# ---- settings ----
# A plain setting given in the environment wins over the env file, so a test can say
# `env MAX_AGE_HOURS=0 islands-backup-pull --status`. The names in FILE_ONLY come from the file
# only: they are unset before the file is read.
FILE_ONLY="SRC NOTIFY_CHANNEL NTFY_URL TELEGRAM_TOKEN TELEGRAM_CHAT_ID WEBHOOK_URL"
SETTINGS="SSH_PORT DEST STATE_DIR KEY KNOWN_HOSTS KEEP_RECENT KEEP_MONTHS MAX_AGE_HOURS MIN_BYTES
  REMIND_SECS HEARTBEAT_HOUR"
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
  die "the env file must belong to the user that runs this (use: sudo -u islands-backup ...)"
# shellcheck disable=SC2086 # a list of names, split on purpose
unset -v $FILE_ONLY
# shellcheck disable=SC1090
. "$ENV_FILE"
for k in "${!OVERRIDE[@]}"; do printf -v "$k" '%s' "${OVERRIDE[$k]}"; done

: "${SRC:=}" "${SSH_PORT:=22}"
: "${DEST:=/var/backups/islands}" "${STATE_DIR:=/var/lib/islands-backup}"
: "${KEY:=/etc/islands-backup/id_ed25519}" "${KNOWN_HOSTS:=/etc/islands-backup/known_hosts}"
: "${KEEP_RECENT:=14}" "${KEEP_MONTHS:=6}" "${MAX_AGE_HOURS:=27}" "${MIN_BYTES:=1024}"
: "${REMIND_SECS:=43200}" "${HEARTBEAT_HOUR:=9}" "${NOTIFY_CHANNEL:=}"

# Whole numbers only; "09" is read as nine, not as a broken octal number.
need_int() {
  local k
  for k in "$@"; do
    [[ ${!k} =~ ^[0-9]{1,9}$ ]] || die "$k must be a whole number"
    printf -v "$k" '%d' "$((10#${!k}))"
  done
}
need_int SSH_PORT KEEP_RECENT KEEP_MONTHS MAX_AGE_HOURS MIN_BYTES REMIND_SECS
[ "$KEEP_RECENT" -ge 1 ] || die "KEEP_RECENT must be at least 1"
# Under a minute (0 above all) a reminder would go out on every run while a problem lasts.
[ "$REMIND_SECS" -ge 60 ] || die "REMIND_SECS must be at least 60"
if [ "$HEARTBEAT_HOUR" != off ]; then
  need_int HEARTBEAT_HOUR
  [ "$HEARTBEAT_HOUR" -le 23 ] || die "HEARTBEAT_HOUR must be 0 to 23, or off"
fi
# The messages below never print a value: SRC holds the tunnel address.
[[ $DEST == /* && $STATE_DIR == /* ]] || die "DEST and STATE_DIR must be absolute paths"
if [ "$mode" = run ] || [ "$mode" = dry ]; then
  [[ $SRC =~ ^[A-Za-z0-9._-]+@[][A-Za-z0-9.:_-]+$ ]] || die "SRC must look like user@host (the env file)"
  # They go into rsync's -e string, which is split on spaces.
  [[ $KEY =~ ^/[A-Za-z0-9._/+-]+$ && $KNOWN_HOSTS =~ ^/[A-Za-z0-9._/+-]+$ ]] ||
    die "KEY and KNOWN_HOSTS must be absolute paths without spaces"
fi

# One clock reading per run. IOT_TEST_NOW (an epoch) is for the tests only.
NOW=${IOT_TEST_NOW:-}
[ -n "$NOW" ] || printf -v NOW '%(%s)T' -1
[[ $NOW =~ ^[0-9]{1,12}$ ]] || die "IOT_TEST_NOW must be an epoch"
printf -v HOUR '%(%H)T' "$NOW"   # local time (the machine's time zone, or TZ)
printf -v WEEK '%(%G-%V)T' "$NOW"
HOUR=$((10#$HOUR))
UTC_DAY=$(date -u -d "@$NOW" +%F) || die "cannot read the date"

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

if [ "$mode" = run ] || [ "$mode" = notify ]; then
  problem=$(channel_problem)
  [ -z "$problem" ] || die "$problem"
fi
if [ "$mode" = notify ]; then
  if notify "Backup pull test" "If you read this, backup alerts reach this phone."; then
    echo "sent"
    exit 0
  fi
  exit 1
fi

# ---- folders and lock (a real run only; --dry-run and --status write nothing) ----
if [ "$mode" = run ]; then
  mkdir -p "$DEST/incoming" "$DEST/rejected" "$STATE_DIR" 2>/dev/null
  { printf 'state folder check %s\n' "$NOW" >"$STATE_DIR/.probe"; } 2>/dev/null ||
    die "cannot write to the state folder $STATE_DIR"
  { printf 'copy folder check %s\n' "$NOW" >"$DEST/incoming/.probe"; } 2>/dev/null ||
    die "cannot write to the copy folder $DEST"
  exec 9>"$STATE_DIR/lock" || die "cannot open the lock in $STATE_DIR"
  flock -n 9 || { log "another run is active"; exit 0; }
fi

NAME_RE='^game-(2[0-9]{3})([0-9]{2})([0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})Z\.dump$'

# The dump's own time (its name, UTC) as an epoch; fails on a name that is not a real date.
name_epoch() {
  [[ $1 =~ $NAME_RE ]] || return 1
  date -u -d "${BASH_REMATCH[1]}-${BASH_REMATCH[2]}-${BASH_REMATCH[3]} ${BASH_REMATCH[4]}:${BASH_REMATCH[5]}:${BASH_REMATCH[6]} UTC" +%s 2>/dev/null
}

# STORED: the copies in DEST, oldest first (the names sort by time).
STORED=()
load_stored() {
  local f
  STORED=()
  shopt -s nullglob
  for f in "$DEST"/game-*.dump; do
    f=${f##*/}
    if [[ $f =~ $NAME_RE ]]; then STORED+=("$f"); fi
  done
  shopt -u nullglob
}

# SUM: name -> sha256, the content of DEST/SHA256SUMS (the format of `sha256sum`, so
# `sha256sum -c SHA256SUMS` works by hand too). Always rewritten whole and moved into place.
declare -A SUM=()
load_sums() {
  local h n
  SUM=()
  [ -r "$DEST/SHA256SUMS" ] || return 0
  while read -r h n; do
    if [[ $h =~ ^[0-9a-f]{64}$ && $n =~ $NAME_RE ]]; then SUM[$n]=$h; fi
  done <"$DEST/SHA256SUMS"
}
write_sums() {
  local n
  for n in "${!SUM[@]}"; do printf '%s  %s\n' "${SUM[$n]}" "$n"; done | sort -k2 >"$DEST/SHA256SUMS.tmp" &&
    mv "$DEST/SHA256SUMS.tmp" "$DEST/SHA256SUMS"
}
sha_of() {
  local h _
  read -r h _ < <(sha256sum -- "$1" 2>/dev/null) || true
  [[ ${h:-} =~ ^[0-9a-f]{64}$ ]] && echo "$h"
}

problems=() # what the phone is told
kinds=""    # which kinds of problem there are: a new kind is a change of state
add_problem() { # KIND TEXT
  problems+=("$2")
  case " $kinds " in *" $1 "*) ;; *) kinds="${kinds:+$kinds }$1" ;; esac
}

# A dump is good when it is not tiny and pg_restore can read ALL of it. (`pg_restore --list`
# reads only the table of contents and accepts a dump whose data is cut off.)
verify_file() {
  local size
  size=$(stat -c %s "$1" 2>/dev/null) || return 1
  [ "$size" -ge "$MIN_BYTES" ] && timeout 900 pg_restore --file=/dev/null "$1" </dev/null >/dev/null 2>&1 9>&-
}

REJECTED=()
declare -A FRESH=() # stored by this run: hashed a moment ago, not hashed again by the check
pull() {
  local rsh listing rc name t floor="" newest_stored="" n names=()
  for n in rsync ssh pg_restore; do
    if ! command -v "$n" >/dev/null 2>&1; then
      log "pull: $n is not installed"
      add_problem setup "$n is not installed on the home server"
      return 0
    fi
  done
  rsh="ssh -F /dev/null -i $KEY -p $SSH_PORT -o IdentitiesOnly=yes -o BatchMode=yes"
  rsh+=" -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ServerAliveCountMax=4"
  rsh+=" -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$KNOWN_HOSTS -o GlobalKnownHostsFile=/dev/null"

  # stderr is dropped: ssh's errors name the address. The exit code says enough
  # (255 = ssh could not connect or log in, 30/35 = timeout, 23 = a file could not be read).
  listing=$(timeout 180 rsync --list-only --timeout=60 -e "$rsh" -- "$SRC:/" </dev/null 2>/dev/null 9>&-)
  rc=$?
  if [ "$rc" -ne 0 ]; then
    log "pull: could not list the VPS folder (rsync exit $rc); the age of the newest copy decides"
    return 0
  fi

  load_stored
  n=${#STORED[@]}
  if [ "$n" -gt 0 ]; then newest_stored=${STORED[n - 1]}; fi
  # With a full set, a dump older than the newest KEEP_RECENT would be pruned again at once.
  if [ "$n" -ge "$KEEP_RECENT" ]; then floor=${STORED[n - KEEP_RECENT]}; fi
  if [ "$mode" = run ]; then rm -f "$DEST"/incoming/game-*; fi

  # Read the whole list first: a loop that reads it line by line would share its stdin with rsync.
  mapfile -t names < <(printf '%s\n' "$listing" | awk '{print $NF}' | sort)
  for name in ${names[@]+"${names[@]}"}; do
    [[ $name =~ $NAME_RE ]] || continue # never the .partial, never a manual dump
    [ -e "$DEST/$name" ] && continue
    if [ -n "$floor" ] && [[ $name < $floor ]]; then continue; fi
    if ! t=$(name_epoch "$name"); then log "pull: skipped $name (not a real date)"; continue; fi
    # A name from the future would hide a stale backup for as long as it stays the newest.
    if [ "$t" -gt $((NOW + 3600)) ]; then log "pull: skipped $name (dated in the future)"; continue; fi
    # Already fetched and rejected, and a good newer copy exists: do not fetch it every hour.
    if [ -e "$DEST/rejected/$name" ] && [[ $name < $newest_stored ]]; then continue; fi
    if [ "$mode" = dry ]; then log "would fetch $name"; continue; fi

    timeout 3600 rsync -t --timeout=120 -e "$rsh" -- "$SRC:/$name" "$DEST/incoming/$name" </dev/null 2>/dev/null 9>&-
    rc=$?
    if [ "$rc" -ne 0 ]; then
      log "pull: fetch of $name failed (rsync exit $rc)"
      rm -f "$DEST/incoming/$name"
      continue
    fi
    if verify_file "$DEST/incoming/$name"; then
      # The move first, then the checksum: a run that dies in between leaves a copy without a
      # checksum, which the next run records; the other order would leave a checksum without a
      # file, which reads as "a stored copy is gone".
      if ! mv "$DEST/incoming/$name" "$DEST/$name"; then
        rm -f "$DEST/incoming/$name"
        add_problem setup "could not store $name (is the home disk full?)"
        continue
      fi
      log "stored $name"
      if [[ $name > $newest_stored ]]; then newest_stored=$name; fi
      if { SUM[$name]=$(sha_of "$DEST/$name") && write_sums; }; then
        FRESH[$name]=1
      else
        unset "SUM[$name]"
        add_problem setup "could not record the checksum of $name (is the home disk full?)"
      fi
    else
      mv -f "$DEST/incoming/$name" "$DEST/rejected/$name"
      REJECTED+=("$name")
      log "pull: $name failed verification, kept in rejected/"
    fi
  done
}

# The stored copies against their recorded checksums, so silent damage on the home disk shows up.
#
# Every run: each recorded copy must still exist (cheap), and a copy is hashed if it is on the
# damaged list or has no checksum line yet. Once per UTC day, at the first run that gets through
# it, and on --recheck: every copy is hashed. The day is written to STATE_DIR/last-recheck only
# after that pass completed, so an interrupted one is repeated by the next run.
#
# STATE_DIR/damaged (one name per line) holds the copies found damaged or gone. A name on it is a
# problem on every run, and blocks pruning, until its hash matches its line again or David has
# removed its line from SHA256SUMS: with the file gone too that is the end of it; with the file
# still there, the copy gets a new line only if pg_restore can read all of it. A damaged copy
# whose file disappears is reported as gone, never forgotten: its line has to go by hand.
INTEGRITY_OK=1
HASHED=0
declare -A DAMAGED=()
load_damaged() {
  local n
  DAMAGED=()
  [ -r "$STATE_DIR/damaged" ] || return 0
  while read -r n; do
    if [[ $n =~ $NAME_RE ]]; then DAMAGED[$n]=1; fi
  done <"$STATE_DIR/damaged"
}
write_damaged() {
  local n
  if [ "${#DAMAGED[@]}" -eq 0 ]; then
    rm -f "$STATE_DIR/damaged"
    [ ! -e "$STATE_DIR/damaged" ]
    return
  fi
  for n in "${!DAMAGED[@]}"; do printf '%s\n' "$n"; done | sort >"$STATE_DIR/damaged.tmp" &&
    mv "$STATE_DIR/damaged.tmp" "$STATE_DIR/damaged"
}
check_stored() {
  local n h full=0 last="" changed=0 before
  declare -A now_bad=()
  load_stored
  load_damaged
  before=$(printf '%s\n' "${!DAMAGED[@]}" | sort)
  if [ "$mode" != status ]; then
    if [ -r "$STATE_DIR/last-recheck" ]; then read -r last <"$STATE_DIR/last-recheck" || true; fi
    if [ "$RECHECK" = 1 ] || [ "$last" != "$UTC_DAY" ]; then full=1; fi
  fi
  for n in "${!SUM[@]}"; do
    if [ ! -e "$DEST/$n" ]; then
      now_bad[$n]=1
      add_problem missing "the stored copy $n is gone"
    elif [ -n "${DAMAGED[$n]:-}" ] || { [ "$full" = 1 ] && [ -z "${FRESH[$n]:-}" ]; }; then
      HASHED=$((HASHED + 1))
      if [ "$(sha_of "$DEST/$n")" != "${SUM[$n]}" ]; then
        now_bad[$n]=1
        add_problem damaged "the stored copy $n no longer matches its checksum"
      fi
    fi
  done
  # A copy without a checksum (the checksum file was lost, or a dump was put here by hand).
  for n in "${STORED[@]}"; do
    [ -n "${SUM[$n]:-}" ] && continue
    if [ -n "${DAMAGED[$n]:-}" ] && { [ "$mode" != run ] || ! verify_file "$DEST/$n"; }; then
      # It was damaged and its line was removed: no new line unless pg_restore can read it.
      now_bad[$n]=1
      add_problem damaged "the stored copy $n was damaged and has no checksum on record"
      continue
    fi
    if [ "$mode" != run ]; then log "note: $n has no checksum on record yet"; continue; fi
    if h=$(sha_of "$DEST/$n"); then SUM[$n]=$h; changed=1; log "recorded the missing checksum of $n"; fi
  done
  if [ "${#now_bad[@]}" -gt 0 ]; then INTEGRITY_OK=0; fi
  if [ "$mode" != run ]; then return 0; fi
  if [ "$changed" = 1 ]; then write_sums || add_problem setup "could not write SHA256SUMS"; fi
  DAMAGED=()
  for n in "${!now_bad[@]}"; do DAMAGED[$n]=1; done
  if [ "$(printf '%s\n' "${!DAMAGED[@]}" | sort)" != "$before" ] && ! write_damaged; then
    # Without the list the next hourly run would not look at these copies: hash all of them again.
    add_problem setup "could not write the damaged list"
    return 0
  fi
  if [ "$full" = 1 ] && [ "$last" != "$UTC_DAY" ]; then
    echo "$UTC_DAY" >"$STATE_DIR/last-recheck" || add_problem setup "could not record the day of the recheck"
  fi
}

# Retention: the newest KEEP_RECENT copies, plus the first copy of each of the last KEEP_MONTHS
# months that have one. The checksum file is rewritten before a file is deleted, so a run that
# dies in between leaves no checksum line without its file.
prune() {
  local n=${#STORED[@]} i f m prev="" months=() drop=()
  declare -A keep=() first=()
  [ "$n" -gt "$KEEP_RECENT" ] || return 0
  for ((i = n - KEEP_RECENT; i < n; i++)); do keep[${STORED[i]}]=1; done
  for f in "${STORED[@]}"; do
    m=${f:5:6}
    if [ "$m" != "$prev" ]; then months+=("$m"); first[$m]=$f; prev=$m; fi
  done
  for ((i = ${#months[@]} - 1; i >= 0 && i >= ${#months[@]} - KEEP_MONTHS; i--)); do
    keep[${first[${months[i]}]}]=1
  done
  for f in "${STORED[@]}"; do
    if [ -z "${keep[$f]:-}" ]; then drop+=("$f"); unset "SUM[$f]"; fi
  done
  [ "${#drop[@]}" -gt 0 ] || return 0
  if ! write_sums; then add_problem setup "could not write SHA256SUMS"; load_sums; return 0; fi
  for f in "${drop[@]}"; do rm -f "$DEST/$f"; log "pruned $f"; done
  load_stored
}

# rejected/ keeps only its newest 3 files.
prune_rejected() {
  local all=() f i
  shopt -s nullglob
  for f in "$DEST"/rejected/game-*.dump; do all+=("$f"); done
  shopt -u nullglob
  for ((i = 0; i < ${#all[@]} - 3; i++)); do rm -f "${all[i]}"; done
}

# ---- the run ----
load_sums
if [ "$mode" != status ]; then pull; fi
if [ "$mode" = dry ]; then
  if [ "$RECHECK" = 1 ]; then
    check_stored
    log "recheck: hashed $HASHED of ${#STORED[@]} copies; problems: ${#problems[@]}"
    for p in ${problems[@]+"${problems[@]}"}; do log "problem: $p"; done
  fi
  exit 0
fi

check_stored

nw=""
if [ "${#STORED[@]}" -gt 0 ]; then nw=${STORED[${#STORED[@]} - 1]}; fi
if [ -z "$nw" ]; then
  add_problem none "no verified copy at all"
else
  if t=$(name_epoch "$nw"); then age=$((NOW - t)); else age=$((MAX_AGE_HOURS * 3600 + 1)); fi
  if [ "$age" -gt $((MAX_AGE_HOURS * 3600)) ]; then add_problem stale "newest copy is $((age / 3600)) h old"; fi
fi
# A rejected dump counts only while no good newer copy exists ("the newest fetch failed").
for r in ${REJECTED[@]+"${REJECTED[@]}"}; do
  if [[ $r > $nw ]]; then add_problem rejected "the fetched dump $r failed verification"; fi
done

if [ "$mode" = run ]; then
  # Never delete anything while a stored copy is damaged or gone: an older one may be the good one.
  if [ "$INTEGRITY_OK" = 1 ]; then prune; else log "not pruning: a stored copy is damaged or gone"; fi
  prune_rejected
fi

count=${#STORED[@]}
size=$(du -sh "$DEST" 2>/dev/null | cut -f1)
log "newest: ${nw:-none}; copies: $count; size: ${size:-unknown}; problems: ${#problems[@]}"
for p in ${problems[@]+"${problems[@]}"}; do log "problem: $p"; done
if [ "$mode" = status ]; then
  if [ "${#problems[@]}" -eq 0 ]; then echo ok; exit 0; fi
  echo problem
  exit 1
fi

# ---- the alarm: one message per change, a reminder every REMIND_SECS, "recovered" once ----
# The state file exists while a problem has been reported: the time of the last message and the
# kinds of problem it named. It is written only after the message was delivered.
st="$STATE_DIR/alert"
rc=0
last=0
told=""
if [ -r "$st" ]; then
  { read -r last && read -r told; } <"$st" || true
  [[ $last =~ ^[0-9]{1,12}$ ]] || last=0
  if [ "$last" -gt "$NOW" ]; then last=$NOW; fi # the clock was set back
fi
put_alert() { printf '%s\n%s\n' "$1" "$2" >"$st.tmp" && mv "$st.tmp" "$st"; }

if [ "${#problems[@]}" -gt 0 ]; then
  text=$(printf '%s; ' "${problems[@]}")
  text=${text%; }
  title=""
  if [ ! -e "$st" ]; then
    title="Backup problem"
  else
    for k in $kinds; do
      case " $told " in *" $k "*) ;; *) title="Backup problem" ;; esac
    done
    if [ -z "$title" ] && [ $((NOW - last)) -ge "$REMIND_SECS" ]; then title="Backup problem (reminder)"; fi
  fi
  if [ -n "$title" ]; then
    if notify "$title" "$text"; then
      put_alert "$NOW" "$kinds" || { echo "cannot write the alert state" >&2; rc=1; }
    else
      rc=1
    fi
  elif [ "$kinds" != "$told" ]; then
    # A kind went away while others stay: remember it without a message, so it counts as new again.
    put_alert "$last" "$kinds" || rc=1
  fi
else
  if [ -e "$st" ]; then
    if notify "Backup recovered" "Newest copy: $nw"; then rm -f "$st"; else rc=1; fi
  fi
  if [ "$HEARTBEAT_HOUR" != off ] && [ "$HOUR" -ge "$HEARTBEAT_HOUR" ]; then
    last_beat=""
    if [ -r "$STATE_DIR/heartbeat" ]; then read -r last_beat <"$STATE_DIR/heartbeat" || true; fi
    if [ "$last_beat" != "$WEEK" ]; then
      if notify "Backups OK" "newest $nw, $count copies, $size"; then
        echo "$WEEK" >"$STATE_DIR/heartbeat" || { echo "cannot write the heartbeat week" >&2; rc=1; }
      else
        rc=1
      fi
    fi
  fi
fi
exit "$rc"
