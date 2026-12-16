#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/engine/Fairy-Stockfish-master/src"
mkdir -p "$root/public-engine"
# Same small-board configuration as the native calibration build.
sources=(thue_morse_web.cpp benchmark.cpp bitbase.cpp bitboard.cpp endgame.cpp evaluate.cpp material.cpp misc.cpp movegen.cpp movepick.cpp pawns.cpp position.cpp psqt.cpp search.cpp thread.cpp timeman.cpp tt.cpp uci.cpp ucioption.cpp tune.cpp syzygy/tbprobe.cpp nnue/evaluate_nnue.cpp nnue/features/half_ka_v2.cpp partner.cpp parser.cpp piece.cpp variant.cpp xboard.cpp nnue/features/half_ka_v2_variants.cpp)
em++ --bind --no-entry -std=c++17 -O3 -DNDEBUG -DIS_64BIT -DNO_THREADS -DNNUE_EMBEDDING_OFF -s MODULARIZE=1 -s EXPORT_ES6=1 -s ENVIRONMENT=web,worker,node -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=67108864 -s MAXIMUM_MEMORY=268435456 "${sources[@]}" -o "$root/public-engine/fairy-engine.mjs"
cd "$root"
if [ -d tools ]; then tar -czf public-engine/source.tar.gz engine tools public-engine/protocol.mjs public-engine/fairy-worker.js; fi
