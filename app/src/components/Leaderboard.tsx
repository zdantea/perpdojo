import { useMemo } from "react";
import { EXPLORER, marketById } from "../config";
import type { OnchainPosition } from "../program";
import { fmtPrice, fmtUsd, shortAddr } from "../perp";

interface Props {
  ledger: OnchainPosition[];
  loading: boolean;
  onRefresh: () => void;
}

interface TraderRow {
  owner: string;
  trades: number;
  wins: number;
  liquidations: number;
  pnl: number;
  volume: number;
}

export default function Leaderboard({ ledger, loading, onRefresh }: Props) {
  const traders = useMemo<TraderRow[]>(() => {
    const map = new Map<string, TraderRow>();
    for (const p of ledger) {
      const row =
        map.get(p.owner) ??
        { owner: p.owner, trades: 0, wins: 0, liquidations: 0, pnl: 0, volume: 0 };
      row.volume += p.sizeUsd;
      if (p.status !== "open") {
        row.trades += 1;
        row.pnl += p.pnlUsd;
        if (p.pnlUsd > 0) row.wins += 1;
        if (p.status === "liquidated") row.liquidations += 1;
      }
      map.set(p.owner, row);
    }
    return [...map.values()].sort((a, b) => b.pnl - a.pnl);
  }, [ledger]);

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>On-chain leaderboard</h3>
        <button className="mini" onClick={onRefresh} disabled={loading}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>
      <p className="hint">
        Every recorded position lives in a PerpDojo program account on Solana
        devnet. PnL is computed by the program itself — anyone can audit this
        table with <code>getProgramAccounts</code>. No screenshots, no fake
        track records.
      </p>

      {traders.length === 0 && !loading && (
        <p className="empty">
          No on-chain positions yet. Connect a wallet, open a trade with
          “Record on-chain” enabled, and be the first name on the board.
        </p>
      )}

      {traders.length > 0 && (
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th><th>Trader</th><th>Trades</th><th>Win rate</th>
              <th>Liqs</th><th>Volume</th><th>Realized PnL</th>
            </tr>
          </thead>
          <tbody>
            {traders.map((t, i) => (
              <tr key={t.owner}>
                <td>{i + 1}</td>
                <td>
                  <a
                    href={`${EXPLORER}/address/${t.owner}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shortAddr(t.owner)}
                  </a>
                </td>
                <td>{t.trades}</td>
                <td>{t.trades ? `${Math.round((t.wins / t.trades) * 100)}%` : "—"}</td>
                <td>{t.liquidations}</td>
                <td>{fmtUsd(t.volume, 0)}</td>
                <td className={t.pnl >= 0 ? "pos" : "neg"}>{fmtUsd(t.pnl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {ledger.length > 0 && (
        <>
          <h3 className="mt">Latest recorded positions</h3>
          <table className="tbl">
            <thead>
              <tr>
                <th>Market</th><th>Side</th><th>Entry → Exit</th><th>PnL</th><th>Status</th><th>Account</th>
              </tr>
            </thead>
            <tbody>
              {ledger.slice(0, 12).map((p) => {
                const m = marketById(p.marketId);
                return (
                  <tr key={p.pda}>
                    <td>{m.symbol}-PERP {p.leverage}x</td>
                    <td className={p.side === "long" ? "pos" : "neg"}>{p.side}</td>
                    <td>
                      {fmtPrice(p.entryPrice, m.decimals)} →{" "}
                      {p.exitPrice ? fmtPrice(p.exitPrice, m.decimals) : "open"}
                    </td>
                    <td className={p.pnlUsd >= 0 ? "pos" : "neg"}>
                      {p.status === "open" ? "—" : fmtUsd(p.pnlUsd)}
                    </td>
                    <td>{p.status}</td>
                    <td>
                      <a
                        href={`${EXPLORER}/address/${p.pda}?cluster=devnet`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {shortAddr(p.pda)} ↗
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
