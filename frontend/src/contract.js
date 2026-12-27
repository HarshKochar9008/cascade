// Thin client over the BuzzSplit Soroban contract.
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
  // Avoid float drift: parse the decimal string by hand.
  const [whole, frac = ""] = String(amountXlm).split(".");
  const fracPadded = (frac + "0".repeat(DECIMALS)).slice(0, DECIMALS);
  return BigInt(whole || "0") * 10n ** BigInt(DECIMALS) + BigInt(fracPadded || "0");
}

export function fromStroops(stroops) {
  const v = BigInt(stroops);
  const whole = v / 10n ** BigInt(DECIMALS);
  const frac = (v % 10n ** BigInt(DECIMALS))
    .toString()
    .padStart(DECIMALS, "0")
    .replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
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

// On testnet an account must be created (funded) before it can sign. These
// helpers let the UI detect an unfunded account and top it up via Friendbot.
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
  if (!IS_TESTNET) {
    throw new Error("Funding is only available on testnet.");
  }
  try {
    const res = await fetch(
      `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`,
    );
    // Friendbot returns 400 if the account already exists — that's fine.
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
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(sim.error);
  }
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

  // prepareTransaction simulates and attaches footprint + resource fees.
  const prepared = await server.prepareTransaction(tx);

  const signed = await signTransaction(prepared.toXDR(), {
    networkPassphrase: NETWORK_PASSPHRASE,
    address: caller,
  });
  if (signed.error) throw new Error(signed.error);

  const signedTx = TransactionBuilder.fromXDR(
    signed.signedTxXdr,
    NETWORK_PASSPHRASE,
  );

  const sent = await server.sendTransaction(signedTx);
  if (sent.status === "ERROR") {
    throw new Error(`Submission failed: ${JSON.stringify(sent.errorResult)}`);
  }

  // Poll until the ledger closes.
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
    returnValue: result.returnValue
      ? scValToNative(result.returnValue)
      : null,
  };
}

// ---- public API ----
export async function createPool({
  organizer,
  recipient,
  token,
  title,
  targetXlm,
  deadlineUnix,
}) {
  const { returnValue } = await writeCall(
    organizer,
    "create_pool",
    addr(organizer),
    addr(recipient),
    addr(token),
    str(title),
    i128(toStroops(targetXlm)),
    u64(deadlineUnix),
  );
  return Number(returnValue); // pool id
}

export async function contribute({ caller, poolId, amountXlm }) {
  return writeCall(
    caller,
    "contribute",
    u32(poolId),
    addr(caller),
    i128(toStroops(amountXlm)),
  );
}

export async function settle({ caller, poolId }) {
  return writeCall(caller, "settle", u32(poolId));
}

export async function refund({ caller, poolId }) {
  return writeCall(caller, "refund", u32(poolId), addr(caller));
}

export async function getPool({ caller, poolId }) {
  const p = await readCall(caller, "get_pool", u32(poolId));
  return {
    organizer: p.organizer,
    recipient: p.recipient,
    token: p.token,
    title: p.title,
    target: p.target,
    deadline: Number(p.deadline),
    total: p.total,
    settled: p.settled,
  };
}

export async function getContribution({ caller, poolId, who }) {
  return readCall(caller, "get_contribution", u32(poolId), addr(who));
}

export async function poolCount({ caller }) {
  const n = await readCall(caller, "pool_count");
  return Number(n);
}
