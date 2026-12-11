#!/bin/bash
# End-to-end fixture test for the Douyin bridge. Requires python3, node >=22, openssl.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
EXT="$(cd "$HERE/../.." && pwd)"
WORK="${LC_WORK:-$(mktemp -d /tmp/legnacatch-e2e.XXXXXX)}"
mkdir -p "$WORK"

if [ ! -f "$WORK/cert.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "$WORK/key.pem" -out "$WORK/cert.pem" \
    -days 2 -subj "/CN=www.douyin.com" -addext "subjectAltName=DNS:www.douyin.com,DNS:*.douyin.com" >/dev/null 2>&1
fi

python3 "$HERE/server.py" --workdir "$WORK" --port 0 >"$WORK/server.out" 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 50); do [ -f "$WORK/server.port" ] && break; sleep 0.1; done
SITE_PORT=$(cat "$WORK/server.port" 2>/dev/null)
python3 "$HERE/proxy.py" --workdir "$WORK" --listen 0 --upstream "$SITE_PORT" >"$WORK/proxy.out" 2>&1 &
PROXY_PID=$!
trap 'kill $SERVER_PID $PROXY_PID 2>/dev/null' EXIT
for _ in $(seq 1 50); do [ -f "$WORK/proxy.port" ] && break; sleep 0.1; done
PROXY_PORT=$(cat "$WORK/proxy.port" 2>/dev/null)
CDP_PORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')

if [ -z "${LC_CHROME:-}" ]; then
  for candidate in \
    "$HOME"/Library/Caches/ms-playwright/chromium-*/*/Google\ Chrome\ for\ Testing.app/Contents/MacOS/Google\ Chrome\ for\ Testing \
    "/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
    [ -x "$candidate" ] && LC_CHROME="$candidate" && break
  done
fi

if [ -z "${LC_CHROME:-}" ]; then
  echo "No Chrome binary found; set LC_CHROME." >&2
  exit 2
fi

echo "workdir: $WORK"
echo "site: $SITE_PORT proxy: $PROXY_PORT cdp: $CDP_PORT"
echo "chrome: $LC_CHROME"
LC_CHROME="$LC_CHROME" LC_WORK="$WORK" LC_EXT="$EXT" LC_PROXY_PORT="$PROXY_PORT" LC_CDP_PORT="$CDP_PORT" \
  node "$HERE/driver.mjs"
CODE=$?
echo "evidence: $WORK/result.json"
[ -f "$WORK/result.json" ] && tail -c 600 "$WORK/result.json"
exit $CODE
