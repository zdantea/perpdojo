import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { PROGRAM_ID } from "./config";
import type { LocalPosition } from "./perp";

const MICRO = 1_000_000;
const toMicro = (v: number): bigint => BigInt(Math.round(v * MICRO));

export function positionPda(owner: PublicKey, nonce: number): PublicKey {
  const nonceBuf = Buffer.alloc(8);
  nonceBuf.writeBigUInt64LE(BigInt(nonce));
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), owner.toBuffer(), nonceBuf],
    PROGRAM_ID
  );
  return pda;
}

export function buildOpenIx(owner: PublicKey, pos: LocalPosition): TransactionInstruction {
  const pda = positionPda(owner, pos.id);
  const data = Buffer.alloc(1 + 8 + 3 + 24);
  data[0] = 0;
  data.writeBigUInt64LE(BigInt(pos.id), 1);
  data[9] = pos.marketId;
  data[10] = pos.side === "long" ? 0 : 1;
  data[11] = pos.leverage;
  data.writeBigUInt64LE(toMicro(pos.entryPrice), 12);
  data.writeBigUInt64LE(toMicro(pos.sizeUsd), 20);
  data.writeBigUInt64LE(toMicro(pos.collateralUsd), 28);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: pda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildCloseIx(
  owner: PublicKey,
  pos: LocalPosition,
  exitPrice: number,
  liquidated: boolean
): TransactionInstruction {
  const pda = positionPda(owner, pos.id);
  const data = Buffer.alloc(1 + 8 + 1);
  data[0] = 1;
  data.writeBigUInt64LE(toMicro(exitPrice), 1);
  data[9] = liquidated ? 1 : 0;
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: false },
      { pubkey: pda, isSigner: false, isWritable: true },
    ],
    data,
  });
}

export interface OnchainPosition {
  pda: string;
  owner: string;
  marketId: number;
  side: "long" | "short";
  status: "open" | "closed" | "liquidated";
  leverage: number;
  nonce: number;
  entryPrice: number;
  exitPrice: number;
  sizeUsd: number;
  collateralUsd: number;
  pnlUsd: number;
  openedAt: number;
  closedAt: number;
}

const u64 = (b: Buffer, off: number): number =>
  Number(b.readBigUInt64LE(off)) / MICRO;
const i64 = (b: Buffer, off: number): number =>
  Number(b.readBigInt64LE(off)) / MICRO;

export function parsePosition(pda: PublicKey, data: Buffer): OnchainPosition | null {
  if (data.length !== 160) return null;
  if (data.subarray(0, 8).toString("ascii") !== "PERPDOJO") return null;
  const statusByte = data[42];
  return {
    pda: pda.toBase58(),
    owner: new PublicKey(data.subarray(8, 40)).toBase58(),
    marketId: data[40],
    side: data[41] === 0 ? "long" : "short",
    status: statusByte === 0 ? "open" : statusByte === 1 ? "closed" : "liquidated",
    leverage: data[43],
    nonce: Number(data.readBigUInt64LE(44)),
    entryPrice: u64(data, 52),
    exitPrice: u64(data, 60),
    sizeUsd: u64(data, 68),
    collateralUsd: u64(data, 76),
    pnlUsd: i64(data, 84),
    openedAt: Number(data.readBigInt64LE(92)),
    closedAt: Number(data.readBigInt64LE(100)),
  };
}

/** Fetch every recorded position from the program (the public ledger). */
export async function fetchLedger(conn: Connection): Promise<OnchainPosition[]> {
  const accounts = await conn.getProgramAccounts(PROGRAM_ID);
  const out: OnchainPosition[] = [];
  for (const { pubkey, account } of accounts) {
    const parsed = parsePosition(pubkey, account.data as Buffer);
    if (parsed) out.push(parsed);
  }
  out.sort((a, b) => b.openedAt - a.openedAt);
  return out;
}

export async function sendIx(
  conn: Connection,
  ix: TransactionInstruction,
  feePayer: PublicKey,
  signTransaction: (tx: Transaction) => Promise<Transaction>
): Promise<string> {
  const tx = new Transaction().add(ix);
  tx.feePayer = feePayer;
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  const signed = await signTransaction(tx);
  const sig = await conn.sendRawTransaction(signed.serialize());
  await conn.confirmTransaction(sig, "confirmed");
  return sig;
}
