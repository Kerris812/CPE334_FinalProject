#!/bin/sh
set -eu
# BACKEND_HOST retains the existing production upstream hostname.
export BACKEND_URL="https://${BACKEND_HOST:?Set BACKEND_HOST}"
node /opt/queue/client/proxy/registration-helper.mjs &
ready=0
for attempt in $(seq 1 100); do
    if wget -q -O- http://127.0.0.1:9081/_ready > /dev/null 2>&1; then ready=1; break; fi
    sleep 0.1
done
[ "$ready" = 1 ] || exit 1
exec /docker-entrypoint.sh nginx -g 'daemon off;'
