// Soroban client plumbing shared by the BuzzSplit and Cascade frontends.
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
} from "./network.js";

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

// ---- scval encoders ----
export const addr = (a) => new Address(a).toScVal();
export const i128 = (n) => nativeToScVal(BigInt(n), { type: "i128" });
export const u64 = (n) => nativeToScVal(BigInt(n), { type: "u64" });
export const u32 = (n) => nativeToScVal(Number(n), { type: "u32" });
export const str = (s) => nativeToScVal(String(s), { type: "string" });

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
    // Friendbot returns 400 if the account already exists — that's fine.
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
export async function readCall(caller, method, ...args) {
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
export async function writeCall(caller, method, ...args) {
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
