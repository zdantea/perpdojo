# PerpDojo — Submission texts (paste-ready, English)

## Project name
PerpDojo

## Tagline / one-liner
Train perps on live Solana prices. Prove it on-chain.

## Short description (for listing cards)
Paper-trade perpetuals against live Solana market prices with real leverage,
funding, and liquidation mechanics — then record every position on Solana so
your track record is verifiable by anyone.

## Full description

Most new perp traders learn what liquidation feels like by paying for the
lesson. PerpDojo makes the lesson free — and makes the resulting skill
provable.

PerpDojo is a perpetual-futures training ground for Solana. You trade SOL,
BTC, ETH, JUP, and BONK perpetuals against live prices streamed from Jupiter
(Solana-native pricing derived from on-chain liquidity), with the full
mechanics of a real perp DEX: isolated margin, leverage from 1–20x, taker
fees, hourly funding modeled from market momentum, liquidation prices,
margin ratios, and automatic liquidation when the mark price crosses your
line.

Risk is made visible before it bites. Your entry and liquidation prices are
drawn on the chart, every position shows its distance to liquidation, and a
"what-if" grid shows your PnL — or your liquidation — at ±5–30% moves. You
learn position sizing by seeing consequences, not by reading about them.

The wedge that makes PerpDojo a Solana product rather than a simulator:
every position can be recorded on-chain. The PerpDojo program (native Rust,
devnet) stores each position in a PDA with immutable entry terms, and
computes PnL on-chain at close with losses capped at collateral. The public
leaderboard reads straight from program accounts via `getProgramAccounts` —
no screenshots, no cherry-picked track records, no fake PnL. A trader's
history becomes a portable, auditable reputation that other products
(copy-trading, tournaments, prop-style evaluations) can build on.

What was built during the hackathon: the complete product — Rust program
(open/close position PDAs, on-chain PnL math, liquidation capping, 7/7
LiteSVM tests passing), React frontend with live price streaming, candlestick
charts, trade panel, position manager, what-if risk grid, wallet integration
(Phantom/Solflare), on-chain recording, and the public leaderboard.

Try it: https://zdantea.github.io/perpdojo/ — no wallet needed to trade;
connect a devnet wallet (free test SOL at faucet.solana.com) to record
positions on-chain.

## Links
- Live demo: https://zdantea.github.io/perpdojo/
- GitHub: https://github.com/zdantea/perpdojo
- Demo video (47s): https://github.com/zdantea/perpdojo/releases/tag/v1.0
- Program (devnet): HYrpKTuGuvxWHHCVFiyg2gGkHQLNbv3Ts965NrEk98s7
  https://explorer.solana.com/address/HYrpKTuGuvxWHHCVFiyg2gGkHQLNbv3Ts965NrEk98s7?cluster=devnet

## Tech stack
- Program: Rust (native, no Anchor), Solana devnet
- Frontend: Vite, React, TypeScript, Solana wallet-adapter
- Data: Jupiter Price API (live), CoinGecko (chart history)
- Tests: LiteSVM end-to-end program tests (tests/program-test.mjs)

## Judging notes (why this wins the "real product" test)
- Real user, real problem: new perp traders blow up learning leverage.
  PerpDojo is the flight simulator for perps.
- Working end-to-end: trade → liquidate/close → record on-chain → public
  leaderboard, all live in the demo.
- Why Solana: sub-cent fees make per-trade on-chain records practical;
  Jupiter gives Solana-native live pricing; wallet-native identity makes
  track records portable across apps.
- Standalone potential: tournaments, copy-trading discovery, and
  prop-firm-style evaluations on verified paper track records.

## Honest disclosures
- Prices submitted to the program are client-attested from the live feed;
  the program enforces immutable terms, owner-only closes, and exact PnL
  math. Roadmap: Pyth pull-oracle verification inside close_position on
  mainnet for fully trustless exit prices.
- The leaderboard is seeded with demo positions from the project wallet to
  illustrate the ledger mechanics.
- Funding rates are simulated from 24h momentum (labeled in the UI).
