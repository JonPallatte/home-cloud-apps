FROM node:22-alpine

ENV NODE_ENV=production \
    APP_VERSION=1.0.2 \
    STORAGE_PATH=/data/matter \
    WEB_PORT=8471

WORKDIR /opt/solar-matter-bridge
COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY app/index.js ./

LABEL io.hass.version="1.0.2" io.hass.type="addon" io.hass.arch="amd64|aarch64"

CMD ["node", "/opt/solar-matter-bridge/index.js"]
