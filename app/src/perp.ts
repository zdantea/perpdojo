import { MAINTENANCE_MARGIN, TAKER_FEE } from "./config";

export type Side = "long" | "short";

export interface LocalPosition {
  /** Local id; doubles as the on-chain PDA nonce once recorded. */
  id: number;
  marketId: number;
  side: Side;
  entryPrice: number;
  /** Notional size in USD. */
  sizeUsd: number;
  collateralUsd: number;
  leverage: number;
  openedAt: number;
  status: "open" | "closed" | "liquidated";
  exitPrice?: number;
  realizedPnl?: number;
  closedAt?: number;
  /** Accumulated simulated funding paid (positive = paid by trader). */
  fundingPaid: number;
  /** On-chain PDA address once recorded, else null. */
  onchainPda: string | null;
  openTx: string | null;
  closeTx: string | null;
}

export const pnlAt = (pos: LocalPosition, price: number): number => {
  const diff =
    pos.side === "long" ? price - pos.entryPrice : pos.entryPrice - price;
  return (pos.sizeUsd * diff) / pos.entryPrice;
};

/** Unrealized PnL including funding paid so far. */
export const netPnlAt = (pos: LocalPosition, price: number): number =>
  pnlAt(pos, price) - pos.fundingPaid;

export const roeAt = (pos: LocalPosition, price: number): number =>
  (netPnlAt(pos, price) / pos.collateralUsd) * 100;

/**
 * Liquidation price for isolated margin:
 * long:  entry * (1 - 1/lev + mm)
 * short: entry * (1 + 1/lev - mm)
 */
export const liquidationPrice = (pos: LocalPosition): number => {
  const buffer = 1 / pos.leverage - MAINTENANCE_MARGIN;
  return pos.side === "long"
    ? pos.entryPrice * (1 - buffer)
    : pos.entryPrice * (1 + buffer);
};

/** Margin ratio: equity / notional at current price. */
export const marginRatio = (pos: LocalPosition, price: number): number => {
  const equity = pos.collateralUsd + netPnlAt(pos, price);
  return equity / pos.sizeUsd;
};

/** Distance to liquidation as % of current price (positive = safe). */
export const liqDistancePct = (pos: LocalPosition, price: number): number => {
  const liq = liquidationPrice(pos);
  return pos.side === "long"
    ? ((price - liq) / price) * 100
    : ((liq - price) / price) * 100;
};

export const isLiquidatable = (pos: LocalPosition, price: number): boolean =>
  pos.status === "open" && liqDistancePct(pos, price) <= 0;

export const openFee = (sizeUsd: number): number => sizeUsd * TAKER_FEE;
export const closeFee = openFee;

/**
 * Simulated hourly funding rate. Real perp venues charge funding to keep the
 * perp price near spot; we model it from 24h momentum: strong uptrends make
 * longs pay shorts and vice versa. Rate is per hour, capped at ±0.1%/h.
 */
export const fundingRatePerHour = (change24hPct: number): number => {
  const raw = change24hPct * 0.00004; // 25% day move -> 0.1%/h
  return Math.max(-0.001, Math.min(0.001, raw));
};

/** Funding charged for holding `hours` at `rate` (positive = trader pays). */
export const fundingCharge = (
  pos: LocalPosition,
  ratePerHour: number,
  hours: number
): number => {
  const signed = pos.side === "long" ? ratePerHour : -ratePerHour;
  return pos.sizeUsd * signed * hours;
};

export const fmtUsd = (v: number, digits = 2): string =>
  v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export const fmtPrice = (v: number, decimals: number): string =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export const fmtPct = (v: number, digits = 2): string =>
  `${v >= 0 ? "+" : ""}${v.toFixed(digits)}%`;

export const shortAddr = (a: string): string =>
  a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
