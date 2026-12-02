import { MARKETS } from "./config";

export interface Tick {
  price: number;
  change24h: number;
  liquidity: number;
  updatedAt: number;
}

export type PriceMap = Record<number, Tick>;

/**
 * Live prices from the Jupiter Price API (Solana-native: prices are derived
 * from on-chain liquidity across Solana venues). Polled every 2 seconds.
 */
export async function fetchPrices(): Promise<PriceMap> {
  const ids = MARKETS.map((m) => m.mint).join(",");
  const res = await fetch(`https://lite-api.jup.ag/price/v3?ids=${ids}`);
  if (!res.ok) throw new Error(`Jupiter price API ${res.status}`);
  const json = (await res.json()) as Record<
    string,
    { usdPrice: number; priceChange24h: number; liquidity: number }
  >;
  const out: PriceMap = {};
  for (const m of MARKETS) {
    const row = json[m.mint];
    if (row) {
      out[m.id] = {
        price: row.usdPrice,
        change24h: row.priceChange24h,
        liquidity: row.liquidity,
        updatedAt: Date.now(),
      };
    }
  }
  return out;
}

export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

/** Seed the chart with the last 24h of 5-minute prices from CoinGecko. */
export async function fetchHistory(geckoId: string): Promise<Candle[]> {
  const res = await fetch(
    `https://api.coingecko.com/api/v3/coins/${geckoId}/market_chart?vs_currency=usd&days=1`
  );
  if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
  const json = (await res.json()) as { prices: [number, number][] };
  const pts = json.prices;
  const candles: Candle[] = [];
  // Aggregate raw points into 15-minute candles.
  const bucketMs = 15 * 60 * 1000;
  let cur: Candle | null = null;
  for (const [t, p] of pts) {
    const bucket = Math.floor(t / bucketMs) * bucketMs;
    if (!cur || cur.t !== bucket) {
      if (cur) candles.push(cur);
      cur = { t: bucket, o: p, h: p, l: p, c: p };
    } else {
      cur.h = Math.max(cur.h, p);
      cur.l = Math.min(cur.l, p);
      cur.c = p;
    }
  }
  if (cur) candles.push(cur);
  return candles;
}

/** Append a live tick to the candle series (1-minute live candles). */
export function applyTick(candles: Candle[], price: number): Candle[] {
  const bucketMs = 60 * 1000;
  const bucket = Math.floor(Date.now() / bucketMs) * bucketMs;
  const last = candles[candles.length - 1];
  if (!last || last.t < bucket - bucketMs * 14) {
    return [...candles.slice(-240), { t: bucket, o: price, h: price, l: price, c: price }];
  }
  const next = [...candles];
  const c = { ...next[next.length - 1] };
  c.h = Math.max(c.h, price);
  c.l = Math.min(c.l, price);
  c.c = price;
  next[next.length - 1] = c;
  return next;
}
