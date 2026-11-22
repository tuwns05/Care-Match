FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "care-record-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build care-record-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/care-record-service ./dist/apps/care-record-service
EXPOSE 3008
CMD ["node", "dist/apps/care-record-service/apps/care-record-service/src/main.js"]
