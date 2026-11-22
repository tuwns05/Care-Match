FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "catalog-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build catalog-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/catalog-service ./dist/apps/catalog-service
EXPOSE 3003
CMD ["node", "dist/apps/catalog-service/apps/catalog-service/src/main.js"]
