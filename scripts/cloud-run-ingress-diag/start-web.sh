#!/bin/sh
set -eu
export BACKEND_HOST="${BACKEND_URL#https://}"
node /opt/diag/diagnostic.mjs --validate
node /opt/diag/diagnostic.mjs &
ready=0
for attempt in $(seq 1 100); do
    if wget -q -O- http://127.0.0.1:9081/health > /dev/null 2>&1; then ready=1; break; fi
    sleep 0.1
done
[ "$ready" = 1 ] || exit 1
exec /docker-entrypoint.sh nginx -g 'daemon off;'
