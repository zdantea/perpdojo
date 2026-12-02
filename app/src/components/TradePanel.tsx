import { useMemo, useState } from "react";
import { marketById } from "../config";
import type { Tick } from "../prices";
import {
  fmtPrice,
  fmtPct,
  fmtUsd,
  fundingRatePerHour,
  liquidationPrice,
  openFee,
  type LocalPosition,
  type Side,
} from "../perp";

interface Props {
  marketId: number;
  tick: Tick | undefined;
  balance: number;
  walletConnected: boolean;
  onOpen: (draft: {
    side: Side;
    collateralUsd: number;
    leverage: number;
    recordOnchain: boolean;
  }) => void;
}

export default function TradePanel({ marketId, tick, balance, walletConnected, onOpen }: Props) {
  const market = marketById(marketId);
  const [side, setSide] = useState<Side>("long");
  const [collateral, setCollateral] = useState(500);
  const [leverage, setLeverage] = useState(5);
  const [record, setRecord] = useState(true);

  const price = tick?.price ?? 0;
  const size = collateral * leverage;
  const fee = openFee(size);
  const rate = fundingRatePerHour(tick?.change24h ?? 0);

  const preview = useMemo<LocalPosition | null>(() => {
    if (!price) return null;
    return {
      id: 0,
      marketId,
      side,
      entryPrice: price,
      sizeUsd: size,
      collateralUsd: collateral,
      leverage,
      openedAt: Date.now(),
      status: "open",
      fundingPaid: 0,
      onchainPda: null,
      openTx: null,
      closeTx: null,
    };
  }, [price, marketId, side, size, collateral, leverage]);

  const liq = preview ? liquidationPrice(preview) : 0;
  const liqMove = price ? Math.abs(((liq - price) / price) * 100) : 0;
  const insufficient = collateral + fee > balance;

  return (
    <div className="panel trade-panel">
      <div className="side-toggle">
        <button
          className={side === "long" ? "active long" : ""}
          onClick={() => setSide("long")}
        >
          Long
        </button>
        <button
          className={side === "short" ? "active short" : ""}
          onClick={() => setSide("short")}
        >
          Short
        </button>
      </div>

      <label className="field">
        <span>Collateral (paper USDC)</span>
        <div className="field-row">
          <input
            type="number"
            min={10}
            step={10}
            value={collateral}
            onChange={(e) => setCollateral(Math.max(0, Number(e.target.value)))}
          />
          <button className="mini" onClick={() => setCollateral(Math.floor(balance / 4))}>25%</button>
          <button className="mini" onClick={() => setCollateral(Math.floor(balance / 2))}>50%</button>
          <button className="mini" onClick={() => setCollateral(Math.floor(balance))}>Max</button>
        </div>
      </label>

      <label className="field">
        <span>Leverage: {leverage}x</span>
        <input
          type="range"
          min={1}
          max={20}
          value={leverage}
          onChange={(e) => setLeverage(Number(e.target.value))}
        />
        <div className="lev-marks">
          {[1, 2, 5, 10, 20].map((l) => (
            <button key={l} className="mini" onClick={() => setLeverage(l)}>{l}x</button>
          ))}
        </div>
      </label>

      <div className="trade-stats">
        <div><span>Mark price</span><b>{price ? fmtPrice(price, market.decimals) : "—"}</b></div>
        <div><span>Position size</span><b>{fmtUsd(size)}</b></div>
        <div><span>Est. liquidation</span><b className="neg">{price ? fmtPrice(liq, market.decimals) : "—"} ({liqMove.toFixed(1)}% away)</b></div>
        <div><span>Taker fee</span><b>{fmtUsd(fee)}</b></div>
        <div>
          <span>Funding /h (sim)</span>
          <b className={rate > 0 ? "neg" : "pos"}>
            {fmtPct(rate * 100, 4)} {rate > 0 ? "longs pay" : rate < 0 ? "shorts pay" : ""}
          </b>
        </div>
        <div><span>Available</span><b>{fmtUsd(balance)}</b></div>
      </div>

      <label className="check">
        <input
          type="checkbox"
          checked={record}
          disabled={!walletConnected}
          onChange={(e) => setRecord(e.target.checked)}
        />
        Record on-chain (devnet) — verifiable track record
        {!walletConnected && <em> · connect wallet to enable</em>}
      </label>

      <button
        className={`open-btn ${side}`}
        disabled={!price || insufficient || collateral < 10}
        onClick={() =>
          onOpen({
            side,
            collateralUsd: collateral,
            leverage,
            recordOnchain: record && walletConnected,
          })
        }
      >
        {insufficient
          ? "Insufficient paper balance"
          : `Open ${side} ${market.symbol}-PERP`}
      </button>
      <p className="hint">
        Paper trading against live Solana market prices. No real funds are used.
      </p>
    </div>
  );
}
