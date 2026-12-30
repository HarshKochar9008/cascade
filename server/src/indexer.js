import { cursorLedger } from "../../shared/ledger.js";

const unique = (xs) => [...new Set(xs)];
// Anyone can ask about any address, and each new one costs a read from the chain.
const MAX_LOOKUPS = 5; // at the same time
const MAX_REMEMBERED = 10_000;

export function createIndexer({ db, reader, server, contracts, pollMs, log = console }) {
  const status = { syncedAt: null, ledger: null, error: null };
  const identity = JSON.stringify(contracts);
  let timer = null;
  let running = null;
  const stopping = new AbortController();
  let lookups = new Map(); // address -> its lookup, replaced whenever the index is rebuilt
  let looking = 0;

  // Read every stream, pool and known contribution, then follow events from the
  // oldest ledger RPC still has. Used on first run and after a long outage.
  async function snapshot(oldestLedger) {
    const [streams, pools, contributions] = await Promise.all([
      reader.readAll("stream"),
      reader.readAll("pool"),
      reader.readContributions(db.contributionKeys()),
    ]);
    db.save({ streams, pools, contributions, meta: { identity, start: oldestLedger, cursor: "" } });
    lookups = new Map();
  }

  async function findContributions(address, current) {
    looking += 1;
    try {
      const rows = await reader.readContributions(db.poolIds().map((poolId) => ({ poolId, address })));
      if (current !== lookups) throw new Error("The index was rebuilt during this lookup");
      db.addContributions(rows);
    } finally {
      looking -= 1;
    }
  }

  // The contract keeps no list of backers, and RPC forgets events after about 7
  // days. So an address is looked up the first time someone asks about it, and
  // events keep it current from then on.
  async function lookup(address) {
    const current = lookups;
    if (!current.has(address)) {
      if (looking >= MAX_LOOKUPS) throw new Error("Too many lookups at once");
      if (current.size >= MAX_REMEMBERED) current.clear();
      const found = findContributions(address, current);
      current.set(address, found);
      found.catch(() => current.delete(address));
    }
    return current.get(address);
  }

  async function sync() {
    const health = await server.getHealth();
    let cursor = db.getMeta("cursor");
    const otherContracts = db.getMeta("identity") !== identity;
    // Testnet is wiped periodically: a cursor from the future means a new chain.
    const chainReset = !!cursor && cursorLedger(cursor) > health.latestLedger + 1000;
    if (otherContracts || chainReset) {
      db.reset();
      lookups = new Map();
    }
    const gap = !!cursor && cursorLedger(cursor) < health.oldestLedger;
    if (otherContracts || chainReset || gap || cursor === null) {
      await snapshot(health.oldestLedger);
      cursor = "";
    }

    for (let done = false; !done && !stopping.signal.aborted;) {
      // Leave headroom: the oldest ledger can expire between the two calls.
      const start = Math.max(Number(db.getMeta("start")), health.oldestLedger) + 10;
      const page = await reader.readEvents(cursor ? { cursor } : { startLedger: start });
      const ids = (source) =>
        unique(page.events.filter((e) => e.source === source).map((e) => e.refId));
      const contributors = new Map(page.events
        .filter((e) => ["contributed", "refunded", "left"].includes(e.type))
        .map((e) => [`${e.refId}:${e.actor}`, { poolId: e.refId, address: e.actor }]));
      const [streams, pools, contributions] = await Promise.all([
        reader.read("stream", ids("stream")),
        reader.read("pool", ids("pool")),
        reader.readContributions([...contributors.values()]),
      ]);
      db.save({ streams, pools, contributions, events: page.events, meta: { cursor: page.cursor } });
      ({ cursor, done } = page);
    }
    status.ledger = cursorLedger(cursor);
    status.syncedAt = Math.floor(Date.now() / 1000);
    status.error = null;
  }

  async function loop() {
    let delay = pollMs;
    try {
      await sync();
    } catch (e) {
      status.error = e?.message ?? String(e);
      log.error(`[indexer] sync failed, retrying: ${status.error}`);
      delay = pollMs * 3;
    }
    if (!stopping.signal.aborted) timer = setTimeout(() => { running = loop(); }, delay);
  }

  return {
    sync,
    lookup,
    status: () => ({ ...status }),
    start: () => { running = loop(); },
    stop: async () => {
      stopping.abort();
      clearTimeout(timer);
      await running;
    },
  };
}
