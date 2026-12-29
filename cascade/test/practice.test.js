import assert from "node:assert/strict";
import { test } from "node:test";
import { createPractice, STEPS, TARGET } from "../src/practice.js";
import { toStroops } from "../../shared/amounts.js";

// A stand-in for the contract, keeping only what the walkthrough relies on.
function fakeChain() {
  const calls = [];
  const put = {};
  let accounts = 0;
  let failNext = null;
  const call = (name, args) => {
    if (failNext === name) { failNext = null; throw new Error("busy"); }
    calls.push([name, args]);
  };
  const pool = () => ({
    id: 7, total: Object.values(put).reduce((a, b) => a + b, 0n).toString(), kept: "0", claimed: "0",
    started_at: Object.values(put).reduce((a, b) => a + b, 0n) >= toStroops(TARGET) ? 1 : 0,
  });
  return {
    calls, put,
    fail: (name) => { failNext = name; },
    api: {
      newAccount: () => `G${accounts++}`,
      fund: async (a) => call("fund", a),
      createPool: async (args) => { call("createPool", args); return 7; },
      contribute: async ({ caller, amount }) => { call("contribute", { caller, amount }); put[caller] = (put[caller] ?? 0n) + toStroops(amount); },
      leave: async (args) => { call("leave", args); put[args.caller] = 0n; },
      claim: async (args) => call("claim", args),
      loadPool: async (id, who) => ({ ...pool(), mine: (put[who] ?? 0n).toString() }),
    },
  };
}

test("the walkthrough makes accounts, fills the pool, leaves and collects", async () => {
  const chain = fakeChain();
  const practice = createPractice(chain.api);
  for (const { run } of STEPS) await practice[run]();
  assert.deepEqual(chain.calls.map(([name]) => name),
    ["fund", "fund", "fund", "createPool", "contribute", "contribute", "leave", "claim"]);
  const { you, leo, rio } = practice.people;
  assert.equal(new Set([you, leo, rio]).size, 3);
  const [, opened] = chain.calls.find(([name]) => name === "createPool");
  assert.equal(opened.recipient, rio);
  assert.ok(opened.streamSecs > 0);
  assert.equal(chain.calls.find(([name]) => name === "leave")[1].caller, you);
});

test("the two contributions exactly meet the target", async () => {
  const chain = fakeChain();
  const practice = createPractice(chain.api);
  await practice.setUp();
  await practice.open();
  const pool = await practice.chipIn();
  assert.equal(pool.total, toStroops(TARGET).toString());
  assert.ok(pool.started_at);
});

test("trying again after a failure never pays or funds twice", async () => {
  const chain = fakeChain();
  const practice = createPractice(chain.api);
  chain.fail("fund");
  await assert.rejects(practice.setUp());
  await practice.setUp();
  assert.equal(chain.calls.filter(([name]) => name === "fund").length, 3);
  await practice.open();
  const pay = chain.api.contribute;
  let count = 0;
  chain.api.contribute = async (args) => { count += 1; if (count === 2) throw new Error("busy"); return pay(args); };
  await assert.rejects(practice.chipIn());
  await practice.chipIn();
  assert.equal(chain.put[practice.people.you], toStroops("60"));
  assert.equal(chain.put[practice.people.leo], toStroops("40"));
});

test("a clash with someone else's transaction is retried, other failures are not", async () => {
  const chain = fakeChain();
  const open = chain.api.createPool;
  let tries = 0;
  const failing = (error, times) => { tries = 0; return async (args) => { tries += 1; if (tries <= times) throw error; return open(args); }; };
  const practice = createPractice(chain.api, { pause: async () => {} });
  const clash = new Error("didn't go through", { cause: Object.assign(new Error("x"), { clash: true }) });
  chain.api.createPool = failing(clash, 2);
  assert.equal((await practice.open()).id, 7);
  assert.equal(tries, 3);
  chain.api.createPool = failing(clash, 99);
  await assert.rejects(practice.open());
  assert.equal(tries, 4);
  chain.api.createPool = failing(new Error("may still go through"), 1);
  await assert.rejects(practice.open());
  assert.equal(tries, 1);
});
