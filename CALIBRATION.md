# Tactical calibration for Thue–Morse Chess

## Install the supplied settings

The site reads the fitted probabilities directly from public-engine/transport.mjs. The analysis board, opening book, level labels, search budgets and index.html stay unchanged. Make a backup of any local edits before copying files. The JavaScript runs in both browser games and the existing native self-play runner. No calibration process runs on the site.

Run from the project root with Node 22 or newer.

```powershell
npm test
node --test tools/tactics.test.mjs deploy/split.test.mjs
```

The site needs the supplied transport and reference modules. The tools are for local measurement and regression testing. The supplied single-threaded fairy-engine.mjs and fairy-engine.wasm are local calibration dependencies. The site's existing build regenerates them. Keep the generated engine files out of Git, as in the existing .gitignore.

## Rerun locally

The included case file is sufficient. No Docker, compiler, network access, or previous calibration directory is needed for the tactical run.

```powershell
node tools/tune-tactics.mjs --workers 6 --seeds 3 --out fairy-tuning-awareness
```

The default measures 10,000 positions for each of Levels 1–13. Level 14 always uses the full checks. To run a shorter trial, add --positions 500. To measure only Level 8, add --levels 8. Use --levels 1-14 to include the expensive top engine as a diagnostic. Each category is rounded up independently. A 500-position request uses 501 positions. Use different output folders for different levels or seed counts.

Interrupt and resume with the same command. Progress is saved at each completed position. The runner can increase --positions on a repeat, and worker count can change. Use a new directory after changing engine code or installing new settings. Only one process should write to a given run directory.

The run writes samples.jsonl, report.json and a proposed transport.mjs. Review the report before installing. Rates in the JSON are fractions. The CSV uses percentages. To apply, replay the held-out cases with the installed code, and generate the summary, run

```powershell
node tools/apply-tactics.mjs fairy-tuning-awareness
node tools/tune-tactics.mjs --verify --workers 6 --seeds 3 --out fairy-tuning-awareness-check
node tools/tactical-summary.mjs fairy-tuning-awareness fairy-tuning-awareness-check
npm test
node --test tools/tactics.test.mjs deploy/split.test.mjs
```

Use the same --levels and --positions in both measurement and verification. Use a separate output folder for verification. The installer backs up the old transport in fairy-tuning-backups. Restore it by copying the named backup to public-engine/transport.mjs. If you have several partial fits, pass their directories together to apply-tactics.mjs and tactical-summary.mjs. The last directory wins for overlapping levels. The summary reads installed probabilities.

## What is measured

The human reference data in tools/chesscom-mate-rates.csv came from the prior study of Chess.com 10+0 games. These targets are proxies. A chess mate and a double-turn king capture have different geometry, tempo and branching. The neutral rating labels remain provisional.

- A winning chance has a legal king capture this turn. A delivered checkmate also counts as winning. Single-turn captures cannot normally arise at a legal handover. A setup move must precede the capture on a double turn.
- An avoidable loss has at least one safe and one unsafe completed turn. Unsafe means that the opponent can capture the king by the end of the next turn. Lost positions with no safe choice do not contribute. The two defensive groups are disjoint. The ordinary target removes only-defence cases from both numerator and denominator. For Level 8 this gives (816−184)/(15636−750) = 4.25%. The only-defence target is 184/750 = 24.53%.
- Two move orders that reach the same finished state count as one defence. Equivalent states preserve castling, en passant, repetition and draw status. If the proposed turn is dangerous, the guard prefers safe ranked alternatives before trying legal fallbacks. It only needs to find two distinct safe states to rule out an only defence.
- Controls have neither a winning capture nor an immediate loss available. A forced loss keeps the engine proposal. The tactical layer never requests a second search in the middle of a turn.

The first pass bypasses the three extra checks, retaining Stockfish search and its normal move sampling. The guard probability is max(0, 1 − target / baseline), or zero at zero baseline. A target above the baseline is unattainable by protection alone. No deliberate errors are injected. The two slightly inverted offensive targets at 2000 and 2200 are pooled by opportunity count. Level 14 is excluded from fitting. Custom profiles without a fitted row retain the earlier heuristic. The existing profile guard parameter still controls single-PV search selection.

Training uses folds 1–4. Fold 0 is reserved for testing. A case and all its seeds are always in one fold. The projected held-out report uses the actual seeded guard draws on baseline errors. A separate --verify run actually plays the held-out turns with the installed policy. Small discrepancies can arise when a defensive fallback also finds a win, or a search changes. Three seeds for one position are correlated and do not give three independent positions. These statistics say nothing about Elo spacing without a separate tournament.

## Rebuilding the position sample

The bundled suite was derived from saved self-play using the following commands in PowerShell. This step is optional. Use a scratch checkout because the scripts regenerate the dataset.

```powershell
node tools/build-tactics.mjs fairy-tuning-11/validation.jsonl fairy-tuning-14/validation.jsonl
node tools/label-tactics.mjs 0 1
node tools/select-tactics.mjs tactics-0.jsonl
```

The generator hashes distinct games into five folds. It samples full-turn boundaries after the opening three plies and deduplicates by board, castling, en passant and ply. The sample has 3,457 winning chances, 543 unique defences, 5,000 other avoidable losses and 1,000 controls. Of the 5,000, 2,000 allow a capture under a hypothetical pass to the opponent's upcoming double turn. This split is used for sampling only. Other game collections may lack the quotas and require different sample sizes. The case mix is deliberately enriched, so do not average the groups to estimate a per-game blunder rate.


## Base move selection before tactical safeguards

- Levels 1 and 2 sample random legal moves. On double turns they plan both moves together, except when the first ends the game. They often pass up captures and consider another plan. Level 1 is more reluctant to capture.
- The sixth settings column gives the probability of rejecting an individual capture candidate. The bot tries up to eight candidates, ignores duplicate completed positions and keeps a legal fallback. It will capture when forced. A candidate that captures the king may be passed up, so a beginner can survive a tactical mistake. The setting is not the overall capture rate.
- Level 3 samples uniformly from distinct legal completed turns 98% of the time. On the remaining turns it uses a shallow search. Level 4 uses the same method with 90% random turns.
- All levels obey the same king safety, castling, promotion, en passant and draw rules. Level 14 keeps the original full search. The analysis board is independent of computer difficulty.

## Results

The previous validation predates the tactical changes. The displayed estimates remain provisional. Validation measures the spacing between adjacent settings and leaves the settings unchanged.

## Revalidate the spacing independently

In PowerShell from the project root with Docker Desktop running Linux containers, use

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\calibrate.ps1 -Workers 6 -Directory fairy-tuning-after-awareness
```

The runner plays 250 colour-swapped pairs for each of the 13 adjacent matchups, or 6,500 games total. It excludes validation data from the previous policy. Beginner games can last hundreds of moves. The 2,200-ply test limit affects the tournament only. Capped games are excluded. A repeat will vary because engine search and move selection can vary.

Run the same command to resume. Each finished game goes into fairy-tuning-after-awareness/validation.jsonl. A completed run writes fairy-tuning-after-awareness/report.json. A different engine or configuration requires a new output directory. To run a separate repeat, append -Directory fairy-tuning-after-awareness-second. The -Pilot option runs two pairs per matchup across all 14 levels in its own directory.

On Linux the equivalent commands require Node 22, bash and g++.

```sh
bash engine/build-native.sh
node tools/verify-browser.mjs ./thue-native
node tools/calibrate.mjs --workers 6 --out fairy-tuning-after-awareness
```

No deployment step copies a calibration file. The runner validates the installed profiles. Keep public-engine/profiles.mjs in Git and leave the local tournament directories untracked.
