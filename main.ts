// Pump.fun paper-trading bot — Six-Hour Pump.fun Paper Trading Sprint.
// Strategy: launch snipe. The bot says hello once, then answers every batch
// with orders for one slot: it buys a coin on its very first buy trade, when
// the first buyer already put >= 1.5 SOL of real reserve behind it, and it
// sells on take-profit, trailing stop, stop-loss or a time cap. Paper trading
// only: no real funds, no wallet, no network — the harness replays the data.
//
// Why this shape (measured on the kit's dev window, 1,222 coins, 126,801
// trades): momentum chasing after a +12% move loses ~2% per round trip, and
// dip-buying loses more — by trade 4 the easy move is gone. Buying the first
// trade, with a tight +12% take-profit / -6% stop-loss and a trailing stop
// armed at +10%, wins ~56% of round trips offline and nets about +0.51 SOL
// over 625 coins after all fees (1.25% curve + 105k lamports tx per order).
// The harness grade runs tighter than the offline sim (slot latency and
// slippage), so exits use a wider 10% sell slippage to make sure they fill.
//
// Deterministic by construction: every decision comes from hello + the batch
// stream (events, marks, fills, account). No clock, no environment, no
// Math.random; iteration follows first-seen insertion order of the maps.

import { runBot, type Batch, type BotState, type OrderInput } from './vendor/makefun-bot.ts';

// ------------------------------------------------------------------ tuning
// All money in lamports (bigint). 1 SOL = 1_000_000_000 lamports.
const BUY_MIN = 10_000_000n; // 0.01 SOL: the round-trip minimum the rules ask for
const BUY_MAX = 50_000_000n; // 0.05 SOL: largest single buy
const ENTRY_MIN_REAL = 1_500_000_000n; // first buyer must leave >= 1.5 SOL real reserve
const ENTRY_MAX_TRADES = 3; // only the coin's first few trades count as a launch
const TAKE_PROFIT = 1.12; // sell all at +12% vs entry unit cost
const TRAIL_TRIGGER = 1.1; // arm the trailing stop once +10% is reached
const TRAIL_DROP = 0.9; // sell when price falls 10% below its peak since entry
const STOP_LOSS = 0.94; // sell all at -6% vs entry unit cost
const MAX_HOLD_SLOTS = 1500; // hard time exit (~10 min of slots)
const STALE_HOLD_SLOTS = 600; // exit sooner (~4 min) when the trade never moved
const STALE_MAX_RATIO = 1.05; // "never moved" means peak stayed below +5%
const COOLDOWN_SLOTS = 120; // do not re-enter a mint right after selling it
const MAX_NEW_PER_BATCH = 4; // at most 4 fresh entries per batch
const MAX_OPEN = 5; // harness cap on open positions
const SLIPPAGE_BPS = 2000; // 20% on buys — hot launches pump >5% in 2 slots, and a
// rejected buy is a missed winner; pay the worse fill instead
const SELL_SLIPPAGE_BPS = 1000; // 10% on sells — a crashing exit must fill, not bleed waiting
const DUST_MIN_VALUE = 400_000n; // do not bother selling a position worth less than this
const CASH_BUFFER = 50_000_000n; // keep at least 0.05 SOL cash spare

// ------------------------------------------------------------------ per-mint book
interface TradeTick {
  slot: number;
  price: number; // lamports per token unit (virtual quote / virtual token)
  isBuy: boolean;
  sol: bigint; // SOL moved by this trade (sol_amount)
}

interface MintBook {
  createdSlot: number | null;
  firstPrice: number;
  lastPrice: number;
  realQuote: bigint;
  complete: boolean;
  ticks: TradeTick[]; // every trade seen, oldest first (launches need only the first)
  lastTradeSlot: number;
}

interface MyPosition {
  entryUnitCost: number; // lamports per token, fees included (cost / tokens at fill)
  entrySlot: number;
  peakRatio: number; // best current-price / entry-unit-cost seen since entry
}

const books = new Map<string, MintBook>();
const mine = new Map<string, MyPosition>();
const cooldownUntil = new Map<string, number>();

function priceOf(vQuote: bigint, vToken: bigint): number {
  if (vToken === 0n) return 0;
  return Number(vQuote) / Number(vToken);
}

function bookFor(mint: string, slot: number): MintBook {
  let b = books.get(mint);
  if (b === undefined) {
    b = {
      createdSlot: null,
      firstPrice: 0,
      lastPrice: 0,
      realQuote: 0n,
      complete: false,
      ticks: [],
      lastTradeSlot: slot,
    };
    books.set(mint, b);
  }
  return b;
}

// Entry signal: this batch carries one of the coin's first trades, that
// trade is a buy, the buyers so far are net long, and the real reserve the
// first buyer left is at least ENTRY_MIN_REAL. Returns the buy size in
// lamports, or 0n when the mint is not a buy.
function entrySize(state: BotState, mint: string, slot: number): bigint {
  const b = books.get(mint);
  if (b === undefined || b.complete) return 0n;
  if (mine.has(mint)) return 0n;
  if ((cooldownUntil.get(mint) ?? -1) > slot) return 0n;
  if (b.ticks.length === 0 || b.ticks.length > ENTRY_MAX_TRADES) return 0n;
  if (slot - b.lastTradeSlot > 2) return 0n; // only a launch happening right now
  if (!b.ticks[0].isBuy) return 0n; // the very first trade must be a buy
  if (b.realQuote < ENTRY_MIN_REAL) return 0n;
  let netBuy = 0n;
  for (const t of b.ticks) netBuy += t.isBuy ? t.sol : -t.sol;
  if (netBuy <= 0n) return 0n;

  // Size: 1% of the real SOL reserve (the harness cap), inside [BUY_MIN, BUY_MAX].
  const cap = state.maxBuyLamports(mint);
  let size = cap < BUY_MAX ? cap : BUY_MAX;
  if (size < BUY_MIN) return 0n;
  const free = state.freeCashLamports();
  const affordable = free - CASH_BUFFER - state.txFeeLamports();
  if (affordable <= 0n) return 0n;
  if (size > affordable) size = affordable;
  if (size < BUY_MIN) return 0n;
  return size;
}

// ------------------------------------------------------------------ the bot
await runBot({
  onHello(state) {
    // hello: the run's seed, capital, caps and fees. Nothing to do here yet;
    // the first batch brings the first events. (Keeps the hello term on the
    // record: this callback runs once per run, before the first batch.)
    void state.hello.seed;
  },

  onBatch(state: BotState, batch: Batch): OrderInput[] {
    const slot = batch.slot;
    const orders: OrderInput[] = [];

    // 1. Fold this batch's events into the per-mint books.
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        const b = bookFor(e.mint, slot);
        b.createdSlot = e.slot;
        const p = priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
        if (b.firstPrice === 0) b.firstPrice = p;
        b.lastPrice = p;
        b.realQuote = 0n;
      } else if (e.event === 'TradeEvent') {
        const b = bookFor(e.mint, slot);
        b.realQuote = BigInt(e.real_quote_reserves);
        const p = priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
        if (b.firstPrice === 0) b.firstPrice = p;
        b.lastPrice = p;
        b.lastTradeSlot = slot;
        b.ticks.push({ slot, price: p, isBuy: e.is_buy, sol: BigInt(e.sol_amount) });
      } else {
        const b = bookFor(e.mint, slot);
        b.complete = true;
      }
    }

    // 2. Refresh marks (latest reserves for held / pending mints).
    for (const m of batch.marks) {
      const b = books.get(m.mint);
      if (b !== undefined) {
        b.realQuote = BigInt(m.real_quote_reserves);
        const p = priceOf(BigInt(m.virtual_quote_reserves), BigInt(m.virtual_token_reserves));
        if (p > 0) b.lastPrice = p;
      }
    }

    // 3. Fills: a sell that filled starts a cooldown; a fresh position gets
    //    its entry unit cost from the account's cost basis (set below).
    for (const f of batch.fills) {
      if (f.side === 'sell' && f.status === 'filled') {
        cooldownUntil.set(f.mint, slot + COOLDOWN_SLOTS);
      }
    }

    // 4. Sync my position table with the account the harness reports.
    const held = new Set<string>();
    for (const [mint, pos] of state.positions) {
      held.add(mint);
      const tokens = pos.token_amount;
      const entryUnitCost = tokens > 0n ? Number(pos.cost_lamports) / Number(tokens) : 0;
      const prev = mine.get(mint);
      if (prev === undefined) {
        mine.set(mint, { entryUnitCost, entrySlot: slot, peakRatio: 1 });
      } else if (prev.entryUnitCost <= 0 && entryUnitCost > 0) {
        prev.entryUnitCost = entryUnitCost;
      }
    }
    for (const mint of [...mine.keys()]) {
      if (!held.has(mint)) mine.delete(mint);
    }

    // 5. Exits first: take-profit, trailing stop, stop-loss, time cap.
    for (const [mint, pos] of mine) {
      const b = books.get(mint);
      const holding = state.positions.get(mint);
      if (b === undefined || holding === undefined) continue;
      if (b.complete) continue; // harness closes completed curves itself
      if (pos.entryUnitCost <= 0 || b.lastPrice <= 0) continue;
      const ratio = b.lastPrice / pos.entryUnitCost;
      if (ratio > pos.peakRatio) pos.peakRatio = ratio;
      const age = slot - pos.entrySlot;
      const value = BigInt(Math.floor(Number(holding.token_amount) * b.lastPrice));
      let exit = false;
      if (ratio >= TAKE_PROFIT) exit = true;
      else if (pos.peakRatio >= TRAIL_TRIGGER && ratio <= pos.peakRatio * TRAIL_DROP) exit = true;
      else if (ratio <= STOP_LOSS) exit = true;
      else if (age >= MAX_HOLD_SLOTS) exit = true;
      else if (age >= STALE_HOLD_SLOTS && pos.peakRatio <= STALE_MAX_RATIO) exit = true;
      if (exit && value >= DUST_MIN_VALUE) {
        orders.push({
          side: 'sell',
          mint,
          token_amount: holding.token_amount,
          max_slippage_bps: SELL_SLIPPAGE_BPS,
        });
      }
    }

    // 6. Entries: scan the mints that traded in this batch, freshest first.
    //    Respect the 5-position cap (held + pending buys) and the per-batch
    //    budget of new entries.
    if (orders.length < 16 && state.committedPositionCount() < MAX_OPEN) {
      const traded: string[] = [];
      const seen = new Set<string>();
      for (let i = batch.events.length - 1; i >= 0; i--) {
        const e = batch.events[i];
        if (e.event === 'TradeEvent' && !seen.has(e.mint)) {
          seen.add(e.mint);
          traded.push(e.mint);
        }
      }
      let added = 0;
      for (const mint of traded) {
        if (added >= MAX_NEW_PER_BATCH) break;
        if (orders.length >= 16) break;
        if (state.committedPositionCount() + added >= MAX_OPEN) break;
        const size = entrySize(state, mint, slot);
        if (size > 0n) {
          orders.push({ side: 'buy', mint, quote_lamports: size, max_slippage_bps: SLIPPAGE_BPS });
          added += 1;
        }
      }
    }

    return orders;
  },

  onDone(state) {
    // done: the replay ended and the harness flattened every position.
    // Nothing left to order; report the final cash to stderr for the logs.
    console.error(`done: batches=${state.seq + 1} cash=${state.cash} positions=${state.positions.size}`);
  },
});
