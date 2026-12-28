import assert from "node:assert/strict";
import { test } from "node:test";
import { friendlyError, POOL_ERRORS, STREAM_ERRORS } from "../../shared/errors.js";

const text = (e, map) => friendlyError(e, map).message;

test("Freighter's error objects become readable text", () => {
  assert.match(text({ code: -4, message: "The user rejected this request." }), /declined/);
  assert.equal(text({ code: -1, message: "Wallet is locked" }), "Wallet is locked");
  assert.ok(!text({}).includes("[object"));
});

test("contract codes map per contract", () => {
  const sim = "HostError: Error(Contract, #5)\n\nEvent log (newest first): ...";
  assert.equal(text(sim, STREAM_ERRORS), STREAM_ERRORS[5]);
  assert.equal(text(sim, POOL_ERRORS), POOL_ERRORS[5]);
  assert.match(text("HostError: Error(Contract, #42)"), /code 42/);
});

test("token failures win over a contract code with the same number", () => {
  const sim = 'HostError: Error(Contract, #6)\nEvent log: ["account entry is missing", G...]';
  assert.match(text(sim, STREAM_ERRORS), /isn't active/);
  assert.match(text("HostError: Error(Contract, #10)\nbalance is not sufficient to spend"), /enough XLM/);
});
