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
XAUTHORITY_FILE="$(mktemp)"
COOKIE="$(mcookie)"
XVFB_PID=""
XFCE_PID=""
VNC_PID=""
WEBSOCKIFY_PID=""

cleanup() {
  [ -n "$WEBSOCKIFY_PID" ] && kill "$WEBSOCKIFY_PID" 2>/dev/null || true
  [ -n "$VNC_PID" ] && kill "$VNC_PID" 2>/dev/null || true
  [ -n "$XFCE_PID" ] && kill "$XFCE_PID" 2>/dev/null || true
  [ -n "$XVFB_PID" ] && kill "$XVFB_PID" 2>/dev/null || true
  rm -f "$VNC_PASSWORD_FILE" "$XAUTHORITY_FILE"
}
trap cleanup EXIT INT TERM

x11vnc -storepasswd "$CLOUDHAND_VNC_PASSWORD" "$VNC_PASSWORD_FILE" >/dev/null
chmod 600 "$VNC_PASSWORD_FILE"
xauth -f "$XAUTHORITY_FILE" add "$DISPLAY" MIT-MAGIC-COOKIE-1 "$COOKIE"
chmod 600 "$XAUTHORITY_FILE"
export XAUTHORITY="$XAUTHORITY_FILE"

Xvfb "$DISPLAY" -auth "$XAUTHORITY" -screen 0 1365x900x24 +extension GLX +render -noreset &
XVFB_PID=$!
sleep 2
if ! kill -0 "$XVFB_PID" 2>/dev/null; then
  echo "Xvfb failed to start." >&2
  exit 1
fi

dbus-launch --exit-with-session startxfce4 &
XFCE_PID=$!
sleep 3

x11vnc \
  -display "$DISPLAY" \
  -auth "$XAUTHORITY" \
  -rfbport 5901 \
  -localhost \
  -forever \
  -shared \
  -rfbauth "$VNC_PASSWORD_FILE" &
VNC_PID=$!

websockify --web=/usr/share/novnc 6080 localhost:5901 &
WEBSOCKIFY_PID=$!
wait "$WEBSOCKIFY_PID"
