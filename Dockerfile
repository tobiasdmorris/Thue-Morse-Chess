FROM emscripten/emsdk:3.1.74 AS engine-build
WORKDIR /app
COPY engine ./engine
COPY public-engine ./public-engine
RUN bash engine/build-wasm.sh
COPY tools ./tools
COPY engine-vectors.json ./engine-vectors.json
RUN node tools/engine-vectors.mjs wasm-test
RUN tar -czf public-engine/source.tar.gz engine tools public-engine/protocol.mjs public-engine/fairy-worker.js

FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json server.mjs index.html engine-vectors.json server.test.mjs ./
COPY tools ./tools
COPY --from=engine-build /app/public-engine ./public-engine
COPY . ./
RUN npm test
ENV NODE_ENV=production
ENV PORT=10000
EXPOSE 10000
CMD ["node","server.mjs"]
