import assert from "node:assert/strict";
import { test } from "node:test";
import { fromStroops, toStroops } from "../../shared/amounts.js";
import { duration, xlm } from "../src/format.js";
import {
  arrangeActivity, poolClaimable, poolReturn,
  poolProgress, poolStatus, streamStatus, vestedStroops, vestedXlm, withdrawableStroops,
} from "../src/math.js";

const s = {
  deposit: "1000", withdrawn: "100", start_time: 100, cliff_time: 150, end_time: 200,
  canceled: false, canceled_at: 0,
};

test("vesting matches the contract at its boundaries", () => {
  assert.deepEqual([100, 149, 150, 175, 200, 999].map((t) => vestedStroops(s, t)),
    [0n, 0n, 500n, 750n, 1000n, 1000n]);
  assert.equal(withdrawableStroops(s, 150), 400n);
  assert.equal(withdrawableStroops(s, 120), 0n);
  assert.equal(vestedXlm(s, 150), 0.00005);
});

test("a canceled stream stays frozen", () => {
  const c = { ...s, canceled: true, canceled_at: 160 };
  assert.equal(vestedStroops(c, 999), 600n);
  assert.equal(streamStatus(c, 999), "canceled");
});

test("stream status", () => {
  assert.deepEqual([50, 120, 160, 200].map((t) => streamStatus(s, t)),
    ["scheduled", "cliff", "streaming", "completed"]);
});

test("pool status: a funded pool never counts as missed", () => {
  const p = { target: "10", total: "4", deadline: 100, settled: false, stream_secs: 0, started_at: 0 };
  assert.equal(poolStatus(p, 99), "open");
  assert.equal(poolStatus(p, 100), "missed");
  assert.equal(poolStatus({ ...p, total: "10" }, 500), "funded");
  assert.equal(poolStatus({ ...p, settled: true }, 500), "settled");
  assert.equal(poolProgress(p), 40);
  assert.equal(poolProgress({ ...p, total: "15" }), 100);
});

test("a pool that pays by the second matches the contract", () => {
  // The contract's rounding test: 9 over 7 seconds, 3 from each of three backers.
  const p = {
    target: "9", total: "9", deadline: 100, settled: false, mine: "3",
    stream_secs: 7, started_at: 100, active: "9", kept: "0", claimed: "0",
  };
  assert.deepEqual([99, 100, 103, 107, 999].map((t) => poolClaimable(p, t)), [0n, 0n, 3n, 9n, 9n]);
  assert.deepEqual([100, 103, 107].map((t) => poolReturn(p, t)), [3n, 1n, 0n]);
  const oneLeft = { ...p, active: "6", kept: "2", claimed: "3" };
  assert.equal(poolClaimable(oneLeft, 103), 1n);
  assert.deepEqual([103, 107].map((t) => poolStatus(p, t)), ["streaming", "finished"]);
  assert.equal(poolStatus({ ...p, active: "0", kept: "6" }, 103), "stopped");
  assert.equal(poolReturn({ ...p, started_at: 0 }, 103), 0n);
});

test("amounts convert exactly", () => {
  for (const v of ["0", "1.5", "0.0000001", "922337203685.4775807"]) {
    assert.equal(fromStroops(toStroops(v)), v);
  }
  assert.equal(fromStroops(-5000000n), "-0.5");
  assert.equal(xlm(toStroops("1234567.5")), "1,234,567.5 XLM");
  assert.equal(duration(86400), "1 day");
  assert.equal(duration(-5), "0 seconds");
});

test("activity can be filtered and sorted without changing the original", () => {
  // Newest first, as loaded. 9 and 10 would swap if amounts were compared as text.
  const rows = [
    { id: "d", source: "pool", amount: "10" }, { id: "c", source: "stream", amount: "9" },
    { id: "b", source: "pool", amount: "10" }, { id: "a", source: "stream", amount: "90071992547409930" },
  ];
  const ids = (...args) => arrangeActivity(rows, ...args).map((e) => e.id).join("");
  assert.equal(ids("all", "newest"), "dcba");
  assert.equal(ids("all", "oldest"), "abcd");
  assert.equal(ids("all", "largest"), "adbc");
  assert.equal(ids("all", "smallest"), "cdba");
  assert.equal(ids("stream", "oldest"), "ac");
  assert.equal(ids("pool", "newest"), "db");
  assert.equal(rows.map((e) => e.id).join(""), "dcba");
});
