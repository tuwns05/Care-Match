FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "ekyc-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build ekyc-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/ekyc-service ./dist/apps/ekyc-service
EXPOSE 3009
CMD ["node", "dist/apps/ekyc-service/apps/ekyc-service/src/main.js"]
