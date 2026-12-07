# syntax=docker/dockerfile:1
# Build from the repo root:  docker build -f apps/steering/Dockerfile -t iot-steering .
# David's control panel, served behind Caddy on its own host name on staging (docs/DEPLOY.md).
# The image holds no secret: the token and the password hash come from the
# environment at run time (apps/steering/README.md).
ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
WORKDIR /repo
RUN npm install -g pnpm@10.34.6
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/steering/package.json apps/steering/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --filter @iot/steering...
COPY tsconfig.base.json ./
# The server bundles the night's settings resolver (src/server/views.ts imports it).
COPY scripts/steer-resolve.mjs scripts/
COPY apps/steering apps/steering
# The page is built base-relative: one image serves any STEERING_BASE_PATH.
RUN NODE_ENV=production pnpm --filter @iot/steering build \
 && pnpm --filter @iot/steering deploy --prod --legacy /out

FROM node:${NODE_VERSION}-slim AS runtime
# Git SHA of the build; the only version detail the health route reports.
ARG APP_VERSION=dev
# Without STEERING_PASSWORD_HASH_B64 a non-loopback bind serves only a
# "not configured" page (never the demo, never the token): safe by default.
ENV NODE_ENV=production STEERING_HOST=0.0.0.0 STEERING_PORT=5180 APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY --from=build --chown=node:node /out/package.json ./
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/dist ./dist
USER node
EXPOSE 5180
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "const b=(process.env.STEERING_BASE_PATH||'/').replace(/^\/*/,'/').replace(/\/*$/,'/').replace(/^\/\/$/,'/');fetch('http://127.0.0.1:'+process.env.STEERING_PORT+b+'api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/server/main.js"]
