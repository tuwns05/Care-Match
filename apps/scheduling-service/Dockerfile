FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "scheduling-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build scheduling-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/scheduling-service ./dist/apps/scheduling-service
EXPOSE 3004
CMD ["node", "dist/apps/scheduling-service/apps/scheduling-service/src/main.js"]
