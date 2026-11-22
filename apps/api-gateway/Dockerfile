FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "api-gateway", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build api-gateway

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/api-gateway ./dist/apps/api-gateway
EXPOSE 3000
CMD ["node", "dist/apps/api-gateway/apps/api-gateway/src/main.js"]
