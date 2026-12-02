// Trend rider, long only on cbBTC/USDC.
//
// Final version: dev +$35.31 on 1 trade, win rate 100%, max drawdown 1.94%.
// The dev window is a slow grinding uptrend (per-bar stdev ~7 bps, total
// +2.9% over 24h, largest pullback from a peak ~137 bps). A trade pays ~26 bps
// round trip, so entries must catch a real move, not noise. This bot buys the
// trend once it is established and holds it under a wide trailing stop.
//
// v1 was a pullback-reclaim rider: dev +$2.98 on 13 trades, win rate 28.6%.
// It overtraded the grind, buying dips that kept dipping. v2 dropped the dip
// requirement for a trend entry but kept a 150 bps trail and a 120 bps floor:
// dev +$7.44 on 5 trades — the trail exited on normal pullbacks. v3 widened
// the trail to 200 bps and the floor to 150 bps: the bot entered once near the
// low and held the whole uptrend. A 250 bps trail gives the identical dev
// result; 200 bps is kept because it protects gains sooner on a real reversal
// while still surviving the dev window's ~137 bps pullbacks.
//
// Entry, on a bar's close (filled at the next open):
//   - uptrend: close above the 60-bar SMA of closes.
//   - short trend above long: the 12-bar SMA above the 60-bar SMA.
//   - stake: full equity (one open position at most, so the whole cash balance).
//
// Exit, the whole position, on a bar's close:
//   - trailing stop: close 200 bps below the highest close since entry
//     (wide, because per-bar noise is tiny; only a genuine reversal exits).
//   - stop floor: position worth 150 bps under its cost (fees included).
//   - no take-profit cap: let the trend run to the end of the window; the
//     final sale at the last close captures it.
// A sell refused by the market (no bar, price past the slippage cap) is sent
// again on the next bar while its reason still holds, because the exit checks
// run on every bar while the position is held.
//
// Determinism: pure functions of the bars seen (SMA over raw closes, integer
// comparisons on the account the harness reports). No clock, no randomness, no
// files, no network. The same bars give the same orders, run after run.

import { BPS, runBars, type Bar, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const MAX_SLIPPAGE_BPS = 100;

/** Span of the short average (trend + momentum). */
const SHORT_BARS = 12;
/** Span of the long average that defines the uptrend. */
const TREND_BARS = 60;
/** Trailing stop: bps under the highest close since entry. */
const TRAIL_BPS = 200;
/** Stop floor: bps under the position's cost. */
const STOP_BPS = 150;

/** Closes seen so far, as numbers (raw price units, price_scale 5). */
const closes: number[] = [];
/** Highest close since the current position was entered; 0 while flat. */
let peakSinceEntry = 0;

function sma(values: number[], span: number): number | null {
  if (values.length < span) return null;
  let sum = 0;
  for (let i = values.length - span; i < values.length; i++) sum += values[i];
  return sum / span;
}

await runBars({
  onBatch(state: BarsState, batch: { bars: Bar[] }) {
    for (const bar of batch.bars) {
      if (bar.symbol === SYMBOL) closes.push(Number(bar.c));
    }
    if (state.warmingUp) return [];
    const close = state.close(SYMBOL);
    if (close === null) return [];
    const c = Number(close);

    const held = state.positions.get(SYMBOL);
    if (held !== undefined) {
      if (peakSinceEntry === 0 || c > peakSinceEntry) peakSinceEntry = c;
      const value = state.value(SYMBOL, held.qty);
      const trailHit = c * 10000 <= peakSinceEntry * (10000 - TRAIL_BPS);
      const stopHit = value * 10000n <= held.cost * BigInt(10000 - STOP_BPS);
      if (trailHit || stopHit) {
        peakSinceEntry = 0;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
      }
      return [];
    }

    peakSinceEntry = 0;
    if (closes.length < TREND_BARS) return [];
    const trend = sma(closes, TREND_BARS);
    const short = sma(closes, SHORT_BARS);
    if (trend === null || short === null) return [];
    if (c <= trend) return [];
    if (short <= trend) return [];

    const room = state.weightRoom(SYMBOL);
    let notional = state.equity < room ? state.equity : room;
    if (notional > state.cash) notional = state.cash;
    if (notional === 0n || notional < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput];
  },
});
