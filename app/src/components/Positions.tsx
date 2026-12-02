import { EXPLORER, marketById } from "../config";
import type { PriceMap } from "../prices";
import {
  fmtPct,
  fmtPrice,
  fmtUsd,
  liqDistancePct,
  liquidationPrice,
  marginRatio,
  netPnlAt,
  roeAt,
  type LocalPosition,
} from "../perp";

interface Props {
  positions: LocalPosition[];
  prices: PriceMap;
  onClose: (pos: LocalPosition) => void;
  onRecordClose: (pos: LocalPosition) => void;
  busyId: number | null;
}

export default function Positions({ positions, prices, onClose, onRecordClose, busyId }: Props) {
  const open = positions.filter((p) => p.status === "open");
  const history = positions.filter((p) => p.status !== "open");

  return (
    <div className="panel">
      <h3>Open positions {open.length > 0 && <span className="badge">{open.length}</span>}</h3>
      {open.length === 0 && (
        <p className="empty">
          No open positions. Pick a market, set your leverage, and open your first
          practice trade — the market is live, the money is not real.
        </p>
      )}
      {open.map((pos) => {
        const m = marketById(pos.marketId);
        const tick = prices[pos.marketId];
        const price = tick?.price ?? pos.entryPrice;
        const pnl = netPnlAt(pos, price);
        const dist = liqDistancePct(pos, price);
        const danger = dist < 5;
        return (
          <div key={pos.id} className={`pos-card ${danger ? "danger" : ""}`}>
            <div className="pos-head">
              <b>
                {m.symbol}-PERP{" "}
                <span className={pos.side === "long" ? "pos" : "neg"}>
                  {pos.side.toUpperCase()} {pos.leverage}x
                </span>
              </b>
              <span className={pnl >= 0 ? "pos big" : "neg big"}>
                {fmtUsd(pnl)} ({fmtPct(roeAt(pos, price), 1)})
              </span>
            </div>
            <div className="pos-grid">
              <div><span>Entry</span><b>{fmtPrice(pos.entryPrice, m.decimals)}</b></div>
              <div><span>Mark</span><b>{fmtPrice(price, m.decimals)}</b></div>
              <div><span>Size</span><b>{fmtUsd(pos.sizeUsd)}</b></div>
              <div><span>Collateral</span><b>{fmtUsd(pos.collateralUsd)}</b></div>
              <div>
                <span>Liquidation</span>
                <b className={danger ? "neg" : ""}>
                  {fmtPrice(liquidationPrice(pos), m.decimals)} ({dist.toFixed(1)}% away)
                </b>
              </div>
              <div><span>Margin ratio</span><b>{(marginRatio(pos, price) * 100).toFixed(1)}%</b></div>
              <div><span>Funding paid</span><b>{fmtUsd(pos.fundingPaid)}</b></div>
              <div>
                <span>On-chain</span>
                {pos.openTx ? (
                  <a
                    href={`${EXPLORER}/tx/${pos.openTx}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    recorded ↗
                  </a>
                ) : (
                  <b>local only</b>
                )}
              </div>
            </div>
            <div className="risk-bar">
              <div
                className={danger ? "fill danger" : "fill"}
                style={{ width: `${Math.max(2, Math.min(100, dist * 4))}%` }}
              />
            </div>
            <button className="close-btn" onClick={() => onClose(pos)}>
              Close position
            </button>
          </div>
        );
      })}

      {history.length > 0 && (
        <>
          <h3 className="mt">History</h3>
          <table className="tbl">
            <thead>
              <tr>
                <th>Market</th><th>Side</th><th>Entry → Exit</th><th>PnL</th><th>Status</th><th>On-chain</th>
              </tr>
            </thead>
            <tbody>
              {history.map((pos) => {
                const m = marketById(pos.marketId);
                const pnl = pos.realizedPnl ?? 0;
                return (
                  <tr key={pos.id}>
                    <td>{m.symbol}-PERP {pos.leverage}x</td>
                    <td className={pos.side === "long" ? "pos" : "neg"}>{pos.side}</td>
                    <td>
                      {fmtPrice(pos.entryPrice, m.decimals)} →{" "}
                      {pos.exitPrice ? fmtPrice(pos.exitPrice, m.decimals) : "—"}
                    </td>
                    <td className={pnl >= 0 ? "pos" : "neg"}>{fmtUsd(pnl)}</td>
                    <td>{pos.status}</td>
                    <td>
                      {pos.closeTx ? (
                        <a href={`${EXPLORER}/tx/${pos.closeTx}?cluster=devnet`} target="_blank" rel="noreferrer">
                          tx ↗
                        </a>
                      ) : pos.onchainPda ? (
                        <button
                          className="mini"
                          disabled={busyId === pos.id}
                          onClick={() => onRecordClose(pos)}
                        >
                          {busyId === pos.id ? "Recording…" : "Record close"}
                        </button>
                      ) : (
                        "—"
                      )}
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
