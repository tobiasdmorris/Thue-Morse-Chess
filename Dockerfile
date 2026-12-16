FROM emscripten/emsdk:3.1.74 AS engine-build
WORKDIR /app
COPY engine ./engine
COPY public-engine ./public-engine
COPY tools ./tools
RUN bash engine/build-wasm.sh
RUN node tools/verify-browser.mjs
RUN tar -czf public-engine/source.tar.gz engine tools public-engine/*.js public-engine/reference.mjs public-engine/profiles.mjs public-engine/turn-plan.mjs public-engine/transport.mjs

FROM node:22-bookworm-slim
WORKDIR /app
COPY . ./
COPY --from=engine-build /app/public-engine ./public-engine
RUN npm test
ENV NODE_ENV=production
ENV PORT=10000
EXPOSE 10000
CMD ["node","server.mjs"]
