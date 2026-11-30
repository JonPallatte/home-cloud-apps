FROM node:20-alpine
WORKDIR /app

COPY app/package.json ./
RUN npm install
COPY app/ ./
RUN npm run build

# express for the HTTP server. jpeg-js decodes camera snapshots for the activity-level feature -
# deliberately pure JS, not a native module like sharp, which would need prebuilt binaries per
# architecture (a real risk specifically on armv7).
RUN npm install express@5 jpeg-js

COPY server/server.cjs ./server.cjs

EXPOSE 8099
CMD ["node", "server.cjs"]
