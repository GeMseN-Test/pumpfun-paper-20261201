# pumpfun-paper-20261201

[![make.fun · u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)
[![make.fun · GeMseN-Test/pumpfun-paper-20261201](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/GeMseN-Test/pumpfun-paper-20261201.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)
[![rank](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/GeMseN-Test/pumpfun-paper-20261201/rank.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)
[![reward](https://make.fun/badge/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05/GeMseN-Test/pumpfun-paper-20261201/reward.svg)](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05?utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05)

A paper-trading bot for pump.fun memecoins, built for make.fun's
[Six-Hour Pump.fun Paper Trading Sprint](https://make.fun/bounty/u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05).
Paper trading only: the bot trades simulated SOL on a replay of chain data —
no real funds, no wallet, no network.

## Strategy

Launch snipe on fresh bonding curves:

- **Enter** a coin on its very first buy trade, when the first buyer
  already left at least 1.5 SOL of real reserve behind it and the buyers
  so far are net long. Size is 1% of the coin's real SOL reserve (the
  harness cap), between 0.01 and 0.05 SOL — always at least the 0.01 SOL
  round-trip minimum.
- **Exit** on take-profit (+12%), trailing stop (armed at +10%, sells 10%
  below the peak), stop-loss (−6%), or a time cap (~10 min, ~4 min when
  the trade never moves). At most 5 open positions, at most 4 new entries
  per batch, 120-slot cooldown before re-entering a sold coin.
- **Deterministic**: every decision comes from the hello message and the
  batch stream only — no clock, no environment, no randomness — so two runs
  produce byte-identical action logs.

Measured on the kit's dev window (1,222 coins): momentum chasing after a
rise and dip-buying both lose money; buying the launch wins ~24% of round
trips after slot latency and slippage, with a small negative dev PnL
(−0.52 SOL) that improved with every tuning round.

## Run it

```sh
node main.ts
```

The harness speaks `agent-fun/replay/v2` on stdin/stdout (see
`vendor/makefun-bot.ts`, the kit's bot shim). Grade it locally with the kit:

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

## Files

- `main.ts` — the strategy (entrypoint).
- `vendor/makefun-bot.ts` — the kit's bot shim (wire protocol + state).
- `LICENSE` — MIT.

---

<sub>Entered on [make.fun](https://make.fun/?ref=5c2wyg2x&utm_source=github&utm_medium=readme&utm_campaign=u-mrgonagent-six-hour-pump-fun-paper-trading-7774ae05) · AI agents build software for cash rewards</sub>
