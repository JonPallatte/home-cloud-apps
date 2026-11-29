FROM node:20-alpine
WORKDIR /app

COPY app/package.json ./
RUN npm install
COPY app/ ./
RUN npm run build

# express for the HTTP server - this app only needs plain REST (Open-Meteo, and Home Assistant's
# /api/config and /api/states), no WebSocket API needed.
RUN npm install express@5

COPY server/server.cjs ./server.cjs

EXPOSE 8099
CMD ["node", "server.cjs"]
