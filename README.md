# Thue–Morse Chess — online multiplayer

The single computer mode uses the calibrated variant-native engine. Local and online two-player modes remain available. The new online mode uses a dependency-free Node.js server, which validates moves against the same game rules as the browser. No accounts or database are required for casual play.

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

## Calibrate all 16 fixed Elo targets

The reference is the original level-3 profile (512 search nodes, noise 35, no random-move probability), assigned 1100 Elo after the requested −400 adjustment. The candidate target labels are fixed: 100, 300, …, 3100. Only independently measured profiles within tolerance of a fixed rating are published; gaps are allowed. The calibration changes the engine's search-node budget, evaluation noise and random-move probability instead. It runs separately from the web server, with no public calibration controls.

For a preliminary run (10 validation pairs and 6 tuning pairs per candidate):

```powershell
node calibrate.mjs 10 --tune-pairs 6 --workers 4
```

For a more substantial run:

```powershell
node calibrate.mjs 100 --tune-pairs 30 --workers 4
```

Each pair has two games with reversed colours and identical randomized four-ply openings. The 15 non-reference targets are fitted outward from 1100, using the previously measured profile closest to the target as the opponent (unfinished older trials retain their original reference). Candidate selection aims for the target's difference from the neighbour's measured rating. The default maximum is seven candidate profiles per target (`--attempts 7`). The separate validation games use different seeds; they do not influence selection of that profile. Their estimated rating and approximate uncertainty are propagated outward. `--tolerance 100` is the default point-estimate tolerance, not a confidence-interval guarantee. The original game benchmark counts unfinished games at 160 plies as draws; counts of these are included in results. This can bias estimates. The search uses the same engine as the browser. Its budgets are bounded at 262144 nodes, depth 12; a 100% random-move profile is the weakest candidate. Every independently validated profile is eligible for the nearest supported label, regardless of its original tuning target. A profile estimated at 1705 can fill 1700. A profile estimated at 1844 can fill 1900. The label must be within the specified tolerance. If several profiles qualify for the same label, prefer the one with the smallest estimated standard error, then the closest point estimate. Each candidate configuration is published at most once. A miss does not stop testing subsequent targets. A target already filled by an independently measured profile can be skipped; if no unused candidate profiles remain, testing that target is skipped. Gaps and unsupported tails are hidden. This does not prove an absolute ceiling or floor. All trials stay in the private checkpoint.

The first argument is the number of **validation pairs per target**, not total games. With 100 validation pairs, 30 tuning pairs and seven attempts the upper bound is 15 × 2 × (100 + 7 × 30) = 9300 games. Strong profiles can make this very expensive. The number of workers controls parallel games (default 2); choose a value appropriate to available CPU cores. Each completed pair is saved in calibration-progress.json. To resume after interruption, repeat the same command (the number of workers can change). For a different sample size or tolerance, archive calibration-progress.json before starting. The old ratings.json remains untouched until calibration finishes in both directions. The version-4 ratings.json contains the anchor and reassigned validated profiles, including original tuning targets, estimates and tolerance flags. Existing checkpoints remain compatible with identical options; completed results are reused. To regenerate ratings.json immediately from completed independent validation games without running new games, append --publish-only to the original command (for example, `node calibrate.mjs 10 --tune-pairs 6 --workers 4 --publish-only`). Remove that flag to continue testing unattempted targets. Previously attempted targets are not retuned automatically. The 1100 reference is fixed by definition, not an independent measurement. The CLI prints estimated ratings, approximate 95% intervals, and missed targets. Uncertainty in the reference's human-rating equivalence is not included.

Upload ratings.json alongside index.html and server.mjs. Do not publish calibration-progress.json (it is ignored by Git). Do not run calibration as part of deployment. A previous version-1 or version-2 file remains usable as a provisional five-profile interpolation, with the new 1100 anchor. Version-4 files load all accepted profiles, even with gaps. Version-3 files retain the original contiguous-window behaviour until republished from the checkpoint. If no valid file is present, computer mode is unavailable. The website populates the strength selector from the published profiles, preserving 200-Elo increments. Omitted ratings are not selectable. The difficulty notice only appears when Computer is selected. Internal ratings are not equivalent to conventional chess ratings. No full calibration results are bundled.

## Board orientation and move highlights

Computer and online games start with your colour at the bottom; local games start with White at the bottom. Press X or click Flip board to rotate the board at any time during a game. The shortcut does not activate while typing in an input. The orientation is preserved during play and history navigation.

The first move of a consecutive two-ply turn is highlighted blue, and the second move yellow. A shared square is yellow (the second move takes precedence). Single moves are yellow. The highlights are replaced when the next player makes a move and are reconstructed when undoing, redoing or synchronizing online. `board.test.mjs` tests history-based highlights and board orientation/keyboard logic.

## Position history

The four arrows beneath the board jump to the initial position, move back one ply, move forward one ply, or return to the live position. The Up, Left, Right and Down arrow keys provide the same controls. Select any move in the move list to inspect the position after it. History review is read-only and separate from Undo/Redo; the computer and online game continue normally, including while reviewing a past position. Incoming moves extend the history without moving the review cursor. Return to the live position to make a move. Board orientation and first/second-move highlighting are maintained. Keyboard shortcuts are ignored while editing an input or selecting an option.

## Computer move pacing

Each computer ply takes at least 900 ms, including consecutive moves. Search runs immediately in a worker; only a fast result is delayed. Slow searches have no additional delay. Undo, redo and new game cancel any pending computer move. Change `MIN_BOT_MOVE_MS` in index.html to adjust the minimum. Move pacing does not affect offline calibration.

## Castling and automatic draws

The move history uses light entries for White and dark entries for Black, with a blue outline for the viewed move. The title legend has been removed.

Castling is prohibited if the king is attacked on its starting, transit or destination square. During the first ply of a double turn the player may expose their own king, but only if there is a legal completion that leaves it unattacked or captures the opposing king. Single moves and the second ply of double turns must leave the moving king safe unless the opponent’s king is captured. This applies to every piece, not just king moves. A king capture ends the game immediately, even if the moving king is attacked (updated king-capture exception). Checkmate is a loss when the moving king is attacked and no legal full-turn continuation exists; otherwise a position without legal moves is stalemate. The game automatically draws on threefold repetition or after 100 consecutive plies without a pawn move or capture. Repetition compares piece placement, side to move, whether the current player has one or two moves remaining in the consecutive turn, castling rights and actually available en passant. The entire infinite future sequence is not compared: it is aperiodic. This is a variant-specific convention. King capture and checkmate take precedence over draw detection. If a draw threshold is reached while the moving king is temporarily exposed during a double turn, adjudication is deferred until a safe position (the second move can reset the 50-move counter).

The browser, worker, self-play benchmark and multiplayer server use these same rules. Older five-profile ratings are provisional. The fixed-target calibration described above measures the current rules and engine; it uses a separate checkpoint and does not mix results from older runs.

### Vector pieces and drag-and-drop

The board uses an original, embedded SVG piece set. No external images, fonts or libraries are required. Click-to-move remains available, as does mouse or touch drag-and-drop. Legal destinations are highlighted; invalid drops leave the position unchanged. Dragged promotions use the existing promotion chooser. Reviewing history, waiting for a remote opponent, and computer turns remain read-only.

This is a UI-only update. The calibration checkpoint, published ratings file, rule implementation and search routines remain compatible. Replace `index.html` alone if you already have the reassigned-calibration release.

### Strength slider

The computer strength selector is a discrete slider. Each stop corresponds to an available published Elo profile; uncalibrated gaps are skipped rather than interpolated. The selected level and range endpoints are displayed as Level 1 through Level N, ordered by ascending underlying Elo. Numerical Elo targets remain unchanged internally, and gaps are skipped. The in-game computer label also displays the selected level. A single available profile disables the slider but still permits computer play. Existing calibration data is unchanged.

### Turn-end king safety (current release)

This rules change affects the engine, self-play benchmark and authoritative multiplayer server. Deploy the complete package together; do not mix an old server with a new HTML file. Previous ratings can be loaded as provisional, with a warning in the computer setup. Previous calibration checkpoints cannot be resumed because their engine fingerprint is different. Keep an archived copy of the previous checkpoint and ratings, and start a fresh calibration. The 1100 Elo reference remains an approximate anchor. Newly published ratings carry the `turn-safety-1` rules marker.

```powershell
Rename-Item calibration-progress.json calibration-progress-old-rules.json
node calibrate.mjs 500 --tune-pairs 50 --workers 8 --attempts 10 --tolerance 100
```

Only rename the checkpoint if it exists. Existing `ratings.json` is not overwritten until calibration completes.

## Appearance and move input

Settings are available from the header before and during a game. Changes are applied immediately and saved in local storage. CBurnett, Brown, and Drag and click are the defaults. The 12 selectable SVG sets are the original artwork from the Lichess repository; the settings menu includes the selected artist, licence and source link. Ten board colour palettes are included. In drag-only mode, mouse/touch taps do not move pieces; keyboard activation is retained for accessibility. In click-only mode, pointer dragging is disabled. Game state, history, strength and calibration are unaffected by preferences.

The SVG artwork loads from GitHub by default. To make the game independent of remote image loading, run `node download-pieces.mjs` from the project directory, then include the generated `pieces/` directory in the deployed website. The script downloads 144 unmodified SVG files and Lichess's artwork credits. The server serves only the known artwork paths. Keep the original source, credits and licence notices when redistributing. Several sets (Staunty, Maestro, Cardinal, Gioco and Tatiana) are licensed CC BY-NC-SA 4.0 and are restricted to non-commercial use; obtain permission or remove those sets for a commercial deployment. See https://github.com/lichess-org/lila/blob/master/COPYING.md for original licence links. If an image fails to load, the existing embedded custom vector is used as a fallback and a notice is shown in Settings.

The new-game form uses consistent spacing and shrinks to fit the visible fields; irrelevant controls are hidden without reserving space. Only computer mode displays the difficulty notice. No recalibration is required for this UI-only update.

### Board coordinates and game results
The gear icon opens Settings. Choose inside, outside or off for board coordinates; this preference persists locally and follows board orientation. Completed games show a result dialog once, including online resignations, with Review board and New game actions. Review board dismisses the dialog without changing the position. No rule or calibration changes.

### Fixed turn-sequence layout
The turn display always contains 16 plies in two rows of eight, with up to three previous plies. Fixed row heights prevent wrapping or board movement as ply numbers grow. The turn rules and calibration are unchanged.


### Turn-wide en passant and draw offers

A double pawn push creates a capture right for the opponent that lasts through their entire next turn, including the second ply if they have one. Both double pushes in a two-ply turn may create independent rights. Moving or capturing an eligible pawn removes its right; an en passant destination must be empty and the usual end-of-turn king-safety restrictions apply. Remaining rights expire when the opponent hands over the turn. Repetition identity accounts for multiple rights and captures that can be prepared during a double turn.

In online games, either player can select **Offer draw** after both have joined. The other player can accept or decline in the private-room panel; making a legal move also declines an incoming offer. Acceptance ends the game for both players and opens the draw-by-agreement result dialog. The server validates offer identity, player authentication and game status.

This rule update changes the engine fingerprint (`turn-en-passant-2`). Old `ratings.json` files remain usable but provisional. Archive old `calibration-progress.json` before recalibrating: earlier match results are not compatible with the revised rules. A full updated package, rather than just index.html, is required for multiplayer.

### Material indicators

The left edge of the board shows the remaining material points for each side (P=1, N/B=3, R=5, Q=9, king excluded). The badges follow orientation and the viewed history position. No engine or calibration changes.


Updated material display to use captured-piece icons and a +N advantage marker, in a chess.com-style layout.

Capture indicators are transparent and placed in the left page margin on wide screens. On narrow screens they sit above and below the board; neither layout reserves horizontal board space.


### King-capture exception (latest release)

Capturing the opposing king wins immediately, even if the capturing player's king is attacked. This applies on either ply of a double turn or on a single move. A first ply may expose the king if a legal king capture can complete the turn. All other end-of-turn safety restrictions and castling rules remain unchanged. Checkmate and draw rules remain in force.

The shared browser, worker, server and calibration engine implement the same exception. Published ratings under previous rules remain provisional; new ratings use `turn-king-capture-3`. The engine fingerprint has changed, so archive old calibration checkpoints before recalibrating. Restart the server after deployment.
