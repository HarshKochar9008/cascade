// Soroban client plumbing for the app.
// Reads use simulation; writes are signed with Varial (formerly Freighter) or a
// practice account, and submitted via RPC.
import {
  rpc,
  TransactionBuilder,
  Contract,
  Address,
  Asset,
  Keypair,
  Operation,
  nativeToScVal,
  scValToNative,
  xdr,
  BASE_FEE,
} from "@stellar/stellar-sdk";
import {
  isConnected,
  requestAccess,
  getAddress,
  getNetworkDetails,
  signTransaction,
} from "@stellar/varial-sdk";
import { errorText, friendlyError } from "./errors.js";
import { RPC_URL, NETWORK_PASSPHRASE, USDC } from "./network.js";

export { toStroops, fromStroops, stroopsToNum } from "./amounts.js";

export const server = new rpc.Server(RPC_URL, {
  allowHttp: RPC_URL.startsWith("http://"),
});

// ---- scval encoders ----
export const addr = (a) => new Address(a).toScVal();
export const i128 = (n) => nativeToScVal(BigInt(n), { type: "i128" });
export const u64 = (n) => nativeToScVal(BigInt(n), { type: "u64" });
export const u32 = (n) => nativeToScVal(Number(n), { type: "u32" });
export const str = (s) => nativeToScVal(String(s), { type: "string" });

// ---- wallet ----
export async function connectWallet() {
  if (!(await isConnected()).isConnected) {
    throw new Error("Varial not detected. Install the extension.");
  }
  const access = await requestAccess();
  if (access.error) throw friendlyError(access.error);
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

// The account and network selected in Varial right now. `address` is null when
// the wallet is locked or its current account hasn't approved this site.
export async function readWallet() {
  if (!(await isConnected()).isConnected) return { address: null, rightNetwork: true };
  const [address, details] = await Promise.all([getConnectedAddress(), getNetworkDetails()]);
  return {
    address,
    rightNetwork: !!details.error || details.networkPassphrase === NETWORK_PASSPHRASE,
  };
}

// Varial signs with whichever account is selected, whatever we ask for, so
// make sure it is still the one the transaction was built for.
async function assertWallet(caller) {
  const { address, rightNetwork } = await readWallet();
  if (!rightNetwork) {
    throw new Error(`Varial is on a different network. Switch it to ${IS_TESTNET ? "Testnet" : "the app's network"} and try again.`);
  }
  if (address !== caller) {
    throw new Error("Varial is using a different account, or is locked. Select the account shown here and try again.");
  }
}

// ---- practice accounts ----
// Throwaway testnet keys, held in memory only and gone when the page closes.
const practiceKeys = new Map();
export function newPracticeAccount() {
  if (!IS_TESTNET) throw new Error("Practice accounts are only available on testnet.");
  const pair = Keypair.random();
  practiceKeys.set(pair.publicKey(), pair);
  return pair.publicKey();
}

// ---- transaction progress ----
// Stages: "preparing", "signing", "confirming", then "done" (with the hash) or "failed".
const listeners = new Set();
export function onTransaction(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const report = (stage, hash = null) => listeners.forEach((fn) => fn({ stage, hash }));

// ---- balance ----
const BASE_RESERVE = 5_000_000n; // 0.5 XLM
const usdcAsset = USDC && new Asset("USDC", USDC.issuer);

// { total, spendable, usdc }, or null when the account doesn't exist yet. XLM is in
// stroops; `usdc` is null when the wallet hasn't added USDC. Both come from one
// request, so a network failure can't pass for a wallet without USDC.
export async function getBalance(address) {
  let entries;
  try {
    const accountId = Keypair.fromPublicKey(address).xdrAccountId();
    const keys = [xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }))];
    if (usdcAsset) {
      keys.push(xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({ accountId, asset: usdcAsset.toTrustLineXdrObject() })));
    }
    ({ entries } = await server.getLedgerEntries(...keys));
  } catch (e) {
    throw friendlyError(e);
  }
  const find = (type) => {
    const entry = entries.find(({ val }) => val.type === type);
    return entry && JSON.parse(JSON.stringify(entry.val.value));
  };
  const account = find("account");
  if (!account) return null;
  const total = BigInt(account.balance);
  const spendable = total - BASE_RESERVE * BigInt(2 + account.num_sub_entries);
  const line = find("trustline");
  return { total, spendable: spendable > 0n ? spendable : 0n, usdc: line ? BigInt(line.balance) : null };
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

const SIGNING_WINDOW = 180; // seconds, including the time to approve in the wallet
const CONFIRM_TIMEOUT = 60_000;

// Builds, signs and submits one operation, reporting progress along the way.
async function submit(caller, operation, prepare) {
  report("preparing");
  const practiceKey = practiceKeys.get(caller);
  if (!practiceKey) await assertWallet(caller);
  const account = await server.getAccount(caller);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(operation)
    .setTimeout(SIGNING_WINDOW)
    .build();

  const prepared = await prepare(tx);
  if (practiceKey) {
    prepared.sign(practiceKey);
    return send(prepared);
  }
  report("signing");
  const signed = await signTransaction(prepared.toXDR(), {
    networkPassphrase: NETWORK_PASSPHRASE,
    address: caller,
  });
  if (signed.error) throw signed.error;
  if (signed.signerAddress && signed.signerAddress !== caller) {
    throw new Error("Varial signed with a different account, so nothing was sent. Select the account shown here and try again.");
  }

  return send(TransactionBuilder.fromXDR(signed.signedTxXdr, NETWORK_PASSPHRASE));
}

async function send(signedTx) {
  const sent = await server.sendTransaction(signedTx);
  if (sent.status === "TRY_AGAIN_LATER") {
    throw new Error("The network is busy, so nothing was sent. Try again in a few seconds.");
  }
  if (sent.status === "ERROR") {
    throw new Error(`The network rejected this transaction: ${JSON.stringify(sent.errorResult)}`);
  }

  report("confirming", sent.hash);
  let result = await server.getTransaction(sent.hash);
  const deadline = Date.now() + CONFIRM_TIMEOUT;
  while (result.status === "NOT_FOUND" && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500));
    result = await server.getTransaction(sent.hash);
  }
  if (result.status === "NOT_FOUND") {
    throw new Error("The network is slow and this payment may still go through. Check Activity before trying again.");
  }
  if (result.status !== "SUCCESS") {
    // Usually a clash: the transaction is tied to the state it was built on, such
    // as the next free pool number, and someone else changed that first.
    const failed = new Error("That didn't go through, and no money moved. Someone else probably acted at the same moment. Try again.");
    throw Object.assign(failed, { clash: true });
  }
  report("done", sent.hash);
  return {
    hash: sent.hash,
    returnValue: result.returnValue ? scValToNative(result.returnValue) : null,
  };
}

// Stellar wallets have to opt in to a token before they can receive it.
export async function addUsdc(caller) {
  try {
    await submit(caller, Operation.changeTrust({ asset: usdcAsset }), async (tx) => tx);
  } catch (e) {
    report("failed");
    throw friendlyError(e);
  }
}

// Read and write helpers bound to one contract. `errors` maps its error codes to text.
export function contractClient(contractId, errors) {
  if (!contractId) {
    const missing = async () => {
      throw new Error("No contract is configured for this network.");
    };
    return { readCall: missing, writeCall: missing };
  }
  const contract = new Contract(contractId);

  // ---- read (simulate) ----
  async function readCall(caller, method, ...args) {
    const account = await server.getAccount(caller);
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(30)
      .build();

    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw friendlyError(sim.error, errors);
    return scValToNative(sim.result.retval);
  }

  // ---- write (sign + submit) ----
  async function writeCall(caller, method, ...args) {
    try {
      // prepareTransaction simulates and attaches footprint + resource fees.
      return await submit(caller, contract.call(method, ...args), (tx) => server.prepareTransaction(tx));
    } catch (e) {
      report("failed");
      throw friendlyError(e, errors);
    }
  }

  return { readCall, writeCall };
}
