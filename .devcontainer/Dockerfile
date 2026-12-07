FROM mcr.microsoft.com/devcontainers/typescript-node:1-22-bookworm

USER root

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      dbus-x11 \
      novnc \
      websockify \
      xfce4 \
      xfce4-terminal \
      x11vnc \
      xvfb \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

COPY start-desktop.sh /usr/local/bin/cloudhand-start-desktop
RUN chmod +x /usr/local/bin/cloudhand-start-desktop

USER node
