FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install
COPY . .
CMD ["npx", "nest", "start", "auth-service", "--watch"]

FROM base AS build
RUN npm install
COPY . .
RUN npx nest build auth-service

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist/apps/auth-service ./dist/apps/auth-service
EXPOSE 3001
CMD ["node", "dist/apps/auth-service/apps/auth-service/src/main.js"]
