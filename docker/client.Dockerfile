FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN --mount=type=cache,target=/root/.npm npm ci --include=dev --workspace=client
COPY client client
COPY shared shared
ARG VITE_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL VITE_DEV_TOOLS=false
RUN npm run build --workspace=client

FROM nginxinc/nginx-unprivileged:1.28-alpine
COPY docker/frontend.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist/ /usr/share/nginx/html/
