# Analysis settings

Extract the update at the project root alongside package.json. The compiled engines are included for local testing. Run these commands from that directory.

```powershell
npm test
node --test deploy/split.test.mjs
node tools/verify-browser.mjs
npm start
```

Open http://localhost:3100/#analysis=b1c3 and expand Engine settings. By default, analysis uses three lines, eight seconds of engine time and a 32 MB hash table. Engine startup adds some latency. A search can finish early or run slightly over the selected time. For continuous analysis choose Unlimited with the search cap set to None. Stop retains the displayed lines. Start launches a fresh search.

## Hosting

On the Render static frontend, add both response headers for all paths. The Node preview already sets these locally.

| Path | Header | Value |
| --- | --- | --- |
| /* | Cross-Origin-Opener-Policy | same-origin |
| /* | Cross-Origin-Embedder-Policy | require-corp |

The multiplayer API settings stay unchanged. The static build still runs bash deploy/build-static.sh and now compiles two engines. The .gitignore file excludes generated binaries. Commit the new opening data and generator alongside the source changes. Review git status first.

```powershell
git add .gitignore ANALYSIS.md index.html server.mjs server.test.mjs pages/engine.html
git add deploy/static.mjs deploy/split.test.mjs deploy/build-static.sh engine/build-wasm.sh
git add engine/Fairy-Stockfish-multimove/src/thread.cpp engine/Fairy-Stockfish-multimove/src/thue_browser.cpp
git add public-engine/fairy-worker.js public-engine/transport.mjs public-engine/openings.json
git add tools/build-openings.mjs tools/opening-lines.txt tools/verify-browser.mjs
git diff --cached --stat
```

After deployment, check window.crossOriginIsolated in the browser console. It should return true. The site falls back to one thread when shared memory is unavailable. The safe label uses half the logical processors reported by the browser, rounded down, with a minimum of one and maximum of four. It is a responsiveness heuristic. Memory controls the hash table alone. Total memory is higher, especially with more threads.

## Extending the opening database

Add one line per variation to tools/opening-lines.txt in UCI coordinate notation. For example, the following line starts with White's Nc3 and includes both moves of Black's reply.

```
b1c3 d7d5 c7c6
```

Use a version of the compiled engine matching your source. To rebuild the included database, run

```powershell
node tools/build-openings.mjs tools/opening-lines.txt 131072
npm test
```

For deeper previews, replace 131072 with 1048576. Rebuilds are offline. Commit tools/opening-lines.txt and public-engine/openings.json together. The generator includes the initial position, every first move and each prefix of your variations. Supply games from the normal start and stop before a game-ending move. Custom setups bypass the book. Exact histories distinguish the turn sequence and draw rights. The preview shortens the wait for initial lines while a fresh search runs. It does not seed the search tree or change bot play.

## NNUE

Classical evaluation is active. This fork has no supplied Thue–Morse network. To experiment, train or obtain a network compatible with the architecture and features of this Fairy-Stockfish fork. The variant uses COMMONER for the capturable king. Check the feature mapping in variant.h and nnue/features, and validate the network against positions from single and double turns. A conventional chess network file renamed to match the variant gives no assurance of usable evaluations.

To integrate a compatible network, give it a name such as thuemorse-v1.nnue. The variant filter in evaluate.cpp accepts prefixes thuemorse and thue-morse. Package the file in both Emscripten builds using --embed-file or load it into the worker's virtual filesystem before configuring analysis. For example, if the weights are in the engine directory, add this argument pair to the flags array in engine/build-wasm.sh.

```bash
--embed-file "$root/engine/thuemorse-v1.nnue@/thuemorse-v1.nnue"
```

In thue_browser.cpp include evaluate.h and, inside configureAnalysis after initialize(), set the network options for the analysis worker. The following is an integration example for when weights are available.

```cpp
const std::string file = "/thuemorse-v1.nnue";
Options["EvalFile"] = file;
Options["Use NNUE"] = std::string("true");
if (!Eval::useNNUE || Eval::eval_file_loaded != file) {
    Options["Use NNUE"] = std::string("false");
    return false;
}
```

Leave initialize() on classical evaluation for gameplay and keep workers separate. Rebuild both engines and verify the network against held-out games before deploying. Embedding weights increases the initial download. For production, consider a separate analysis-only build or lazy loading and check the network's redistribution licence.

## References

- https://render.com/docs/static-site-headers
- https://emscripten.org/docs/porting/pthreads.html
- https://fairy-stockfish.github.io/about-nnue/
