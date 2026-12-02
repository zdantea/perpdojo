import { PublicKey } from "@solana/web3.js";

/** PerpDojo program (devnet). */
export const PROGRAM_ID = new PublicKey(
  "HYrpKTuGuvxWHHCVFiyg2gGkHQLNbv3Ts965NrEk98s7"
);

export const DEVNET_RPC = "https://api.devnet.solana.com";
export const FAUCET_URL = "https://faucet.solana.com";
export const EXPLORER = "https://explorer.solana.com";

export interface Market {
  /** On-chain market id used by the PerpDojo program. */
  id: number;
  symbol: string;
  name: string;
  /** Jupiter price API mint (wrapped asset on Solana). */
  mint: string;
  /** CoinGecko id for the 24h history seed. */
  geckoId: string;
  /** Price display decimals. */
  decimals: number;
  color: string;
}

export const MARKETS: Market[] = [
  {
    id: 0,
    symbol: "SOL",
    name: "Solana",
    mint: "So11111111111111111111111111111111111111112",
    geckoId: "solana",
    decimals: 2,
    color: "#9945FF",
  },
  {
    id: 1,
    symbol: "BTC",
    name: "Bitcoin",
    mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
    geckoId: "bitcoin",
    decimals: 0,
    color: "#F7931A",
  },
  {
    id: 2,
    symbol: "ETH",
    name: "Ethereum",
    mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
    geckoId: "ethereum",
    decimals: 1,
    color: "#627EEA",
  },
  {
    id: 3,
    symbol: "JUP",
    name: "Jupiter",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    geckoId: "jupiter-exchange-solana",
    decimals: 4,
    color: "#C7F284",
  },
  {
    id: 4,
    symbol: "BONK",
    name: "Bonk",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    geckoId: "bonk",
    decimals: 8,
    color: "#FFA500",
  },
];

export const marketById = (id: number): Market =>
  MARKETS.find((m) => m.id === id) ?? MARKETS[0];

/** Paper balance every trader starts with (USDC, simulated). */
export const STARTING_BALANCE = 10_000;
/** Taker fee applied to simulated trades. */
export const TAKER_FEE = 0.0005;
/** Maintenance margin fraction used for liquidation price. */
export const MAINTENANCE_MARGIN = 0.005;
