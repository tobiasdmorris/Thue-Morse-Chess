#!/usr/bin/env bash
set -eo pipefail
cd "$(dirname "$0")/.."
npm test
node --test deploy/split.test.mjs
if [ ! -f pieces/cburnett/wK.svg ]; then node download-pieces.mjs; fi
(
  sdk=$(mktemp -d)
  git clone --depth 1 https://github.com/emscripten-core/emsdk.git "$sdk"
  "$sdk/emsdk" install 3.1.74
  "$sdk/emsdk" activate 3.1.74
  source "$sdk/emsdk_env.sh"
  export EMCC_CORES=2
  bash engine/build-wasm.sh
  node tools/verify-browser.mjs
)
tar -czf public-engine/source.tar.gz engine tools public-engine/*.js public-engine/{reference,profiles,turn-plan,transport}.mjs
node deploy/static.mjs
