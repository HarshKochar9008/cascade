// The walkthrough behind "Try it for real": three throwaway testnet accounts put
// the live pool contract through its paces, so nobody needs a wallet to check it.
import { toStroops } from "../../shared/amounts.js";

export const TARGET = "100";
export const PUTS = { you: "60", leo: "40" };
export const STREAM_SECS = 600;
const OPEN_SECS = 3600;

export const STEPS = [
  { run: "setUp", title: "Make three test accounts", button: "Set them up",
    text: "You and Leo want to fund Rio, who is building an app. Each of you gets a new account with free test money." },
  { run: "open", title: "Open a pool that pays by the second", button: "Open the pool",
    text: `The target is ${TARGET} XLM. Once it’s met, Rio is paid every second for ${STREAM_SECS / 60} minutes.` },
  { run: "chipIn", title: "Chip in together", button: "Chip in",
    text: `You put in ${PUTS.you} XLM and Leo puts in ${PUTS.leo}. That meets the target, so the money starts moving by itself.` },
  { run: "leave", title: "Change your mind", button: "Leave the pool",
    text: "Watch Rio earn for a moment, then leave. You get back everything not earned yet. Nobody votes, and Leo’s money keeps flowing." },
  { run: "collect", title: "Rio collects", button: "Collect as Rio",
    text: "Rio takes what has been earned so far, including your share up to the second you left." },
];

const MAX_TRIES = 4;
const wait = () => new Promise((r) => setTimeout(r, 500 + Math.random() * 2500));

// Two people acting at the same moment can make one transaction fail, with no
// money moved. Only that failure is safe to repeat without looking first.
async function retry(action, pause) {
  for (let tries = 1; ; tries += 1) {
    try {
      return await action();
    } catch (e) {
      if (!e.cause?.clash || tries === MAX_TRIES) throw e;
      await pause();
    }
  }
}

export function createPractice(api, { now = () => Math.floor(Date.now() / 1000), pause = wait } = {}) {
  const people = { you: api.newAccount(), leo: api.newAccount(), rio: api.newAccount() };
  const funded = new Set();
  let poolId = null;
  const load = () => api.loadPool(poolId, people.you);

  return {
    people,
    load,
    async setUp() {
      const results = await Promise.allSettled(Object.values(people).filter((a) => !funded.has(a))
        .map(async (a) => { await api.fund(a); funded.add(a); }));
      const failed = results.find((r) => r.status === "rejected");
      if (failed) throw failed.reason;
    },
    async open() {
      poolId = await retry(() => api.createPool({
        organizer: people.you, recipient: people.rio, title: "Rio’s app (practice)",
        target: TARGET, deadlineUnix: now() + OPEN_SECS, streamSecs: STREAM_SECS,
      }), pause);
      return load();
    },
    // One after the other: both change the same pool, so sent together one would fail.
    async chipIn() {
      for (const [who, amount] of Object.entries(PUTS)) {
        // After a failed try, someone may have paid already.
        const { mine } = await api.loadPool(poolId, people[who]);
        if (BigInt(mine) < toStroops(amount)) await api.contribute({ caller: people[who], poolId, amount });
      }
      return load();
    },
    async leave() {
      await api.leave({ caller: people.you, poolId });
      return load();
    },
    async collect() {
      await api.claim({ caller: people.rio, poolId });
      return load();
    },
  };
}
