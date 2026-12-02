// LiteSVM end-to-end test of the PerpDojo program (no validator needed).
import { LiteSVM } from "litesvm";
import {
  AccountRole,
  address,
  appendTransactionMessageInstruction,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getProgramDerivedAddress,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";

const PROGRAM_ID = address("HYrpKTuGuvxWHHCVFiyg2gGkHQLNbv3Ts965NrEk98s7");
const SYSTEM = address("11111111111111111111111111111111");
const micro = (v) => BigInt(Math.round(v * 1_000_000));

const svm = new LiteSVM();
svm.addProgramFromFile(
  PROGRAM_ID,
  new URL("../../program/target/deploy/perpdojo.so", import.meta.url).pathname
);

const trader = await generateKeyPairSigner();
svm.airdrop(trader.address, 10_000_000_000n);

async function pda(nonce) {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setBigUint64(0, BigInt(nonce), true);
  const [addr] = await getProgramDerivedAddress({
    programAddress: PROGRAM_ID,
    seeds: ["position", getAddressEncoder().encode(trader.address), buf],
  });
  return addr;
}

async function send(ix) {
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(trader, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: svm.latestBlockhash(), lastValidBlockHeight: 1000000n }, m),
    (m) => appendTransactionMessageInstruction(ix, m)
  );
  const signed = await signTransactionMessageWithSigners(msg);
  const res = svm.sendTransaction(signed);
  if (res.err) throw new Error("tx failed: " + JSON.stringify(res.err));
  return res;
}

async function openIx(nonce, market, side, lev, entry, size, collateral) {
  const data = new Uint8Array(36);
  const dv = new DataView(data.buffer);
  data[0] = 0;
  dv.setBigUint64(1, BigInt(nonce), true);
  data[9] = market;
  data[10] = side;
  data[11] = lev;
  dv.setBigUint64(12, micro(entry), true);
  dv.setBigUint64(20, micro(size), true);
  dv.setBigUint64(28, micro(collateral), true);
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: trader.address, role: AccountRole.WRITABLE_SIGNER },
      { address: await pda(nonce), role: AccountRole.WRITABLE },
      { address: SYSTEM, role: AccountRole.READONLY },
    ],
    data,
  };
}

async function closeIx(nonce, exit, liquidated) {
  const data = new Uint8Array(10);
  const dv = new DataView(data.buffer);
  data[0] = 1;
  dv.setBigUint64(1, micro(exit), true);
  data[9] = liquidated ? 1 : 0;
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: trader.address, role: AccountRole.READONLY_SIGNER },
      { address: await pda(nonce), role: AccountRole.WRITABLE },
    ],
    data,
  };
}

async function readPos(nonce) {
  const acc = svm.getAccount(await pda(nonce));
  const d = Buffer.from(acc.data);
  return {
    disc: d.subarray(0, 8).toString("ascii"),
    market: d[40],
    side: d[41],
    status: d[42],
    lev: d[43],
    entry: Number(d.readBigUInt64LE(52)) / 1e6,
    exit: Number(d.readBigUInt64LE(60)) / 1e6,
    size: Number(d.readBigUInt64LE(68)) / 1e6,
    collateral: Number(d.readBigUInt64LE(76)) / 1e6,
    pnl: Number(d.readBigInt64LE(84)) / 1e6,
  };
}

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);
  cond ? pass++ : fail++;
};

// 1) Long SOL 5x: entry 72.00, size 2500, collateral 500. Exit 79.20 (+10%) -> PnL +250.
await send(await openIx(1, 0, 0, 5, 72.0, 2500, 500));
let p = await readPos(1);
check("open long stored", p.disc === "PERPDOJO" && p.status === 0 && p.entry === 72 && p.size === 2500);
await send(await closeIx(1, 79.2, false));
p = await readPos(1);
check("long +10% PnL = +250", p.status === 1 && Math.abs(p.pnl - 250) < 0.01, `pnl=${p.pnl}`);

// 2) Short BTC 10x: entry 60000, size 10000, collateral 1000. Exit 66000 -> raw PnL -1000 -> liquidated.
await send(await openIx(2, 1, 1, 10, 60000, 10000, 1000));
await send(await closeIx(2, 66000, false));
p = await readPos(2);
check("short -100% ROE liquidated, PnL capped", p.status === 2 && p.pnl === -1000, `status=${p.status} pnl=${p.pnl}`);

// 3) Short ETH 2x: entry 1600, size 2000, collateral 1000. Exit 1440 (-10%) -> PnL +200.
await send(await openIx(3, 2, 1, 2, 1600, 2000, 1000));
await send(await closeIx(3, 1440, false));
p = await readPos(3);
check("short -10% PnL = +200", p.status === 1 && Math.abs(p.pnl - 200) < 0.01, `pnl=${p.pnl}`);

// 4) Double-close must fail.
let threw = false;
try { await send(await closeIx(3, 1500, false)); } catch { threw = true; }
check("double close rejected", threw);

// 5) Oversized notional (size > collateral*lev) must fail.
threw = false;
try { await send(await openIx(4, 0, 0, 2, 72, 5000, 500)); } catch { threw = true; }
check("oversized position rejected", threw);

// 6) Liquidation flag forces -collateral even at small loss.
await send(await openIx(5, 0, 0, 20, 72, 10000, 500));
await send(await closeIx(5, 71.0, true));
p = await readPos(5);
check("liquidated flag caps PnL", p.status === 2 && p.pnl === -500, `pnl=${p.pnl}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
