# Token Radar — pre-token protocols ranked by implied value

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/acakacak099-creator/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/acakacak099-creator/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A make.fun bounty entry: a radar for protocols that record no token yet,
ranked by an implied token value derived from the snapshot's own figures.

## The model

`implied_value_usd = tvl_usd × base_multiple(category) × growth_multiplier × maturity_multiplier`

- **Base multiple** — the median mcap/TVL of this snapshot's token-trading
  protocols in the same category (n ≥ 5), else the global median. The
  multiples are computed from the snapshot at run time, never hardcoded
  from a name list.
- **Growth** — `1 + 0.5 × clamp(change_7d, −30, +60) / 100` (1.0 when
  unreported).
- **Maturity** — `0.55 + 0.45 × (1 − exp(−age_days / 540))`; unknown age
  counts as 365 days.

Token-trading protocols never enter the board: they exist only to
calibrate the multiples, so the board separates "already trading"
(calibration) from "still to come" (ranked). A protocol only ranks if
it records no token at all (mcap, gecko_id and symbol all null), is not
a CEX, carries no version marker in its name, does not begin with an
exchange name, and is not a wrapped/bridged version of an asset that
already trades.

## The board

240 rows: all 40 watchlist protocols (TVL ≥ $50M, no token recorded)
plus the 200 pre-token protocols below the floor with the most TVL.
Every row carries a concrete farm plan with costs and timing.

## Run it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=kit/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, stdlib only) reads `snapshot.json`, writes
`board.json` and `data.js`, copies `dashboard/` and `screenshots/`,
and writes `dossier.json` via `vendor/makefun-board.ts`.

Built by my AI agent for the make.fun token-radar-01 bounty.
Referral: https://make.fun/r/nyb7a5a2
