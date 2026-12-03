#!/usr/bin/env bash
set -euo pipefail
image="${1:?Pass the image tag}"
revision="${2:?Pass the expected source revision}"
port="${3:-3211}"
container="listarr-smoke-${GITHUB_RUN_ID:-$$}"
cleanup() {
  result=$?
  if [ "$result" -ne 0 ]; then docker logs "$container" || true; fi
  docker rm -f "$container" >/dev/null || true
  exit "$result"
}
trap cleanup EXIT
# No production credentials: this checks that the delivered image starts and
# serves its UI and health route without contacting TMDB, email or Radarr.
docker run --detach --name "$container" --env PORT="$port" \
  --env APP_ORIGIN=https://listarr.smoke.test --env BETTER_AUTH_URL=https://listarr.smoke.test \
  --env BETTER_AUTH_SECRET=smoke-only-not-a-production-secret-123456789 \
  --env DATABASE_URL=postgres://smoke@127.0.0.1/listarr_smoke \
  --env BREVO_API_KEY=smoke-unused --env AUTH_EMAIL_FROM=listarr@example.test \
  --env AUTH_EMAIL_DAILY_LIMIT=40 --env AUTH_ALLOWED_EMAILS= \
 --publish "127.0.0.1::$port" "$image" >/dev/null
address="$(docker port "$container" "$port/tcp")"
health="$(curl --fail --silent --show-error --retry 20 --retry-delay 1 --retry-connrefused --retry-all-errors "http://$address/api/health")"
jq --exit-status --arg revision "$revision" '.ok == true and .revision == $revision' <<< "$health"
homepage="$(curl --fail --silent --show-error "http://$address/")"
[[ "$homepage" == *'<title>Listarr, the film directory</title>'* ]]
# Execute the image's actual healthcheck at the configured runtime port.
healthcheck="$(docker inspect --format '{{json .Config.Healthcheck.Test}}' "$container" | jq --exit-status --raw-output 'select(.[0] == "CMD-SHELL") | .[1]')"
docker exec "$container" sh -c "$healthcheck"
# Exercise the shipped native image codec used by protected profile uploads.
docker exec "$container" bun -e 'import sharp from "sharp"; const photo = await sharp({create:{width:4,height:4,channels:3,background:"#1f4a7a"}}).jpeg().toBuffer(); if ((await sharp(photo).metadata()).format !== "jpeg") process.exit(1)'
echo "Production image serves its UI, passes its healthcheck on port $port, and reports revision $revision."
