#!/usr/bin/env bash
set -euo pipefail

: "${CLOUDHAND_VNC_PASSWORD:?Set CLOUDHAND_VNC_PASSWORD before starting the remote desktop}"
if [ "${#CLOUDHAND_VNC_PASSWORD}" -lt 8 ]; then
  echo "CLOUDHAND_VNC_PASSWORD must contain at least 8 characters." >&2
  exit 1
fi

umask 077
export DISPLAY="${DISPLAY:-:1}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp/runtime-node}"
mkdir -p "$XDG_RUNTIME_DIR"
chmod 700 "$XDG_RUNTIME_DIR"

VNC_PASSWORD_FILE="$(mktemp)"
trap 'rm -f "$VNC_PASSWORD_FILE"' EXIT
x11vnc -storepasswd "$CLOUDHAND_VNC_PASSWORD" "$VNC_PASSWORD_FILE" >/dev/null
chmod 600 "$VNC_PASSWORD_FILE"

Xvfb "$DISPLAY" -screen 0 1365x900x24 -ac +extension GLX +render -noreset &
sleep 2

dbus-launch --exit-with-session startxfce4 &
sleep 3

x11vnc \
  -display "$DISPLAY" \
  -rfbport 5901 \
  -localhost \
  -forever \
  -shared \
  -rfbauth "$VNC_PASSWORD_FILE" &

websockify --web=/usr/share/novnc 6080 localhost:5901 &
wait $!
