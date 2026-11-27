FROM node:20-alpine
WORKDIR /app
COPY server.js ./
COPY server ./server
COPY public ./public
ENV DATA_DIR=/data
ENV PORT=3000
VOLUME ["/data"]
EXPOSE 3000
CMD ["node", "server.js"]
