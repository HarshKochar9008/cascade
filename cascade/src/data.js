// Reads. The indexer answers when it is available and current; otherwise, and
// right after a transaction, the same data comes straight from the chain.
import { Address, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { CONTRACTS_HEADER, contractsTag } from "../../shared/deployments.js";
import { createLedgerReader } from "../../shared/ledger.js";
import { server } from "../../shared/stellar.js";
import { API_URL, POOL_CONTRACT_ID, STREAM_CONTRACT_ID } from "./config.js";

const API_TIMEOUT = 4000;
const RETRY_API_AFTER = 30_000;
const ACTIVITY_LIMIT = 50;

const chain = createLedgerReader({
  sdk: { Address, nativeToScVal, scValToNative, xdr },
  server,
  streamContract: STREAM_CONTRACT_ID,
  poolContract: POOL_CONTRACT_ID,
});

let apiDownUntil = 0;

async function viaApi(path, fromChain) {
  if (API_URL === null || Date.now() < apiDownUntil) return fromChain();
  try {
    const res = await fetch(`${API_URL}/api/${path}`, { signal: AbortSignal.timeout(API_TIMEOUT) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (res.headers.get(CONTRACTS_HEADER) !== contractsTag(STREAM_CONTRACT_ID, POOL_CONTRACT_ID)) {
      throw new Error("it follows other contracts");
    }
    return await res.json();
  } catch (e) {
    console.warn(`Indexer unavailable (${e.message}); reading from the chain.`);
    apiDownUntil = Date.now() + RETRY_API_AFTER;
    return fromChain();
  }
}

async function accountFromChain(address) {
  const [streams, pools] = await Promise.all([chain.readAll("stream"), chain.readAll("pool")]);
  const rows = await chain.readContributions(pools.map((p) => ({ poolId: p.id, address })));
  const mine = new Map(rows.map((r) => [r.poolId, r.amount]));
  return {
    streams: streams.filter((s) => s.sender === address || s.recipient === address).reverse(),
    pools: pools
      .filter((p) => p.organizer === address || p.recipient === address || mine.has(p.id))
      .map((p) => ({ ...p, mine: mine.get(p.id) ?? "0" }))
      .reverse(),
  };
}

export function loadAccount(address, { fresh = false } = {}) {
  const fromChain = () => accountFromChain(address);
  return fresh ? fromChain() : viaApi(`accounts/${address}`, fromChain);
}

export const loadCounts = () =>
  viaApi("stats", async () => {
    const [streams, pools] = await Promise.all([chain.count("stream"), chain.count("pool")]);
    return { streams, pools };
  });

async function activityFromChain(account) {
  const { oldestLedger } = await server.getHealth();
  const events = [];
  let from = { startLedger: oldestLedger + 10 };
  for (let done = false; !done;) {
    const page = await chain.readEvents(from);
    events.push(...page.events);
    from = { cursor: page.cursor };
    ({ done } = page);
  }
  let rows = events.reverse();
  if (account) {
    const { streams, pools } = await accountFromChain(account);
    const mine = new Set([...streams.map((s) => `stream${s.id}`), ...pools.map((p) => `pool${p.id}`)]);
    rows = rows.filter((e) => mine.has(e.source + e.refId));
  }
  const recent = rows.slice(0, ACTIVITY_LIMIT);
  const ids = (source) => [...new Set(recent.filter((e) => e.source === source).map((e) => e.refId))];
  const [streams, pools] = await Promise.all([
    chain.read("stream", ids("stream")), chain.read("pool", ids("pool")),
  ]);
  const payments = new Map([
    ...streams.map((s) => [`stream${s.id}`, s]), ...pools.map((p) => [`pool${p.id}`, p]),
  ]);
  return recent.map((e) => {
    const { title = null, token = null } = payments.get(e.source + e.refId) ?? {};
    return { ...e, title, token };
  });
}

// Everyone's activity, or only payments `account` is part of.
export const loadActivity = (account = null) =>
  viaApi(`activity?limit=${ACTIVITY_LIMIT}${account ? `&account=${account}` : ""}`, () => activityFromChain(account));

// Shared links always read the chain: one small request, never stale.
export async function loadStream(id) {
  const [stream] = await chain.read("stream", [id]);
  if (!stream) throw new Error(`Stream #${id} doesn't exist. Check the link.`);
  return stream;
}

export async function loadPool(id, address) {
  const [[pool], rows] = await Promise.all([
    chain.read("pool", [id]),
    address ? chain.readContributions([{ poolId: id, address }]) : [],
  ]);
  if (!pool) throw new Error(`Pool #${id} doesn't exist. Check the link.`);
  return { ...pool, mine: rows[0]?.amount ?? "0" };
}
