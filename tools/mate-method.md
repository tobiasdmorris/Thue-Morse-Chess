# Bot error rates

All 14 presets target three decisions per complete turn. A bot can miss a mate, allow mate with multiple safe choices, or miss the only safe defence. Equivalent move orders count once. A position with a winning turn belongs to the first group. Forced losses are excluded from both defence groups. No centipawn loss estimate is used.

## Human targets

The primary sample is the existing Chess.com 10+0 table. The supplementary sample consists of 24,001 games from the beginning of the July through November 2026 [Lichess standard archives](https://database.lichess.org/). I used complete rated 600+0 games with numeric ratings for both players and excluded accounts tagged BOT. These are time slices and can overrepresent particular players and time zones.

I mapped each player using the supported median Lichess rapid to Chess.com rapid curve in the [Chess X-Ray converter](https://chessxray.com/elo-converter), interpolating between 25-point samples. This conversion is approximate. The supported range was 950 to 2225 on Lichess, with medians of 600 to 2211 on Chess.com. Ratings outside the range were excluded. Levels 1, 2 and 12–14 therefore use only direct observations.

Each converted opportunity carries one quarter of the weight of a direct observation. This is a modelling choice to reduce sensitivity to conversion error. Adjacent error rates that rise with rating are pooled by weighted opportunity count. The fit reduces corrections when evidence is sparse, particularly for unique defences and high-rated missed mates.

## Behaviour and tests

The engine checks the turn originally selected by the bot. A preset that misses too few mates can occasionally skip a winning turn only when another legal continuation keeps play going and avoids immediate mate. The alternative can still be positionally inferior. The analysis board bypasses these adjustments. Level 14 retains its original search budget but can now miss mate.

Run `node tools/fit-mate-turns.mjs` to print the fit. The report uses 6,500 baseline games. Successful ordinary defences are sampled at 10% and weighted by ten. Mate opportunities, sole defences and errors are counted in full. The projected rates describe these positions. Replaying the same positions checks implementation, while the 432 lower-level paired games test game outcomes.

For a fresh all-level tournament, build the native engine with `bash engine/build-native.sh` on Linux and run `node tools/verify-mate-order.mjs ./thue-native 24 6 1883191`. The numeric arguments give the number of colour-swapped pairs per matchup, workers and seed. This plays 624 games and can take considerable time at the highest levels. Capped games count against the stronger bot in the ordering check. Inspect the paired intervals before interpreting close results.

The lower-level report also includes 96 new games for Levels 3–4. The middle-level report includes 120 new games across Levels 8–11. Extra games were selected after viewing early results, so intervals are descriptive. The upper-level bounds assign every uncertain continuation to one side or the other on the archived paths. They depend on the original engine choices and seeds and cannot establish future win rates.
