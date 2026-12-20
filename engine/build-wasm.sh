#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/engine/Fairy-Stockfish-multimove/src"
mkdir -p "$root/public-engine"
sources=(thue_browser.cpp benchmark.cpp bitbase.cpp bitboard.cpp endgame.cpp evaluate.cpp material.cpp misc.cpp movegen.cpp movepick.cpp pawns.cpp position.cpp psqt.cpp search.cpp thread.cpp timeman.cpp tt.cpp uci.cpp ucioption.cpp tune.cpp syzygy/tbprobe.cpp nnue/evaluate_nnue.cpp nnue/features/half_ka_v2.cpp partner.cpp parser.cpp piece.cpp variant.cpp xboard.cpp nnue/features/half_ka_v2_variants.cpp)
flags=(--bind --no-entry -std=c++17 -O3 -DNDEBUG -DIS_64BIT -DTM_BROWSER -DNNUE_EMBEDDING_OFF -s MODULARIZE=1 -s EXPORT_ES6=1 -s ENVIRONMENT=web,worker,node -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=134217728 -s MAXIMUM_MEMORY=536870912 -s STACK_SIZE=8388608 "${sources[@]}")
em++ "${flags[@]}" -o "$root/public-engine/fairy-engine.mjs"
em++ "${flags[@]}" -pthread "-sPTHREAD_POOL_SIZE=Module['tmHelpers']||0" -sDEFAULT_PTHREAD_STACK_SIZE=8388608 -o "$root/public-engine/fairy-mt.mjs"
