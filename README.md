# Thue–Morse Chess — static site

Open `index.html` directly for local play. For an online site, upload `index.html`, `.nojekyll`, and (if generated) `ratings.json` to a static web host. No backend or build step is required. The site supports local two-player play and a computer opponent; it does not implement network multiplayer.

## Publish using GitHub Pages

1. Create a public GitHub repository and upload the files in this directory to its root.
2. Open Settings > Pages. Under Build and deployment, select Deploy from a branch, `main`, and `/ (root)`, then Save.
3. Use the published URL shown in Pages. To provide shared ratings, upload `ratings.json` after running the benchmark below.

## Calibrate

In the browser, select Run calibration; completed pairs persist in local storage, and results can be exported. Alternatively, with Node.js installed, run `node calibrate.mjs 50` from this directory. The number is the target total number of paired games per adjacent matchup (two games per pair; 400 games for 50 pairs). Results are saved after each pair and the same command resumes an interrupted run. Increase the target to add games. The benchmark uses the same variant-native engine and node budgets as rated play. It may take substantial compute time. If hosted beside the HTML file, `ratings.json` supplies a common baseline for new visitors; existing local calibrations take precedence.

Elo differences are calculated from smoothed head-to-head scores: `400 log10(p/(1-p))`, with `p = (score + 0.5)/(games + 1)`. Level 3 is assigned 1500, and adjacent differences are summed outward. Ratings are relative to this engine pool, not conventional chess ratings. The browser reports paired bootstrap intervals after ten or more pairs per matchup. These are approximate sampling intervals and do not quantify uncertainty in the arbitrary anchor, engine model, or opening distribution. Nonmonotonic estimates are retained. The target rating selector picks the nearest measured engine setting, not a continuous exact rating. Calibration uses randomized four-ply openings, paired colours, and a 160-ply draw cap; that cap does not apply to ordinary games.

Stockfish-assisted play uses the original external Stockfish 10 CDN and remains uncalibrated. The rated engine does not call Stockfish: it follows the actual Thue–Morse sequence and king-capture rules. No completed full calibration is bundled. A benchmark is necessary before an Elo estimate is available for every level.
