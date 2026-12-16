# Native skill ladder: quick Thue–Morse tournament

The 20 distinct integer skills minimise squared deviation from an evenly spaced rating grid, with skill −20 and +20 fixed. The conventional-chess mapping in `search.cpp` is inverted and shifted by −150.5075 Elo to anchor skill +20 at 2800. This is a nominal mapping, not a measured variant rating. Production profiles retain 1,048,576 nodes and depth 20 (internal passes count), with no extra random blunders.

## Tournament method

96 games on the actual synchronous Linux browser-transport engine, using 32,768 search nodes per turn, depth 20, four concurrent workers, and the existing Thue–Morse rules and full-turn validation. All 19 adjacent pairs and five broad pairs (Levels 1, 5, 10, 15 and 18 against Level 20) played four games each, in two opening pairs with colours exchanged. Openings were selected from e4, d4, Nc3, Nf3. The native engine uses stochastic skill selection. Games were capped at 100 real plies (complete the turn); a cap is recorded as unresolved, not as a draw. 95 games reached a rules-defined result; one was capped. All planned moves were legal. The sample contained 3,407 real plies and 2,185 searches.

## Results

| Lower level | Higher level | Higher wins | Lower wins | Draws | Capped |
|---:|---:|---:|---:|---:|---:|
| 1 | 2 | 2 | 1 | 0 | 1 |
| 1 | 20 | 4 | 0 | 0 | 0 |
| 2 | 3 | 3 | 1 | 0 | 0 |
| 3 | 4 | 2 | 2 | 0 | 0 |
| 4 | 5 | 3 | 1 | 0 | 0 |
| 5 | 6 | 1 | 3 | 0 | 0 |
| 5 | 20 | 4 | 0 | 0 | 0 |
| 6 | 7 | 2 | 2 | 0 | 0 |
| 7 | 8 | 1 | 3 | 0 | 0 |
| 8 | 9 | 2 | 2 | 0 | 0 |
| 9 | 10 | 1 | 3 | 0 | 0 |
| 10 | 11 | 3 | 1 | 0 | 0 |
| 10 | 20 | 4 | 0 | 0 | 0 |
| 11 | 12 | 1 | 3 | 0 | 0 |
| 12 | 13 | 3 | 1 | 0 | 0 |
| 13 | 14 | 2 | 2 | 0 | 0 |
| 14 | 15 | 2 | 2 | 0 | 0 |
| 15 | 16 | 2 | 2 | 0 | 0 |
| 15 | 20 | 4 | 0 | 0 | 0 |
| 16 | 17 | 0 | 4 | 0 | 0 |
| 17 | 18 | 2 | 2 | 0 | 0 |
| 18 | 19 | 2 | 2 | 0 | 0 |
| 18 | 20 | 2 | 2 | 0 | 0 |
| 19 | 20 | 3 | 1 | 0 | 0 |

Adjacent levels: 37 higher-skill wins, 38 lower-skill wins, one unresolved (49.3% higher-skill score among completed games). Broad matches: 18 wins and 2 losses for Level 20. The native skill ladder therefore separates distant levels but this test does NOT verify monotonically increasing strength or ~129-Elo adjacent gaps. At 32,768 nodes, the higher skills may all be forced to pick before their intended search depths. Results cannot be extrapolated to the 1,048,576-node production budget. Only four games per pairing were run. Do not publish these as measured Elo ratings.

## Reproduce

`node tools/quick-tournament.mjs --binary /path/to/synchronous-browser-transport-harness --nodes 32768 --workers 4 --plies 100 --offset 0 --output round1.jsonl`

Repeat with `--offset 1 --output round2.jsonl`. The executable must expose the native tab-separated request/END_REQUEST transport implemented in `thue_browser.cpp`, not ordinary UCI. The output includes each game's real moves, settings, result and duration. Full-budget verification requires substantially more computation. The engine randomness is not seeded by the test harness, so results will differ.

## Regression tests

Native synchronous transport: 253 positions, 7,166 legal-move comparisons, 11 tactical regressions, a full-history double turn and all 20 selected skill levels passed. Node: 5 server/website tests passed. Actual WebAssembly compilation was not performed here; Docker will run the engine tests on the compiled artifact.
