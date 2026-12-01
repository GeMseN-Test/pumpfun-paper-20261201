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

Early-flow momentum + volume-surge scalp on fresh bonding curves:

- **Enter** a young coin only after real buying flow confirms the move:
  price up ≥ 12% over the last 8 trades, at least 4 of the last 6 trades
  buys, net buy flow ≥ 0.5 SOL, real SOL reserve between 1.5 and 80 SOL.
- **Size** each buy at 1% of the coin's real SOL reserve (the harness cap),
  between 0.02 and 0.50 SOL — always above the 0.01 SOL round-trip minimum.
- **Exit** on take-profit (+30%), trailing stop (armed at +15%, sells 12%
  below the peak), stop-loss (−15%), or a time cap (~10 min, ~4 min when
  the trade never moves). At most 5 open positions, at most 2 new entries
  per batch, 120-slot cooldown before re-entering a sold coin.
- **Deterministic**: every decision comes from the hello message and the
  batch stream only — no clock, no environment, no randomness — so two runs
  produce byte-identical action logs.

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
