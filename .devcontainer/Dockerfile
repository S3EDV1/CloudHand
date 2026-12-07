FROM mcr.microsoft.com/devcontainers/typescript-node:1-22-bookworm

USER root

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      dbus-x11 \
      fonts-liberation \
      libasound2 \
      libatk-bridge2.0-0 \
      libatk1.0-0 \
      libatspi2.0-0 \
      libcairo2 \
      libcups2 \
      libdbus-1-3 \
      libdrm2 \
      libgbm1 \
      libglib2.0-0 \
      libgtk-3-0 \
      libnspr4 \
      libnss3 \
      libpango-1.0-0 \
      libpangocairo-1.0-0 \
      libx11-6 \
      libx11-xcb1 \
      libxcb1 \
      libxcomposite1 \
      libxdamage1 \
      libxext6 \
      libxfixes3 \
      libxkbcommon0 \
      libxrandr2 \
      novnc \
      scrot \
      websockify \
      xauth \
      xdotool \
      x11vnc \
      xdg-utils \
      xfce4 \
      xfce4-terminal \
      xvfb \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

COPY start-desktop.sh /usr/local/bin/mouseclick-start-desktop
RUN chmod +x /usr/local/bin/mouseclick-start-desktop

USER node
