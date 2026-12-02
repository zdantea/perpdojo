import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Connection } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import Chart from "./components/Chart";
import TradePanel from "./components/TradePanel";
import Positions from "./components/Positions";
import Leaderboard from "./components/Leaderboard";
import { DEVNET_RPC, FAUCET_URL, MARKETS, STARTING_BALANCE, marketById } from "./config";
import {
  applyTick,
  fetchHistory,
  fetchPrices,
  type Candle,
  type PriceMap,
} from "./prices";
import {
  closeFee,
  fmtPct,
  fmtPrice,
  fmtUsd,
  fundingCharge,
  fundingRatePerHour,
  isLiquidatable,
  liquidationPrice,
  netPnlAt,
  openFee,
  pnlAt,
  type LocalPosition,
  type Side,
} from "./perp";
import {
  buildCloseIx,
  buildOpenIx,
  fetchLedger,
  positionPda,
  sendIx,
  type OnchainPosition,
} from "./program";

const LS_KEY = "perpdojo-state-v1";

interface Persisted {
  balance: number;
  positions: LocalPosition[];
  nextId: number;
}

function loadState(): Persisted {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return JSON.parse(raw) as Persisted;
  } catch {
    /* fresh start */
  }
  return { balance: STARTING_BALANCE, positions: [], nextId: 1 };
}

export default function App() {
  const wallet = useWallet();
  const conn = useMemo(() => new Connection(DEVNET_RPC, "confirmed"), []);
  const [marketId, setMarketId] = useState(0);
  const [prices, setPrices] = useState<PriceMap>({});
  const [candles, setCandles] = useState<Record<number, Candle[]>>({});
  const [state, setState] = useState<Persisted>(loadState);
  const [ledger, setLedger] = useState<OnchainPosition[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [devnetSol, setDevnetSol] = useState<number | null>(null);
  const lastFundingAt = useRef(Date.now());
  const market = marketById(marketId);
  const tick = prices[marketId];

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 6000);
  }, []);

  useEffect(() => {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  }, [state]);

  // Price polling + candle updates + funding accrual + liquidation checks.
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const next = await fetchPrices();
        if (!alive) return;
        setPrices(next);
        setCandles((prev) => {
          const out = { ...prev };
          for (const m of MARKETS) {
            const t = next[m.id];
            if (t && out[m.id]) out[m.id] = applyTick(out[m.id], t.price);
          }
          return out;
        });
        const now = Date.now();
        const hours = (now - lastFundingAt.current) / 3_600_000;
        lastFundingAt.current = now;
        setState((s) => {
          let changed = false;
          const positions = s.positions.map((pos) => {
            if (pos.status !== "open") return pos;
            const t = next[pos.marketId];
            if (!t) return pos;
            const charge = fundingCharge(pos, fundingRatePerHour(t.change24h), hours);
            let p = { ...pos, fundingPaid: pos.fundingPaid + charge };
            if (isLiquidatable(p, t.price)) {
              p = {
                ...p,
                status: "liquidated" as const,
                exitPrice: liquidationPrice(p),
                realizedPnl: -p.collateralUsd,
                closedAt: now,
              };
              changed = true;
              showToast(
                `${marketById(p.marketId).symbol}-PERP ${p.side} liquidated at ${fmtPrice(p.exitPrice ?? 0, marketById(p.marketId).decimals)}`
              );
            } else if (charge !== 0) {
              changed = true;
            }
            return p;
          });
          return changed ? { ...s, positions } : s;
        });
      } catch {
        /* transient API failure: keep last prices */
      }
    };
    poll();
    const iv = window.setInterval(poll, 2000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [showToast]);

  useEffect(() => {
    // Stagger history seeds to stay under CoinGecko's free rate limit.
    MARKETS.forEach((m, i) => {
      window.setTimeout(() => {
        fetchHistory(m.geckoId)
          .then((c) => setCandles((prev) => ({ ...prev, [m.id]: c })))
          .catch(() => {
            setCandles((prev) => ({ ...prev, [m.id]: prev[m.id] ?? [] }));
          });
      }, i * 1600);
    });
  }, []);

  const refreshLedger = useCallback(async () => {
    setLedgerLoading(true);
    try {
      setLedger(await fetchLedger(conn));
    } catch {
      showToast("Could not load the on-chain ledger (devnet RPC busy).");
    } finally {
      setLedgerLoading(false);
    }
  }, [conn, showToast]);

  useEffect(() => {
    refreshLedger();
  }, [refreshLedger]);

  useEffect(() => {
    if (!wallet.publicKey) {
      setDevnetSol(null);
      return;
    }
    conn
      .getBalance(wallet.publicKey)
      .then((lamports) => setDevnetSol(lamports / 1e9))
      .catch(() => setDevnetSol(null));
  }, [wallet.publicKey, conn, ledger]);

  const equity = useMemo(() => {
    let eq = state.balance;
    for (const pos of state.positions) {
      if (pos.status === "open") {
        eq += pos.collateralUsd + netPnlAt(pos, prices[pos.marketId]?.price ?? pos.entryPrice);
      }
    }
    return eq;
  }, [state, prices]);

  const recordOpen = useCallback(
    async (pos: LocalPosition) => {
      if (!wallet.publicKey || !wallet.signTransaction) return;
      try {
        setBusyId(pos.id);
        const ix = buildOpenIx(wallet.publicKey, pos);
        const sig = await sendIx(conn, ix, wallet.publicKey, wallet.signTransaction);
        const pda = positionPda(wallet.publicKey, pos.id).toBase58();
        setState((s) => ({
          ...s,
          positions: s.positions.map((p) =>
            p.id === pos.id ? { ...p, onchainPda: pda, openTx: sig } : p
          ),
        }));
        showToast("Position recorded on-chain (devnet).");
        refreshLedger();
      } catch (e) {
        showToast(
          `On-chain recording failed: ${e instanceof Error ? e.message.slice(0, 120) : "unknown error"}`
        );
      } finally {
        setBusyId(null);
      }
    },
    [wallet, conn, refreshLedger, showToast]
  );

  const recordClose = useCallback(
    async (pos: LocalPosition) => {
      if (!wallet.publicKey || !wallet.signTransaction || !pos.exitPrice) return;
      try {
        setBusyId(pos.id);
        const ix = buildCloseIx(
          wallet.publicKey,
          pos,
          pos.exitPrice,
          pos.status === "liquidated"
        );
        const sig = await sendIx(conn, ix, wallet.publicKey, wallet.signTransaction);
        setState((s) => ({
          ...s,
          positions: s.positions.map((p) =>
            p.id === pos.id ? { ...p, closeTx: sig } : p
          ),
        }));
        showToast("Close recorded on-chain. PnL verified by the program.");
        refreshLedger();
      } catch (e) {
        showToast(
          `Recording the close failed: ${e instanceof Error ? e.message.slice(0, 120) : "unknown error"}`
        );
      } finally {
        setBusyId(null);
      }
    },
    [wallet, conn, refreshLedger, showToast]
  );

  const handleOpen = useCallback(
    (draft: { side: Side; collateralUsd: number; leverage: number; recordOnchain: boolean }) => {
      const t = prices[marketId];
      if (!t) return;
      const size = draft.collateralUsd * draft.leverage;
      const fee = openFee(size);
      const pos: LocalPosition = {
        id: state.nextId,
        marketId,
        side: draft.side,
        entryPrice: t.price,
        sizeUsd: size,
        collateralUsd: draft.collateralUsd,
        leverage: draft.leverage,
        openedAt: Date.now(),
        status: "open",
        fundingPaid: 0,
        onchainPda: null,
        openTx: null,
        closeTx: null,
      };
      setState((s) => ({
        balance: s.balance - draft.collateralUsd - fee,
        positions: [pos, ...s.positions],
        nextId: s.nextId + 1,
      }));
      showToast(
        `${draft.side.toUpperCase()} ${market.symbol}-PERP opened at ${fmtPrice(t.price, market.decimals)}`
      );
      if (draft.recordOnchain) {
        window.setTimeout(() => recordOpen(pos), 50);
      }
    },
    [prices, marketId, market, state.nextId, recordOpen, showToast]
  );

  const handleClose = useCallback(
    (pos: LocalPosition) => {
      const t = prices[pos.marketId];
      if (!t) return;
      const fee = closeFee(pos.sizeUsd);
      const pnl = pnlAt(pos, t.price) - pos.fundingPaid - fee;
      const closed: LocalPosition = {
        ...pos,
        status: "closed",
        exitPrice: t.price,
        realizedPnl: pnl,
        closedAt: Date.now(),
      };
      setState((s) => ({
        ...s,
        balance: s.balance + pos.collateralUsd + pnl,
        positions: s.positions.map((p) => (p.id === pos.id ? closed : p)),
      }));
      showToast(`Closed ${marketById(pos.marketId).symbol}-PERP: ${fmtUsd(pnl)} realized`);
      if (pos.onchainPda) {
        window.setTimeout(() => recordClose(closed), 50);
      }
    },
    [prices, recordClose, showToast]
  );

  const resetAccount = useCallback(() => {
    setState({ balance: STARTING_BALANCE, positions: [], nextId: 1 });
    showToast("Paper account reset to $10,000.");
  }, [showToast]);

  const openHere = state.positions.find(
    (p) => p.status === "open" && p.marketId === marketId
  );

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">🥋</span>
          <div>
            <h1>PerpDojo</h1>
            <p>Train perps on live Solana prices. Prove it on-chain.</p>
          </div>
        </div>
        <div className="top-right">
          <div className="equity">
            <span>Paper equity</span>
            <b>{fmtUsd(equity)}</b>
          </div>
          <WalletMultiButton />
        </div>
      </header>

      {wallet.publicKey && devnetSol !== null && devnetSol < 0.05 && (
        <div className="banner warn">
          Your wallet has {devnetSol.toFixed(3)} devnet SOL. On-chain recording
          needs a little devnet SOL for rent + fees — get free test SOL at{" "}
          <a href={FAUCET_URL} target="_blank" rel="noreferrer">faucet.solana.com</a>.
        </div>
      )}
      {toast && <div className="banner toast">{toast}</div>}

      <nav className="markets">
        {MARKETS.map((m) => {
          const t = prices[m.id];
          return (
            <button
              key={m.id}
              className={m.id === marketId ? "market active" : "market"}
              onClick={() => setMarketId(m.id)}
            >
              <span className="m-sym" style={{ color: m.color }}>{m.symbol}-PERP</span>
              <span className="m-price">{t ? fmtPrice(t.price, m.decimals) : "…"}</span>
              <span className={t && t.change24h >= 0 ? "pos" : "neg"}>
                {t ? fmtPct(t.change24h) : ""}
              </span>
            </button>
          );
        })}
      </nav>

      <main className="grid">
        <section className="col-main">
          <div className="panel">
            <div className="panel-head">
              <h2>
                {market.symbol}-PERP{" "}
                <span className="muted">{market.name} · live via Jupiter</span>
              </h2>
              {tick && (
                <div className="head-price">
                  <b>{fmtPrice(tick.price, market.decimals)}</b>
                  <span className={tick.change24h >= 0 ? "pos" : "neg"}>
                    {fmtPct(tick.change24h)} 24h
                  </span>
                </div>
              )}
            </div>
            <Chart
              candles={candles[marketId] ?? []}
              decimals={market.decimals}
              color={market.color}
              entryLine={openHere?.entryPrice ?? null}
              liqLine={openHere ? liquidationPrice(openHere) : null}
            />
            <WhatIf
              price={tick?.price ?? 0}
              positions={state.positions.filter(
                (p) => p.status === "open" && p.marketId === marketId
              )}
            />
          </div>

          <Positions
            positions={state.positions}
            prices={prices}
            onClose={handleClose}
            onRecordClose={recordClose}
            busyId={busyId}
          />

          <Leaderboard ledger={ledger} loading={ledgerLoading} onRefresh={refreshLedger} />
        </section>

        <aside className="col-side">
          <TradePanel
            marketId={marketId}
            tick={tick}
            balance={state.balance}
            walletConnected={!!wallet.publicKey}
            onOpen={handleOpen}
          />
          <div className="panel how">
            <h3>How PerpDojo works</h3>
            <ol>
              <li>Trade against <b>live prices</b> from Solana venues (Jupiter). Paper money, real market.</li>
              <li>Leverage, funding, and liquidation behave like a real perp DEX — get liquidated here, learn cheap.</li>
              <li>Record positions <b>on-chain</b>: entry terms are immutable, PnL is computed by the program.</li>
              <li>Your track record becomes a <b>verifiable, portable</b> reputation — the leaderboard reads it straight from Solana.</li>
            </ol>
            <button className="mini" onClick={resetAccount}>Reset paper account</button>
          </div>
        </aside>
      </main>

      <footer className="footer">
        <p>
          PerpDojo is a training tool. Prices are live; balances are simulated.
          On-chain records live on Solana devnet (program{" "}
          <code>HYrpKTuG…k98s7</code>). Built for the Solana Perps &amp;
          Prediction Markets hackathon.
        </p>
      </footer>
    </div>
  );
}

function WhatIf({ price, positions }: { price: number; positions: LocalPosition[] }) {
  if (!price || positions.length === 0) return null;
  const moves = [-30, -20, -10, -5, 5, 10, 20, 30];
  return (
    <div className="whatif">
      <h4>What if {positions.length > 1 ? "these positions" : "this position"}…</h4>
      <div className="whatif-row">
        {moves.map((mv) => {
          const p = price * (1 + mv / 100);
          const total = positions.reduce((acc, pos) => acc + netPnlAt(pos, p), 0);
          const liq = positions.some((pos) => isLiquidatable(pos, p));
          return (
            <div key={mv} className={`whatif-cell ${liq ? "liq" : ""}`}>
              <span>{mv > 0 ? `+${mv}%` : `${mv}%`}</span>
              <b className={total >= 0 ? "pos" : "neg"}>
                {liq ? "LIQUIDATED" : fmtUsd(total, 0)}
              </b>
            </div>
          );
        })}
      </div>
    </div>
  );
}
