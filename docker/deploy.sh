#!/usr/bin/env bash
# Runs on the VPS from the deploy directory (/opt/islands). Uploaded by
# .github/workflows/deploy-staging.yml together with compose.staging.yml,
# Caddyfile and deploy.env.
#
#   ./deploy.sh               pull images for IMAGE_TAG (deploy.env) and start
#   ./deploy.sh --login USER  the same, logging in to ghcr.io first with a token
#                             read from stdin, and logging out again on exit
#   ./deploy.sh --no-pull     start with images already on the host (manual rollback)
#   ./deploy.sh --status      show service status
#   ./deploy.sh --logs [n]    last n lines (default 100) of the server, steering and caddy logs
#   ./deploy.sh --steering-health
#                             the steering container's health, asked from inside it
#                             (not through Caddy): prints its JSON, fails if it does
#                             not answer within a minute
#   ./deploy.sh --restart-steering
#                             recreate only the steering service, after a change to
#                             its lines in .env (the token or the password hash)
#
# Deploys hold .deploy.lock, so a deploy that the workflow retries after a
# dropped SSH connection waits for the one that may still be running here
# instead of racing it (and its logout).
set -euo pipefail
cd "$(dirname "$0")"

compose() {
  docker compose -f compose.staging.yml --env-file .env --env-file deploy.env "$@"
}

usage() {
  echo "usage: $0 [--login USER|--no-pull|--status|--logs [n]|--steering-health|--restart-steering]" >&2
  exit 2
}

lock() {
  exec 9>.deploy.lock
  flock -w 600 9 || {
    echo "another deploy still holds $(pwd)/.deploy.lock after 10 minutes" >&2
    exit 1
  }
}

pull=1
case "${1:-}" in
  --status)
    compose ps
    exit 0
    ;;
  --logs)
    compose logs --tail "${2:-100}" server steering caddy
    exit 0
    ;;
  --steering-health)
    probe="const b=(process.env.STEERING_BASE_PATH||'/').replace(/\/?\$/,'/');
fetch('http://127.0.0.1:'+process.env.STEERING_PORT+b+'api/health')
  .then(async (r) => { process.stdout.write(await r.text()); process.exit(r.ok ? 0 : 1); },
        () => process.exit(1));"
    for _ in $(seq 1 30); do
      if out=$(compose exec -T steering node -e "$probe" 2>/dev/null); then
        printf '%s\n' "$out"
        exit 0
      fi
      sleep 2
    done
    echo "the steering container did not answer its health route" >&2
    exit 1
    ;;
  --restart-steering)
    lock
    # Re-reads .env; --no-deps leaves every other service as it is.
    compose up -d --no-deps --force-recreate steering
    compose ps steering
    exit 0
    ;;
  --no-pull)
    pull=0
    lock
    ;;
  --login)
    [ -n "${2:-}" ] || usage
    lock
    # The workflow's GITHUB_TOKEN expires with the job; don't leave it behind.
    trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
    docker login ghcr.io -u "$2" --password-stdin
    ;;
  '')
    lock
    ;;
  *)
    usage
    ;;
esac

if [ "$pull" -eq 1 ]; then
  compose pull
fi
compose up -d --remove-orphans
docker image prune -f >/dev/null
compose ps
