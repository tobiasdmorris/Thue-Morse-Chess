# Double-turn castling

Extract into the repository root with overwriting enabled. This version includes the multiplayer latency fix and the revised rules page. Back up any subsequent local edits before extracting. If you maintain a custom opening book, keep your own copy and regenerate it with the updated engine and your opening lines.

Run in PowerShell from the repository root. Check the staged diff before committing.

```powershell
npm test
node --test deploy/split.test.mjs
node tools/verify-browser.mjs
git add -- index.html pages/rules.html public-engine/reference.mjs public-engine/openings.json tools/reference.mjs tools/fixtures.mjs tools/verify-browser.mjs server.test.mjs engine/Fairy-Stockfish-multimove/src/position.cpp engine/Fairy-Stockfish-multimove/src/position.h
git diff --cached --stat
git commit -m "Forbid castling out of, through or into double-turn check"
git push origin main
```

The static build compiles the engine from source. The generated binaries and source archive in this package are for local use. Redeploy both Render services from the same commit. Refresh both browsers before starting a new game.

In Analysis, import examples/castle-mate.tpgn. The final move should be 4...exf3"# and the result should be 0-1. On your previous version that move was check because White could still castle.
