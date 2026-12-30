// Bulk, wallet-free reads of both contracts straight from ledger storage.
// The SDK is injected because shared/ has no node_modules: the browser app and
// the indexer each pass in their own copy.
const BATCH = 200; // getLedgerEntries limit
const EVENT_PAGE = 200;

const KINDS = {
  stream: { row: "Stream", count: "StreamCount" },
  pool: { row: "Pool", count: "PoolCount" },
};

function toStream(id, s) {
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
    title: String(s.title),
    kind: Number(s.kind),
  };
}

function toPool(id, p) {
  return {
    id,
    organizer: p.organizer,
    recipient: p.recipient,
    token: p.token,
    title: String(p.title),
    target: p.target.toString(),
    deadline: Number(p.deadline),
    total: p.total.toString(),
    settled: p.settled,
    stream_secs: Number(p.stream_secs),
    started_at: Number(p.started_at),
    active: p.active.toString(),
    kept: p.kept.toString(),
    claimed: p.claimed.toString(),
  };
}

// Each event keeps one headline amount and the address that acted.
function toEvent(source, raw, scValToNative) {
  const [type, refId, actor] = raw.topic.map(scValToNative);
  const v = scValToNative(raw.value) ?? {};
  const amount = v.amount ?? v.total ?? v.refunded ?? v.stream?.deposit ?? v.pool?.target ?? 0n;
  return {
    id: raw.id,
    source,
    type: String(type),
    refId: Number(refId),
    actor: actor ?? v.pool?.organizer ?? null,
    amount: amount.toString(),
    ledger: raw.ledger,
    at: Math.floor(Date.parse(raw.ledgerClosedAt) / 1000),
    tx: raw.txHash,
  };
}

export const cursorLedger = (cursor) => Number(BigInt(cursor.split("-")[0]) >> 32n);

// Every payment `address` is part of, newest first. The indexer has to give the same answer.
export async function accountFromChain(reader, address) {
  const [streams, pools] = await Promise.all([reader.readAll("stream"), reader.readAll("pool")]);
  const rows = await reader.readContributions(pools.map((p) => ({ poolId: p.id, address })));
  const mine = new Map(rows.map((r) => [r.poolId, r.amount]));
  return {
    streams: streams.filter((s) => s.sender === address || s.recipient === address).reverse(),
    pools: pools
      .filter((p) => p.organizer === address || p.recipient === address || mine.has(p.id))
      .map((p) => ({ ...p, mine: mine.get(p.id) ?? "0" }))
      .reverse(),
  };
}

export function createLedgerReader({ sdk, server, streamContract, poolContract }) {
  const { xdr, Address, nativeToScVal, scValToNative } = sdk;
  const contracts = { stream: streamContract, pool: poolContract };
  const u32 = (n) => nativeToScVal(n, { type: "u32" });

  const ledgerKey = (kind, name, ...args) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contracts[kind]).toScAddress(),
        key: nativeToScVal([nativeToScVal(name, { type: "symbol" }), ...args]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );

  // Returns [decoded key, decoded value] for every entry that exists.
  async function readKeys(keys) {
    const out = [];
    for (let i = 0; i < keys.length; i += BATCH) {
      const { entries } = await server.getLedgerEntries(...keys.slice(i, i + BATCH));
      for (const { val } of entries) {
        out.push([scValToNative(val.contractData.key), scValToNative(val.contractData.val)]);
      }
    }
    return out;
  }

  async function count(kind) {
    const { storage } = await server.getContractInstance(contracts[kind]);
    const row = (storage ?? []).find((e) => scValToNative(e.key)[0] === KINDS[kind].count);
    return row ? Number(scValToNative(row.val)) : 0;
  }

  async function read(kind, ids) {
    const rows = await readKeys(ids.map((id) => ledgerKey(kind, KINDS[kind].row, u32(id))));
    const map = kind === "stream" ? toStream : toPool;
    return rows.map(([key, value]) => map(Number(key[1]), value));
  }

  async function readAll(kind) {
    return read(kind, Array.from({ length: await count(kind) }, (_, i) => i));
  }

  // pairs: [{ poolId, address }]
  async function readContributions(pairs) {
    const keys = pairs.map((p) =>
      ledgerKey("pool", "Contribution", u32(p.poolId), new Address(p.address).toScVal()));
    const rows = await readKeys(keys);
    return rows.map(([key, amount]) => ({
      poolId: Number(key[1]), address: key[2], amount: amount.toString(),
    }));
  }

  // One page of events. RPC scans a limited ledger span per call, so an empty
  // page does not mean the end: keep going until `done`.
  async function readEvents(from) {
    const page = await server.getEvents({
      ...from,
      filters: [{ type: "contract", contractIds: Object.values(contracts) }],
      limit: EVENT_PAGE,
    });
    return {
      events: page.events.map((e) =>
        toEvent(String(e.contractId) === streamContract ? "stream" : "pool", e, scValToNative)),
      cursor: page.cursor,
      done: page.events.length < EVENT_PAGE && cursorLedger(page.cursor) >= page.latestLedger,
    };
  }

  return { count, read, readAll, readContributions, readEvents };
}
