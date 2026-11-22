FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "payment-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build payment-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/payment-service ./dist/apps/payment-service
EXPOSE 3005
CMD ["node", "dist/apps/payment-service/apps/payment-service/src/main.js"]
