# BTC race 24h Dec 1 — pullback-reclaim trend rider

Long-only cbBTC/USDC bot for `btc-race-24h-20261201-1800`.

## Strategy

Buy inside an uptrend after a real pullback has reclaimed, let the trend run
under a wide trailing stop. Entry needs three things on a bar's close: close
above the 60-bar SMA (uptrend), close above the 12-bar SMA (reclaim), and the
lowest close of the last 10 bars at least 30 bps below the highest close of
the last 20 bars (a dip happened recently). Stake is full equity. Exit the
whole position on a trailing stop 100 bps under the highest close since
entry, a stop floor 80 bps under cost, or a take-profit cap 250 bps over
cost.

## Files

- `main.ts` — the bot (Node 22, TypeScript, erasable syntax only).
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's SDK shim.
- `LICENSE` — MIT.

## Run

From the kit: `node cli/makefun.mjs grade-local --repo <this dir>` grades it on
the frozen 24h dev window (1,440 one-minute bars).
