FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "notification-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build notification-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/notification-service ./dist/apps/notification-service
EXPOSE 3006
CMD ["node", "dist/apps/notification-service/apps/notification-service/src/main.js"]
