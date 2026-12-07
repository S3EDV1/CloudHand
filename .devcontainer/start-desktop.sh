#!/usr/bin/env bash
set -euo pipefail

: "${CLOUDHAND_VNC_PASSWORD:?Set CLOUDHAND_VNC_PASSWORD before starting the remote desktop}"

export DISPLAY="${DISPLAY:-:1}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp/runtime-node}"
mkdir -p "$XDG_RUNTIME_DIR"
chmod 700 "$XDG_RUNTIME_DIR"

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
  -passwd "$CLOUDHAND_VNC_PASSWORD" &

exec websockify --web=/usr/share/novnc 6080 localhost:5901
