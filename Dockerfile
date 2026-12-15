# syntax=docker/dockerfile:1.7
# Build context: repo root. Builds the backend API only; the same image as backend/Dockerfile.

# ---- deps: production node_modules only ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --no-audit --no-fund

# ---- build: full install, prisma generate, nest build ----
FROM node:24-alpine AS build
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund
COPY backend/ ./
RUN npm run build

# ---- runtime ----
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Prisma's engines need OpenSSL on Alpine. npm is not used at run time, so it is removed.
RUN apk add --no-cache openssl \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/prisma7.config.ts ./
COPY --from=build --chown=node:node /app/package.json ./
RUN mkdir -p logs && chown node:node logs
USER node
EXPOSE 3000
# Same start-up as `npm run start:prod`: migrate, then run the API as PID 1.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy --config prisma7.config.ts && exec node dist/main"]
