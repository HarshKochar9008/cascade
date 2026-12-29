import { cursorLedger } from "../../shared/ledger.js";

const unique = (xs) => [...new Set(xs)];

export function createIndexer({ db, reader, server, contracts, pollMs, log = console }) {
  const status = { syncedAt: null, ledger: null, error: null };
  const identity = JSON.stringify(contracts);
  let timer = null;
  let running = null;
  const stopping = new AbortController();

  // Read every stream, pool and known contribution, then follow events from the
  // oldest ledger RPC still has. Used on first run and after a long outage.
  async function snapshot(oldestLedger) {
    const [streams, pools, contributions] = await Promise.all([
      reader.readAll("stream"),
      reader.readAll("pool"),
      reader.readContributions(db.contributionKeys()),
    ]);
    db.save({ streams, pools, contributions, meta: { identity, start: oldestLedger, cursor: "" } });
  }

  async function sync() {
    const health = await server.getHealth();
    let cursor = db.getMeta("cursor");
    const otherContracts = db.getMeta("identity") !== identity;
    // Testnet is wiped periodically: a cursor from the future means a new chain.
    const chainReset = !!cursor && cursorLedger(cursor) > health.latestLedger + 1000;
    if (otherContracts || chainReset) db.reset();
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
    status: () => ({ ...status }),
    start: () => { running = loop(); },
    stop: async () => {
      stopping.abort();
      clearTimeout(timer);
      await running;
    },
  };
}
