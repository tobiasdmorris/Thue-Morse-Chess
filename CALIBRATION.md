# Fourteen levels including three beginner settings

The 11 previously validated levels occupy positions 4–14. Their search limits, selection settings and legal moves are unchanged. The slider starts at 4. Starting a game does not start a calibration.

## Beginner behaviour

- Levels 1 and 2 sample random legal moves. On double turns they plan both moves together, except when the first ends the game. They often pass up captures and consider another plan. Level 1 is more reluctant to capture.
- The sixth settings column gives the probability of rejecting an individual capture candidate. The bot tries up to eight candidates, ignores duplicate completed positions and keeps a legal fallback. It will capture when forced. A candidate that captures the king may be passed up, so a beginner can survive a tactical mistake. The setting is not the overall capture rate.
- Level 3 samples uniformly from distinct legal completed turns 98% of the time. On the remaining turns it uses a shallow search. Level 4 uses the same method with 90% random turns.
- All levels obey the same king safety, castling, promotion, en passant and draw rules. Level 14 keeps the original full search. The analysis board is independent of computer difficulty.

## Results

The download contains results/report.json and the game records for the new matchups. The older results come from the supplied 11-level validation table. Ten original matchups contribute 5,000 games. Scores give the stronger bot one point per win and half a point per draw. The intervals use the variance of colour-paired scores. A score of about 76% corresponds to a 200 Elo gap.

The site shows level numbers. Self-play provides relative strength estimates. Assigning Level 14 a value of 2800 is a convention. These figures do not predict a human rating or guarantee a beginner's win rate.

## Optional independent repeat

In PowerShell from the project root with Docker Desktop running Linux containers, use

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\calibrate.ps1 -Workers 6
```

The runner compares the settings of both opponents with tools/previous-validation.json and reuses the 10 unchanged matchups. The three new matchups play 250 colour-swapped pairs each with fresh seeds. Beginner games can last hundreds of moves. The 2,200-ply test limit affects the tournament only. Capped games are excluded. A repeat will vary because engine search and move selection can vary.

Run the same command to resume. Each finished game goes into fairy-tuning-beginners/validation.jsonl. A completed run writes fairy-tuning-beginners/report.json. A different engine or configuration requires a new output directory. To run a separate repeat, append -Directory fairy-tuning-beginners-second. The -Pilot option runs two pairs per matchup across all 14 levels in its own directory.

On Linux the equivalent commands require Node 22, bash and g++.

```sh
bash engine/build-native.sh
node tools/verify-browser.mjs ./thue-native
node tools/calibrate.mjs --workers 6
```

No deployment step copies a calibration file. The runner validates the installed profiles. Keep public-engine/profiles.mjs in Git and leave the local tournament directories untracked.
