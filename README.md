# Thue–Morse Chess — Fairy-Stockfish deployment

This separate deployment package uses the uploaded latest index(3).html and the previously distributed multiplayer server. The game-rule block and the full-turn C++ search source are unchanged. Computer play runs in a browser Web Worker; online multiplayer uses the authoritative JavaScript rules on the Node server. The 2800 anchor has depth 20, 1,048,576 nodes per turn, zero noise and zero blunder probability. Double turns use one plan and a 900 ms gap between plies.

## 1. Publish before calibration finishes

Keep the calibration project separate. In your existing website Git repository, create a branch, then extract this archive into the repository root (containing package.json). Preserve .git, any installed pieces directory, and all calibration files. Merge the provided .gitignore entries with any existing custom exclusions.

```powershell
git switch -c fairy-stockfish
# Extract the deployment archive into the repository root now.
git add index.html server.mjs server.test.mjs package.json render.yaml Dockerfile .dockerignore .gitignore README.md download-pieces.mjs engine tools public-engine engine-vectors.json
git commit -m "Integrate full-turn Fairy-Stockfish for browser deployment"
git push -u origin fairy-stockfish
```

In Render create a separate Web Service connected to your GitHub repository. Select the fairy-stockfish branch, Docker runtime, Free plan if available, blank Root Directory (if files are at repository root), Dockerfile Path `./Dockerfile`, blank Docker Command, and health check path `/health`. Enable auto-deploy. The Dockerfile compiles the WASM with a pinned Emscripten SDK image, checks deterministic native/WASM turn vectors, runs Node tests, and starts the site only if the build succeeds. Do not replace the production site until this works. After testing, merge to main and configure the service to deploy main. For an existing Node service, change the runtime to Docker and remove overridden start/build commands.

Render documentation: https://render.com/docs/docker and https://render.com/docs/web-services.

After a successful build, all 14 levels initially use provisional configurations, with the fixed maximum anchor. Validated high-strength levels replace presets as ratings are imported. If too few distinct weaker candidates remain, surplus provisional levels are omitted rather than duplicated. The website displays fixed numbered levels, not Elo ratings. Provisional settings are not measured 200-Elo intervals.

## 2. Test locally

With Docker Desktop running Linux containers, open PowerShell in the deployment repository:

```powershell
docker build -t thue-morse-chess .
docker run --rm -p 3100:10000 thue-morse-chess
```

Open http://localhost:3100. Alternatively, with Emscripten 3.1.74 activated in a compatible shell, run `npm run build:wasm`, `npm run test:wasm`, then `npm start`. The build script and Dockerfile package the corresponding source archive. Without compiled WASM, `npm start` still supports local and online multiplayer; computer mode is unavailable rather than silently using another engine. Node 20+ is required. No public native search endpoint is provided.

## 3. Publish calibrated levels (partial or complete)

The native executable and WASM have different file hashes. Keep the exact Windows stockfish.exe used by your current full-turn calibration. The deployment package uses the same native search source and a compatibility corpus, rather than ignoring binary identity. In the deployment repository, substitute the absolute path to your actual executable:

```powershell
node tools/engine-vectors.mjs native-proof "C:\path\to\Fairy-Stockfish-master\src\stockfish.exe"
```

This produces `native-build-proof.json` only if the native executable matches the reference vectors. It records the executable and corpus SHA-256 hashes. It does not edit your executable, native calibration checkpoint or ratings. Copy a complete snapshot of `fairy-levels-2800-d20-full-turn.json` from the experimental thue-morse-fairy-dev directory into the deployment root. This file is optional until you have results. If proof fails, do not edit the proof or disable verification. The same corpus must pass in the WASM build. A finite corpus provides evidence of compatibility, not a proof for every position.

```powershell
git add native-build-proof.json fairy-levels-2800-d20-full-turn.json
git commit -m "Publish validated Fairy-Stockfish profiles"
git push
```

Thereafter, replace only the ratings JSON and commit/push it if the calibration executable and vector corpus have not changed. The server accepts only matching binary identity, full-turn version, candidate settings, contiguous validated ladder and measured adjacent separation within ±50 Elo. The Docker compilation layer can be cached across profile updates. The original calibration continues independently. The 2800 rating is an arbitrary anchor, not a conventional chess rating.

## 4. Package and licence

- index.html: uploaded interface base, with worker scheduling, fixed level numbers and source link.
- server.mjs: original room handling plus static engine and profile routes.
- public-engine/fairy-worker.js and protocol.mjs: worker and protocol.
- engine/Fairy-Stockfish-master: corresponding modified engine source, GPLv3 or later. src/thue_morse.cpp is unchanged from the full-turn calibration update; src/thue_morse_web.cpp is a transport wrapper.
- engine/build-wasm.sh: pinned SDK build inputs and flags.
- engine-vectors.json and tools/: compatibility corpus, profile handling and tests.
- Dockerfile, render.yaml, .dockerignore and .gitignore: build/deployment configuration.

The generated fairy-engine.mjs loader and fairy-engine.wasm are compiled at build time and are not in this archive. The server serves corresponding engine source at /engine/source.tar.gz after a successful build. Keep the source, licence (engine/Fairy-Stockfish-master/Copying.txt), AUTHORS and download link. Piece artwork has separate licensing; the prior downloader and fallback behavior are retained. Rooms remain ephemeral and are lost on restarts/redeploys; use one service instance.

## 5. Verification and limitations

Seven Node multiplayer/profile tests passed. The native browser transport matched the native calibration executable on 136 deterministic turn vectors, including promotions, en passant, checkmate, castling, captures and single/double turns. Chromium playback passed with a mock Worker connected to the native transport: one request per double turn and restart cancellation. A full-budget opening-position test was too slow for the available test environment and is not included in the gate. Neither Emscripten nor Docker was installed in the development environment and downloads were blocked. Actual WASM compilation, browser module loading, the Windows executable proof and Render deployment remain untested. The Docker build refuses to proceed if the vectors differ. This is a build-ready package, not a precompiled or verified live deployment. No measured ratings are supplied or fabricated.
