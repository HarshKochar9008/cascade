// SQLite index of on-chain state. Everything here is derived from the ledger,
// so the file can be deleted at any time and is rebuilt on the next start.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Bump when a table changes: an older file is dropped and rebuilt.
const SCHEMA_VERSION = 2;
const TABLES = ["meta", "streams", "pools", "contributions", "events"];
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS streams (
  id INTEGER PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL, token TEXT NOT NULL,
  deposit TEXT NOT NULL, start_time INTEGER NOT NULL, cliff_time INTEGER NOT NULL,
  end_time INTEGER NOT NULL, withdrawn TEXT NOT NULL, canceled INTEGER NOT NULL,
  canceled_at INTEGER NOT NULL, title TEXT NOT NULL, kind INTEGER NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS streams_sender ON streams(sender);
CREATE INDEX IF NOT EXISTS streams_recipient ON streams(recipient);
CREATE TABLE IF NOT EXISTS pools (
  id INTEGER PRIMARY KEY, organizer TEXT NOT NULL, recipient TEXT NOT NULL, token TEXT NOT NULL,
  title TEXT NOT NULL, target TEXT NOT NULL, deadline INTEGER NOT NULL, total TEXT NOT NULL,
  settled INTEGER NOT NULL, stream_secs INTEGER NOT NULL, started_at INTEGER NOT NULL,
  active TEXT NOT NULL, kept TEXT NOT NULL, claimed TEXT NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS pools_organizer ON pools(organizer);
CREATE INDEX IF NOT EXISTS pools_recipient ON pools(recipient);
CREATE TABLE IF NOT EXISTS contributions (
  pool_id INTEGER NOT NULL, address TEXT NOT NULL, amount TEXT NOT NULL,
  PRIMARY KEY (pool_id, address)) STRICT;
CREATE INDEX IF NOT EXISTS contributions_address ON contributions(address);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY, source TEXT NOT NULL, type TEXT NOT NULL, ref_id INTEGER NOT NULL,
  actor TEXT, amount TEXT NOT NULL, ledger INTEGER NOT NULL, at INTEGER NOT NULL,
  tx TEXT NOT NULL) STRICT;
`;
// Amounts are TEXT because i128 does not fit SQLite's 64-bit integers.

const STREAM_COLS = ["id", "sender", "recipient", "token", "deposit", "start_time", "cliff_time",
  "end_time", "withdrawn", "canceled", "canceled_at", "title", "kind"];
const POOL_COLS = ["id", "organizer", "recipient", "token", "title", "target", "deadline", "total",
  "settled", "stream_secs", "started_at", "active", "kept", "claimed"];

const replace = (table, cols) =>
  `INSERT OR REPLACE INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`;
const values = (cols, row) =>
  cols.map((c) => (typeof row[c] === "boolean" ? Number(row[c]) : row[c]));
const asStream = (r) => r && { ...r, canceled: r.canceled === 1 };
const asPool = (r) => r && { ...r, settled: r.settled === 1 };

export function openDb(path) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  if (db.prepare("PRAGMA user_version").get().user_version !== SCHEMA_VERSION) {
    for (const t of TABLES) db.exec(`DROP TABLE IF EXISTS ${t}`);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
  db.exec(SCHEMA);

  const q = {
    getMeta: db.prepare("SELECT value FROM meta WHERE key = ?"),
    setMeta: db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)"),
    putStream: db.prepare(replace("streams", STREAM_COLS)),
    putPool: db.prepare(replace("pools", POOL_COLS)),
    putContribution: db.prepare(replace("contributions", ["pool_id", "address", "amount"])),
    addContribution: db.prepare("INSERT OR IGNORE INTO contributions (pool_id, address, amount) VALUES (?, ?, ?)"),
    putEvent: db.prepare(
      "INSERT OR IGNORE INTO events (id, source, type, ref_id, actor, amount, ledger, at, tx) VALUES (?,?,?,?,?,?,?,?,?)"),
    stream: db.prepare("SELECT * FROM streams WHERE id = ?"),
    pool: db.prepare("SELECT * FROM pools WHERE id = ?"),
    streamsOf: db.prepare("SELECT * FROM streams WHERE sender = ?1 OR recipient = ?1 ORDER BY id DESC"),
    poolsOf: db.prepare(`SELECT p.*, COALESCE(c.amount, '0') AS mine FROM pools p
      LEFT JOIN contributions c ON c.pool_id = p.id AND c.address = ?1
      WHERE p.organizer = ?1 OR p.recipient = ?1 OR c.address IS NOT NULL ORDER BY p.id DESC`),
    poolIds: db.prepare("SELECT id FROM pools"),
    contributionKeys: db.prepare("SELECT pool_id AS poolId, address FROM contributions"),
    activity: db.prepare(`SELECT e.id, e.source, e.type, e.ref_id AS refId, e.actor, e.amount,
      e.ledger, e.at, e.tx, COALESCE(s.title, p.title) AS title,
      COALESCE(s.token, p.token) AS token FROM events e
      LEFT JOIN streams s ON e.source = 'stream' AND s.id = e.ref_id
      LEFT JOIN pools p ON e.source = 'pool' AND p.id = e.ref_id
      WHERE ?2 IS NULL OR e.actor = ?2 OR ?2 IN (s.sender, s.recipient, p.organizer, p.recipient)
        OR (e.source = 'pool' AND EXISTS
          (SELECT 1 FROM contributions c WHERE c.pool_id = e.ref_id AND c.address = ?2))
      ORDER BY e.id DESC LIMIT ?1`),
    counts: db.prepare(
      "SELECT (SELECT COUNT(*) FROM streams) AS streams, (SELECT COUNT(*) FROM pools) AS pools"),
  };

  function tx(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }

  return {
    getMeta: (key) => q.getMeta.get(key)?.value ?? null,
    poolIds: () => q.poolIds.all().map((r) => r.id),
    contributionKeys: () => q.contributionKeys.all(),
    // Never replaces a row: one that is already here came from a newer event.
    addContributions: (rows) =>
      tx(() => {
        for (const c of rows) q.addContribution.run(c.poolId, c.address, c.amount);
      }),
    // Rows and cursor commit together, so a crash can never skip an event.
    save: ({ streams = [], pools = [], contributions = [], events = [], meta = {} }) =>
      tx(() => {
        for (const s of streams) q.putStream.run(...values(STREAM_COLS, s));
        for (const p of pools) q.putPool.run(...values(POOL_COLS, p));
        for (const c of contributions) q.putContribution.run(c.poolId, c.address, c.amount);
        for (const e of events) {
          q.putEvent.run(e.id, e.source, e.type, e.refId, e.actor, e.amount, e.ledger, e.at, e.tx);
        }
        for (const [k, v] of Object.entries(meta)) q.setMeta.run(k, String(v));
      }),
    reset: () =>
      tx(() => {
        for (const t of TABLES) db.exec(`DELETE FROM ${t}`);
      }),
    stream: (id) => asStream(q.stream.get(id)) ?? null,
    pool: (id) => asPool(q.pool.get(id)) ?? null,
    account: (address) => ({
      streams: q.streamsOf.all(address).map(asStream),
      pools: q.poolsOf.all(address).map(asPool),
    }),
    activity: (limit, account = null) => q.activity.all(limit, account),
    counts: () => ({ ...q.counts.get() }),
    close: () => db.close(),
  };
}
