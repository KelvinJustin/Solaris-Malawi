# syntax=docker/dockerfile:1.7
# Build context: frontend/. Vite bakes VITE_API_URL into the static bundle at build time,
# so pass it as a build argument: docker build --build-arg VITE_API_URL=https://api.example.mw

# ---- deps ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# ---- build: type-check and produce static files in dist/ ----
FROM node:24-alpine AS build
WORKDIR /app
ARG VITE_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- runtime: static files on unprivileged nginx (non-root, listens on $PORT) ----
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
ENV PORT=8080
COPY nginx/default.conf /etc/nginx/templates/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
# Fill ${PORT} into the server block, then start nginx in the foreground.
CMD ["sh", "-c", "envsubst '$PORT' < /etc/nginx/templates/default.conf > /etc/nginx/conf.d/default.conf && exec nginx -g 'daemon off;'"]
