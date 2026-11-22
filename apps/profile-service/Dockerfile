FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "profile-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build profile-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/profile-service ./dist/apps/profile-service
EXPOSE 3002
CMD ["node", "dist/apps/profile-service/apps/profile-service/src/main.js"]
