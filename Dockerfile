FROM node:22.14.0-slim

ENV NODE_ENV=production
ENV PORT=8080
WORKDIR /app

COPY . .

USER node
EXPOSE 8080
CMD ["node", "server.js"]
