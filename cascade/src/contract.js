// Thin client over the Cascade streaming contract.
// Reads use simulation; writes are signed with Freighter and submitted via RPC.
import {
  rpc,
  TransactionBuilder,
  Contract,
  Address,
  nativeToScVal,
  scValToNative,
  BASE_FEE,
} from "@stellar/stellar-sdk";
import {
  isConnected,
  requestAccess,
  getAddress,
  signTransaction,
} from "@stellar/freighter-api";
import {
  CONTRACT_ID,
  RPC_URL,
  NETWORK_PASSPHRASE,
  DECIMALS,
} from "./config.js";

const server = new rpc.Server(RPC_URL, {
  allowHttp: RPC_URL.startsWith("http://"),
});

function contract() {
  if (!CONTRACT_ID) {
    throw new Error("VITE_CONTRACT_ID is not set. Run scripts/deploy.sh first.");
  }
  return new Contract(CONTRACT_ID);
}

// ---- amount helpers (XLM <-> stroops) ----
export function toStroops(amountXlm) {
  const [whole, frac = ""] = String(amountXlm).split(".");
  const fracPadded = (frac + "0".repeat(DECIMALS)).slice(0, DECIMALS);
  return BigInt(whole || "0") * 10n ** BigInt(DECIMALS) + BigInt(fracPadded || "0");
}

export function fromStroops(stroops) {
  const v = BigInt(stroops);
  const neg = v < 0n;
  const a = neg ? -v : v;
  const whole = a / 10n ** BigInt(DECIMALS);
  const frac = (a % 10n ** BigInt(DECIMALS))
    .toString()
    .padStart(DECIMALS, "0")
    .replace(/0+$/, "");
  const s = frac ? `${whole}.${frac}` : `${whole}`;
  return neg ? `-${s}` : s;
}

// Number (XLM) from stroops — for charts/animation only, loses precision.
export function stroopsToNum(stroops) {
  return Number(BigInt(stroops)) / 10 ** DECIMALS;
}

// ---- scval encoders ----
const addr = (a) => new Address(a).toScVal();
const i128 = (n) => nativeToScVal(BigInt(n), { type: "i128" });
const u64 = (n) => nativeToScVal(BigInt(n), { type: "u64" });
const u32 = (n) => nativeToScVal(Number(n), { type: "u32" });
const str = (s) => nativeToScVal(String(s), { type: "string" });

// ---- wallet ----
export async function connectWallet() {
  if (!(await isConnected()).isConnected) {
    throw new Error("Freighter not detected. Install the extension.");
  }
  const access = await requestAccess();
  if (access.error) throw new Error(access.error);
  return access.address;
}

export async function getConnectedAddress() {
  try {
    const res = await getAddress();
    return res.error ? null : res.address || null;
  } catch {
    return null;
  }
}

// ---- testnet account activation (Friendbot) ----
export const IS_TESTNET = /test/i.test(NETWORK_PASSPHRASE);

export async function accountExists(address) {
  try {
    await server.getAccount(address);
    return true;
  } catch {
    return false;
  }
}

export async function fundTestnetAccount(address) {
  if (!IS_TESTNET) throw new Error("Funding is only available on testnet.");
  try {
    const res = await fetch(
      `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`,
    );
    if (!res.ok && !(await accountExists(address))) {
      throw new Error("Friendbot didn't fund the account. Try again shortly.");
    }
  } catch (e) {
    if (await accountExists(address)) return true;
    throw new Error(e?.message || "Friendbot request failed.");
  }
  return true;
}

// ---- read (simulate) ----
async function readCall(caller, method, ...args) {
  const account = await server.getAccount(caller);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract().call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result.retval);
}

// ---- write (sign + submit) ----
async function writeCall(caller, method, ...args) {
  const account = await server.getAccount(caller);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract().call(method, ...args))
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(tx);
  const signed = await signTransaction(prepared.toXDR(), {
    networkPassphrase: NETWORK_PASSPHRASE,
    address: caller,
  });
  if (signed.error) throw new Error(signed.error);

  const signedTx = TransactionBuilder.fromXDR(signed.signedTxXdr, NETWORK_PASSPHRASE);
  const sent = await server.sendTransaction(signedTx);
  if (sent.status === "ERROR") {
    throw new Error(`Submission failed: ${JSON.stringify(sent.errorResult)}`);
  }

  let result = await server.getTransaction(sent.hash);
  const deadline = Date.now() + 30_000;
  while (result.status === "NOT_FOUND" && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500));
    result = await server.getTransaction(sent.hash);
  }
  if (result.status !== "SUCCESS") {
    throw new Error(`Transaction ${result.status}: ${sent.hash}`);
  }
  return {
    hash: sent.hash,
    returnValue: result.returnValue ? scValToNative(result.returnValue) : null,
  };
}

// ---- public API ----
export async function createStream({
  sender,
  recipient,
  token,
  depositXlm,
  startUnix,
  cliffUnix,
  endUnix,
  title,
  kind,
}) {
  const { returnValue } = await writeCall(
    sender,
    "create_stream",
    addr(sender),
    addr(recipient),
    addr(token),
    i128(toStroops(depositXlm)),
    u64(startUnix),
    u64(cliffUnix),
    u64(endUnix),
    str(title),
    u32(kind),
  );
  return Number(returnValue); // stream id
}

export async function withdraw({ caller, streamId, amountStroops }) {
  return writeCall(caller, "withdraw", u32(streamId), i128(amountStroops));
}

export async function cancel({ caller, streamId }) {
  return writeCall(caller, "cancel", u32(streamId));
}

function normalizeStream(s, id) {
  return {
    id,
    sender: s.sender,
    recipient: s.recipient,
    token: s.token,
    deposit: s.deposit.toString(),
    start_time: Number(s.start_time),
    cliff_time: Number(s.cliff_time),
    end_time: Number(s.end_time),
    withdrawn: s.withdrawn.toString(),
    canceled: s.canceled,
    canceled_at: Number(s.canceled_at),
    title: s.title,
    kind: Number(s.kind),
  };
}

export async function getStream({ caller, streamId }) {
  const s = await readCall(caller, "get_stream", u32(streamId));
  return normalizeStream(s, streamId);
}

export async function streamCount({ caller }) {
  const n = await readCall(caller, "stream_count");
  return Number(n);
}

// Load every stream and tag each as incoming/outgoing for `me`.
export async function loadMyStreams({ caller }) {
  const count = await streamCount({ caller });
  const out = [];
  for (let i = 0; i < count; i++) {
    try {
      const s = await getStream({ caller, streamId: i });
      if (s.sender === caller || s.recipient === caller) {
        out.push({
          ...s,
          direction: s.recipient === caller ? "in" : "out",
        });
      }
    } catch {
      // skip unreadable/archived
    }
  }
  return out;
}

// ---- client-side vesting (mirrors the contract) for live display ----
export function vestedStroops(s, nowSec) {
  const t = s.canceled ? s.canceled_at : nowSec;
  const deposit = BigInt(s.deposit);
  if (t < s.cliff_time || t <= s.start_time) return 0n;
  if (t >= s.end_time) return deposit;
  const elapsed = BigInt(Math.floor(t - s.start_time));
  const duration = BigInt(s.end_time - s.start_time);
  return (deposit * elapsed) / duration;
}

// Continuous (sub-second) vested amount as a Number of XLM — for smooth UI only.
export function vestedXlmFloat(s, nowSecFloat) {
  const t = s.canceled ? s.canceled_at : nowSecFloat;
  const deposit = stroopsToNum(s.deposit);
  if (t < s.cliff_time || t <= s.start_time) return 0;
  if (t >= s.end_time) return deposit;
  return (deposit * (t - s.start_time)) / (s.end_time - s.start_time);
}

export function withdrawableStroops(s, nowSec) {
  const v = vestedStroops(s, nowSec) - BigInt(s.withdrawn);
  return v > 0n ? v : 0n;
}

// Rate in XLM per second.
export function ratePerSec(s) {
  const dur = s.end_time - s.start_time;
  if (dur <= 0) return 0;
  return stroopsToNum(s.deposit) / dur;
}
