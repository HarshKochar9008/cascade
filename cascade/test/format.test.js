import assert from "node:assert/strict";
import { test } from "node:test";
import { money, xlm } from "../src/format.js";

test("xlm groups thousands and keeps every decimal", () => {
  assert.equal(xlm(0n), "0 XLM");
  assert.equal(xlm(1n), "0.0000001 XLM");
  assert.equal(xlm(9_990_000_000n), "999 XLM");
  assert.equal(xlm("12345678901234567"), "1,234,567,890.1234567 XLM");
});

test("money names the currency it is given", () => {
  assert.equal(money("125000000", "USDC"), "12.5 USDC");
});
