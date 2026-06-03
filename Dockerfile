FROM node:20-bullseye-slim AS build

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . ./
RUN npm run build
RUN mkdir -p server/data server/uploads

FROM node:20-bullseye-slim
WORKDIR /app

COPY package*.json ./
RUN npm install --production

COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/index.html ./index.html
COPY --from=build /app/package.json ./package.json

EXPOSE 8787
ENV PORT=8787
CMD ["node", "server/server.js"]