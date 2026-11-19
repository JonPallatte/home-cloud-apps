FROM node:20-alpine
WORKDIR /app

# Build the frontend
COPY app/package.json ./
RUN npm install
COPY app/ ./
RUN npm run build

# Install backend deps (express) into the same node_modules.
# Pinned to the major version this was actually tested against - Express 5's route-matching
# library (path-to-regexp) made a breaking change to wildcard route syntax, so an unpinned
# install here would silently pick up whatever's newest and can break again the same way.
RUN npm install express@5 ws

# Backend server (.cjs - this directory's package.json has "type": "module" for Vite,
# so a plain .js file here would be misread as an ES module and require() would break)
COPY server/server.cjs ./server.cjs

EXPOSE 8099
CMD ["node", "server.cjs"]
