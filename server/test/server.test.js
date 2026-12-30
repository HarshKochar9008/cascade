import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, test } from "node:test";
import { accountFromChain } from "../../shared/ledger.js";
import { openDb } from "../src/db.js";
import { createApi } from "../src/http.js";
import { createIndexer } from "../src/indexer.js";

const A = `G${"A".repeat(55)}`;
const B = `G${"B".repeat(55)}`;
const cursorAt = (ledger) => `${(BigInt(ledger) << 32n).toString()}-0`;
const quiet = { error() {} };

const stream = (over) => ({
  id: 0, sender: A, recipient: B, token: "T", deposit: "170141183460469231731687303715884105727",
  start_time: 1, cliff_time: 1, end_time: 9, withdrawn: "0", canceled: false, canceled_at: 0,
  title: "Pay", kind: 1, ...over,
});
const pool = (over) => ({
  id: 0, organizer: A, recipient: A, token: "T", title: "Gift", target: "10", deadline: 9,
  total: "0", settled: false, stream_secs: 0, started_at: 0, active: "0", kept: "0", claimed: "0", ...over,
});
const event = (over) => ({
  id: "1", source: "pool", type: "contributed", refId: 0, actor: B, amount: "4", ledger: 150,
  at: 5, tx: "x", ...over,
});

// In-memory chain: tests mutate it, the indexer reads it.
function fakeChain() {
  const chain = { streams: [stream()], pools: [pool()], contributions: {}, pages: [], oldest: 100, latest: 200, calls: [], asked: [] };
  chain.server = { getHealth: async () => ({ oldestLedger: chain.oldest, latestLedger: chain.latest }) };
  chain.reader = {
    readAll: async (kind) => chain[`${kind}s`],
    read: async (kind, ids) => chain[`${kind}s`].filter((r) => ids.includes(r.id)),
    readContributions: async (pairs) => {
      chain.asked.push(pairs);
      return pairs.map((p) => ({ ...p, amount: chain.contributions[`${p.poolId}:${p.address}`] })).filter((r) => r.amount !== undefined);
    },
    readEvents: async (from) => {
      chain.calls.push(from);
      const next = chain.pages.shift();
      if (next instanceof Error) throw next;
      return next ?? { events: [], cursor: cursorAt(chain.latest), done: true };
    },
  };
  return chain;
}
const setup = (chain, db = openDb(":memory:"), contracts = { s: "1" }) =>
  ({ db, indexer: createIndexer({ db, reader: chain.reader, server: chain.server, contracts, pollMs: 1000, log: quiet }) });

test("snapshots state, then pages past empty event pages", async () => {
  const chain = fakeChain();
  chain.contributions[`0:${B}`] = "4";
  chain.pages = [
    { events: [], cursor: cursorAt(140), done: false },
    { events: [event()], cursor: cursorAt(200), done: true },
  ];
  const { db, indexer } = setup(chain);
  await indexer.sync();
  assert.deepEqual(chain.calls, [{ startLedger: 110 }, { cursor: cursorAt(140) }]);
  assert.equal(db.account(B).pools[0].mine, "4");
  assert.equal(db.activity(10)[0].title, "Gift");
  assert.equal(db.activity(10)[0].token, "T");
  assert.equal(indexer.status().ledger, 200);
});

test("keeps i128 amounts exact", async () => {
  const chain = fakeChain();
  const { db, indexer } = setup(chain);
  await indexer.sync();
  assert.equal(db.stream(0).deposit, "170141183460469231731687303715884105727");
  assert.equal(db.stream(0).canceled, false);
});

test("an event refreshes the row it touches and replays are harmless", async () => {
  const chain = fakeChain();
  const { db, indexer } = setup(chain);
  await indexer.sync();
  chain.pools = [pool({ total: "10", settled: true })];
  const page = { events: [event({ type: "settled", actor: null })], cursor: cursorAt(201), done: true };
  chain.pages = [page];
  await indexer.sync();
  chain.pages = [page];
  await indexer.sync();
  assert.equal(db.pool(0).settled, true);
  assert.equal(db.activity(10).length, 1);
});

test("leaving a streaming pool updates that backer's share", async () => {
  const chain = fakeChain();
  chain.contributions[`0:${B}`] = "4";
  chain.pages = [{ events: [event()], cursor: cursorAt(200), done: true }];
  const { db, indexer } = setup(chain);
  await indexer.sync();
  chain.contributions[`0:${B}`] = "0";
  chain.pools = [pool({ total: "10", stream_secs: 60, started_at: 5, active: "6", kept: "1", claimed: "1" })];
  chain.pages = [{ events: [event({ id: "2", type: "left", amount: "3" })], cursor: cursorAt(201), done: true }];
  await indexer.sync();
  const [saved] = db.account(B).pools;
  assert.deepEqual([saved.mine, saved.active, saved.kept, saved.claimed], ["0", "6", "1", "1"]);
});

test("a backer whose contribution is older than the events is found when they ask", async () => {
  const chain = fakeChain();
  chain.pools = [pool(), pool({ id: 1, title: "Not theirs" })];
  chain.contributions[`0:${B}`] = "4";
  const { db, indexer } = setup(chain);
  await indexer.sync();
  await Promise.all([indexer.lookup(B), indexer.lookup(B)]);
  assert.deepEqual(db.account(B), await accountFromChain(chain.reader, B));
  assert.equal(db.account(B).pools[0].mine, "4");

  chain.pages = [{ events: [event({ type: "settled", actor: null })], cursor: cursorAt(201), done: true }];
  await indexer.sync();
  assert.equal(db.activity(10, B).length, 1);
  chain.asked = [];
  await indexer.lookup(B);
  assert.equal(chain.asked.length, 0); // once is enough: events keep it current
});

test("a slow lookup never overwrites what an event has already updated", async () => {
  const chain = fakeChain();
  chain.contributions[`0:${B}`] = "4";
  const { db, indexer } = setup(chain);
  await indexer.sync();
  const read = chain.reader.readContributions;
  let release;
  chain.reader.readContributions = async (pairs) => { const rows = await read(pairs); await new Promise((r) => { release = r; }); return rows; };
  const slow = indexer.lookup(B);
  chain.reader.readContributions = read;
  chain.contributions[`0:${B}`] = "0";
  chain.pages = [{ events: [event({ type: "refunded" })], cursor: cursorAt(201), done: true }];
  await indexer.sync();
  release();
  await slow;
  assert.equal(db.account(B).pools[0].mine, "0");
});

test("a rebuilt index looks people up again and drops lookups from before", async () => {
  const chain = fakeChain();
  const { db, indexer } = setup(chain);
  await indexer.sync();
  await indexer.lookup(B);
  // They chip in during an outage that outlasts the events.
  chain.contributions[`0:${B}`] = "4";
  Object.assign(chain, { oldest: 5000, latest: 6000 });
  await indexer.sync();
  await indexer.lookup(B);
  assert.equal(db.account(B).pools[0].mine, "4");

  const C = `G${"C".repeat(55)}`;
  chain.contributions = { [`0:${C}`]: "7" };
  const read = chain.reader.readContributions;
  let release;
  chain.reader.readContributions = async (pairs) => { const rows = await read(pairs); await new Promise((r) => { release = r; }); return rows; };
  const old = indexer.lookup(C);
  chain.reader.readContributions = read;
  Object.assign(chain, { contributions: {}, oldest: 1, latest: 100 }); // testnet was wiped
  await indexer.sync();
  release();
  await assert.rejects(old);
  assert.equal(db.account(C).pools.length, 0);
});

test("lookups are limited, and a failed one can be tried again", async () => {
  const chain = fakeChain();
  chain.contributions[`0:${B}`] = "4";
  const { db, indexer } = setup(chain);
  await indexer.sync();
  const read = chain.reader.readContributions;
  chain.reader.readContributions = async () => { throw new Error("rpc down"); };
  await assert.rejects(indexer.lookup(B), /rpc down/);
  const waiting = [];
  chain.reader.readContributions = (pairs) => new Promise((r) => { waiting.push(() => r(read(pairs))); });
  const busy = Array.from("DEFGH", (c) => indexer.lookup(`G${c.repeat(55)}`));
  await assert.rejects(indexer.lookup(B), /too many/i);
  waiting.forEach((go) => go());
  await Promise.all(busy);
  chain.reader.readContributions = read;
  await indexer.lookup(B);
  assert.equal(db.account(B).pools[0].mine, "4");
});

test("an index file from an older version is rebuilt", () => {
  const dir = mkdtempSync(join(tmpdir(), "cascade-"));
  try {
    const path = join(dir, "index.db");
    const old = new DatabaseSync(path);
    old.exec("CREATE TABLE pools (id INTEGER PRIMARY KEY, organizer TEXT); INSERT INTO pools VALUES (1, 'x')");
    old.close();
    const db = openDb(path);
    assert.equal(db.counts().pools, 0);
    db.save({ pools: [pool()] });
    db.close();
    const again = openDb(path); // the current version is kept
    assert.equal(again.counts().pools, 1);
    again.close();
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a failed page leaves the cursor where it was", async () => {
  const chain = fakeChain();
  const { db, indexer } = setup(chain);
  await indexer.sync();
  chain.pages = [new Error("rpc down")];
  await assert.rejects(indexer.sync(), /rpc down/);
  assert.equal(db.getMeta("cursor"), cursorAt(200));
});

test("an outage longer than RPC retention triggers a new snapshot but keeps history", async () => {
  const chain = fakeChain();
  chain.pages = [{ events: [event()], cursor: cursorAt(200), done: true }];
  const { db, indexer } = setup(chain);
  await indexer.sync();
  Object.assign(chain, { oldest: 5000, latest: 6000, calls: [], streams: [stream(), stream({ id: 1 })] });
  await indexer.sync();
  assert.deepEqual(chain.calls[0], { startLedger: 5010 });
  assert.equal(db.counts().streams, 2);
  assert.equal(db.activity(10).length, 1);
});

test("a chain reset or different contracts clears the index", async () => {
  const chain = fakeChain();
  chain.pages = [{ events: [event()], cursor: cursorAt(90000), done: true }];
  const { db, indexer } = setup(chain);
  await indexer.sync();
  chain.streams = [];
  await indexer.sync();
  assert.deepEqual(db.counts(), { streams: 0, pools: 1 });
  assert.equal(db.activity(10).length, 0);

  chain.pools = [];
  await setup(chain, db, { s: "2" }).indexer.sync();
  assert.equal(db.counts().pools, 0);
});

test("activity can be limited to one account's payments", () => {
  const C = `G${"C".repeat(55)}`;
  const db = openDb(":memory:");
  db.save({
    streams: [stream()], pools: [pool({ organizer: C, recipient: C })],
    contributions: [{ poolId: 0, address: B, amount: "4" }],
    events: [event({ id: "1", type: "created", actor: C }), event({ id: "2", source: "stream", type: "created", actor: A })],
  });
  const ids = (account) => db.activity(10, account).map((e) => e.id);
  assert.deepEqual(ids(null), ["2", "1"]);
  assert.deepEqual(ids(A), ["2"]);
  assert.deepEqual(ids(B), ["2", "1"]);
  assert.deepEqual(ids(C), ["1"]);
});

let api, base, syncedAt, lookup;
before(async () => {
  const db = openDb(":memory:");
  db.save({ streams: [stream()], pools: [pool()], contributions: [{ poolId: 0, address: B, amount: "4" }], events: [event()] });
  api = createApi({ db, status: () => ({ syncedAt, ledger: 1, error: "secret detail" }), lookup: (address) => lookup(address), corsOrigin: "*", staticDir: import.meta.dirname, log: quiet, streamContract: "CS", poolContract: "CP" });
  await new Promise((r) => api.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${api.address().port}`;
});
after(() => api.close());
const get = async (path, init) => {
  const r = await fetch(base + path, init);
  return { status: r.status, body: await r.json() };
};

test("API names the contracts it follows, so the app can reject another deployment's data", async () => {
  syncedAt = Date.now() / 1000;
  const { headers } = await fetch(`${base}/api/stats`);
  assert.equal(headers.get("x-cascade-contracts"), "CS,CP");
  // Without this a browser on another origin can't read the header.
  assert.match(headers.get("access-control-expose-headers"), /x-cascade-contracts/i);
});

test("API refuses to serve a stale index and hides internal errors", async () => {
  syncedAt = null;
  assert.equal((await get("/api/stats")).status, 503);
  const h = await get("/api/health");
  assert.equal(h.body.ok, false);
  assert.ok(!JSON.stringify(h.body).includes("secret"));
});

test("API looks a person up before answering about them, and says so when it can't", async () => {
  syncedAt = Date.now() / 1000;
  const asked = [];
  lookup = async (address) => { asked.push(address); };
  await get(`/api/accounts/${B}`);
  await get(`/api/activity?account=${B}`);
  await get("/api/activity");
  await get("/api/accounts/x");
  assert.deepEqual(asked, [B, B]);
  lookup = async () => { throw new Error("secret detail"); };
  for (const path of [`/api/accounts/${B}`, `/api/activity?account=${B}`]) {
    const { status, body } = await get(path);
    assert.equal(status, 503); // the app then reads the chain instead
    assert.ok(!JSON.stringify(body).includes("secret"));
  }
  assert.equal((await get("/api/activity")).status, 200);
});

test("API returns rows and validates input", async () => {
  syncedAt = Date.now() / 1000;
  lookup = async () => {};
  assert.deepEqual((await get("/api/stats")).body, { streams: 1, pools: 1 });
  assert.equal((await get(`/api/accounts/${B}`)).body.streams.length, 1);
  assert.equal((await get("/api/activity?limit=5")).body[0].type, "contributed");
  for (const [path, code] of [["/api/accounts/x' OR 1=1", 400], ["/api/streams/-1", 400],
    ["/api/streams", 400], ["/api/pools/7", 404], ["/api/activity?limit=0", 400], ["/api/activity?account=x", 400], ["/api/nope", 404],
    ["/%2e%2e%2fpackage.json", 404], ["/%E0%A4%A", 400]]) {
    assert.equal((await get(path)).status, code, path);
  }
  assert.equal((await get("/api/stats", { method: "POST" })).status, 405);
});
