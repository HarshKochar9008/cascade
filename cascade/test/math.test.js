import assert from "node:assert/strict";
import { test } from "node:test";
import { fromStroops, toStroops } from "../../shared/amounts.js";
import { duration, xlm } from "../src/format.js";
import {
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
  const p = { target: "10", total: "4", deadline: 100, settled: false };
  assert.equal(poolStatus(p, 99), "open");
  assert.equal(poolStatus(p, 100), "missed");
  assert.equal(poolStatus({ ...p, total: "10" }, 500), "funded");
  assert.equal(poolStatus({ ...p, settled: true }, 500), "settled");
  assert.equal(poolProgress(p), 40);
  assert.equal(poolProgress({ ...p, total: "15" }), 100);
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
