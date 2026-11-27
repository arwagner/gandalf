# Pinned by digest: a rebuild gets exactly this base. To update, look up the new digest of node:26-slim.
FROM node:26-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS base
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build

FROM base
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/data/gandalf.db \
    STATIC_DIR=/app/web/dist
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --workspace server && npm cache clean --force
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/web/dist web/dist
# A fresh volume mounted here takes this owner, so the app (uid 1000) can write its database.
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server/dist/index.js"]
