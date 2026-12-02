# PerpDojo 🥋

**Train perps on live Solana prices. Prove it on-chain.**

PerpDojo is a perpetual-futures training ground: paper-trade SOL, BTC, ETH,
JUP, and BONK perpetuals against live market prices with real leverage,
funding, and liquidation mechanics — then record every position on Solana so
your track record is verifiable by anyone.

Built for the **Solana Perps & Prediction Markets** hackathon
(1–8 Dec 2026).

## Why

Most new perp traders learn liquidation the expensive way. PerpDojo makes the
lesson free:

- **Live market, fake money** — prices stream from Jupiter (Solana-native,
  derived from on-chain liquidity). Charts seed from CoinGecko history.
- **Real mechanics** — isolated margin, leverage 1–20x, taker fees, hourly
  funding modeled from momentum, liquidation prices, margin ratios, and
  automatic liquidation when the mark crosses your line.
- **Risk made visible** — entry/liquidation lines on the chart, distance-to-
  liquidation bars, and a "what if" grid showing your PnL (or liquidation)
  at ±5–30% moves before the market teaches you.
- **Verifiable reputation** — positions can be recorded on Solana devnet.
  Entry terms are immutable once written; PnL is computed *by the program*
  from recorded entry/exit prices with losses capped at collateral. The
  leaderboard reads straight from program accounts — no screenshots, no
  cherry-picked track records.

## How it works

```
Jupiter Price API ──► PerpDojo web app ──► PerpDojo program (Solana devnet)
 (live prices)        (paper trading)      (position ledger PDAs)
                            │                        │
                            └──── leaderboard ◄──────┘
                              getProgramAccounts
```

- **Program** (`program/`): native Rust, no Anchor. Two instructions:
  `open_position` creates a PDA `["position", owner, nonce]` storing market,
  side, leverage, entry price, size, and collateral; `close_position`
  computes PnL on-chain and marks the position closed/liquidated.
  Program ID (devnet): `HYrpKTuGuvxWHHCVFiyg2gGkHQLNbv3Ts965NrEk98s7`.
- **Frontend** (`app/`): Vite + React + TypeScript, Solana wallet-adapter
  (Phantom, Solflare). Works fully without a wallet; connecting one enables
  on-chain recording (needs a little devnet SOL from
  [faucet.solana.com](https://faucet.solana.com)).

Prices submitted to the program are client-attested from the live feed; the
program enforces immutable terms, owner-only closes, and exact PnL math.
That makes the ledger tamper-evident: you cannot edit history after the
fact, and every number on the leaderboard can be recomputed from chain data.

## Run it

```bash
# Frontend
cd app && npm install && npm run dev

# Program (requires Solana CLI)
cd program && cargo build-sbf
solana program deploy target/deploy/perpdojo.so \
  --program-id keys/program-keypair.json --url devnet
```

## Roadmap

- Mainnet deployment with Pyth pull-oracle price verification inside
  `close_position` (fully trustless exit prices).
- Copy-trading: follow verified dojo track records into real venues.
- Prediction-market sparring: binary outcome practice with the same
  on-chain ledger.
- Tournaments: weekly paper-trading brackets settled by the ledger.

## License

MIT
