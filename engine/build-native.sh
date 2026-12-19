#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/engine/Fairy-Stockfish-multimove/src"
src="$PWD"
build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT
sources=(thue_browser.cpp benchmark.cpp bitbase.cpp bitboard.cpp endgame.cpp evaluate.cpp material.cpp misc.cpp movegen.cpp movepick.cpp pawns.cpp position.cpp psqt.cpp search.cpp thread.cpp timeman.cpp tt.cpp uci.cpp ucioption.cpp tune.cpp syzygy/tbprobe.cpp nnue/evaluate_nnue.cpp nnue/features/half_ka_v2.cpp partner.cpp parser.cpp piece.cpp variant.cpp xboard.cpp nnue/features/half_ka_v2_variants.cpp)
cd "$build"
printf '%s\0' "${sources[@]/#/$src/}" | xargs -0 -P "${JOBS:-4}" -n 1 g++ -std=c++17 -O3 -DNDEBUG -DIS_64BIT -DTM_BROWSER -DNNUE_EMBEDDING_OFF -pthread -c
g++ -pthread ./*.o -o "$root/thue-native"
