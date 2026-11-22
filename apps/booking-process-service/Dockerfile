FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "booking-process-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build booking-process-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/booking-process-service ./dist/apps/booking-process-service
EXPOSE 3007
CMD ["node", "dist/apps/booking-process-service/apps/booking-process-service/src/main.js"]
