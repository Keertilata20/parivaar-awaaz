FROM node:20-alpine AS frontend-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY frontend ./frontend
COPY public ./public
COPY vite.config.mts tsconfig.json ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY server.js ./
COPY server ./server
COPY --from=frontend-build /app/dist ./dist
ENV DATA_DIR=/data
ENV PORT=3000
EXPOSE 3000
VOLUME ["/data"]
CMD ["node", "server.js"]
