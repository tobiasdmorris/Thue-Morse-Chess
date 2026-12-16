# Thue–Morse Chess — online multiplayer

All previous game modes and Elo calibration remain available. The new online mode uses a dependency-free Node.js server, which validates moves against the same game rules as the browser. No accounts or database are required for casual play.

## Run locally (Node.js 20 or newer)

Extract the ZIP and open PowerShell in the extracted directory:

```powershell
npm start
```

Open http://localhost:3000 in a browser. No npm install is required for local execution. To test locally, open the invitation in a separate browser or private window. The default port is 3000; the server respects the PORT environment variable.

## Publish for friends over the internet

GitHub Pages alone cannot run the multiplayer server. Use a Node.js web service instead. For example, on Render:

1. Upload the contents of this directory to the root of a GitHub repository.
2. In the Render dashboard, create a new Web Service and connect the repository (or create a Blueprint from the included render.yaml).
3. Select Node as the runtime, `npm install` as the build command, `npm start` as the start command and the free instance type, if available.
4. Deploy and open the provided HTTPS URL. Render supplies the PORT variable automatically.

See https://render.com/docs/web-services and https://render.com/docs/blueprint-spec. Use a single server instance: rooms are stored in its memory. The service may sleep or restart on free hosting; existing rooms will then be lost. The site is not deployed by this package.

## Create or join a game

Choose **Play a friend online**, select White, Black or Random, and click **Create private game**. Copy the invitation link and send it to your friend. They open the link and select **Join game**. The first guest to join receives the opposite colour. Moves synchronize automatically (polling approximately once per second). The board is oriented to each player. Undo and redo are disabled online; either player may resign. A player can reconnect on refreshing or reopening the invitation in the same tab while its session credential is retained. Room links are unlisted, not account-authenticated: anyone with the invitation can claim the vacant seat. Share only with the intended friend. Player credentials are separate from the invitation and stored in sessionStorage. Use HTTPS for internet play.

Rooms expire after 24 hours without requests, and are lost if the server restarts. There is no persistent game archive, chat, clock, ranked multiplayer or matchmaking. The server caps room count at 1000. This is intended for casual private games rather than a large public service. If you only need offline play, open index.html directly; online rooms require the server.

## Tests

`npm test` runs the server API integration test, covering room creation, guest authentication, turn order, stale moves, illegal moves, reconnecting, king capture and resignation. Browser end-to-end navigation was blocked in the development environment.

## Calibrate

Before deploying, run `node calibrate.mjs 100` locally. This runs 800 games (100 pairs per adjacent matchup, four matchups). Results are saved after each pair to ratings.json. Rerunning the same command resumes an interrupted benchmark; increasing the target extends it. Upload ratings.json alongside index.html and server.mjs. The public interface loads only these shared ratings; it has no calibration controls and ignores old local browser calibrations. Rated mode is unavailable if the file is missing, invalid or has no results for any matchup. Other modes remain available. Run the Node server even for local testing of published ratings. Do not run calibration as a hosting build or start command.

Elo differences are calculated from smoothed head-to-head scores: `400 log10(p/(1-p))`, with `p = (score + 0.5)/(games + 1)`. Level 3 is assigned 1500, and adjacent differences are summed outward. Ratings are relative to this engine pool, not conventional chess ratings. The browser reports paired bootstrap intervals after ten or more pairs per matchup. These are approximate sampling intervals and do not quantify uncertainty in the arbitrary anchor, engine model, or opening distribution. Nonmonotonic estimates are retained. The target rating selector picks the nearest measured engine setting, not a continuous exact rating. Calibration uses randomized four-ply openings, paired colours, and a 160-ply draw cap; that cap does not apply to ordinary games.

Stockfish-assisted play uses the original external Stockfish 10 CDN and remains uncalibrated. The rated engine does not call Stockfish: it follows the actual Thue–Morse sequence and king-capture rules. No completed full calibration is bundled. A benchmark is necessary before an Elo estimate is available for every level.
