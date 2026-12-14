FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY server.js order-worker.js ./
COPY public ./public

EXPOSE 3000

CMD ["npm", "start"]
