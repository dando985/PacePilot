# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS build
WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY index.html tsconfig*.json vite.config.ts ./
COPY src ./src

RUN --mount=type=bind,target=/frontend-context \
    if [ -d /frontend-context/public ]; then cp -R /frontend-context/public ./public; fi \
    && npm run build

FROM caddy:2-alpine AS runtime
COPY --from=build /build/dist/ /usr/share/caddy/