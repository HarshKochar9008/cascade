// Sample data for exploring without a wallet.
import { toStroops } from "../../shared/amounts.js";
import { TOKEN_ID, USDC } from "./config.js";

const ME = "GDEMO7CASCADESTREAMSONSTELLARTESTNETEXPLOREXYZ12GLC3";
const ACME = "GBOSSPAYROLLACMECOTREASURYQWERTY2ABCD3EFGH5IJKLMNOP";
const SAM = "GSAMROOMMATEWHOALWAYSPAYSONTIME4MNBVCXZASDFGHJKLQWER";
const DAY = 86400;
const DOLLARS = USDC?.contract ?? TOKEN_ID;
// The salary and the cabin are in USDC, the rest in XLM.
const tokenOf = (source, id) => (id === (source === "stream" ? 0 : 1) ? DOLLARS : TOKEN_ID);
export const DEMO_ADDRESS = ME;

export function demoAccount() {
  const now = Math.floor(Date.now() / 1000);
  const stream = (id, title, kind, sender, recipient, xlm, ago, days, taken = 0, cliff = 0) => ({
    id, title, kind, sender, recipient, token: tokenOf("stream", id), deposit: toStroops(xlm).toString(),
    start_time: now - ago * DAY, cliff_time: now + (cliff - ago) * DAY,
    end_time: now + (days - ago) * DAY, withdrawn: toStroops(taken).toString(),
    canceled: false, canceled_at: 0,
  });
  const pool = (id, title, organizer, target, total, mine, days, settled = false) => ({
    id, title, organizer, recipient: SAM, token: tokenOf("pool", id), target: toStroops(target).toString(),
    total: toStroops(total).toString(), mine: toStroops(mine).toString(),
    deadline: now + days * DAY, settled,
  });
  return {
    streams: [
      stream(0, "Engineering salary", 1, ACME, ME, 12000, 10, 30, 2500),
      stream(1, "Ecosystem grant", 4, ACME, ME, 5000, 3, 90),
      stream(2, "Cloud subscription", 2, ME, ACME, 600, 5, 30, 40),
      stream(3, "Founder vesting", 3, ME, SAM, 48000, 60, 365, 0, 90),
    ],
    pools: [
      pool(0, "Sam's birthday gift", ME, 250, 180, 40, 2),
      pool(1, "Cabin weekend", SAM, 900, 900, 150, 1),
      pool(2, "Team offsite dinner", ACME, 400, 220, 60, -1),
    ],
  };
}

export function demoActivity() {
  const now = Math.floor(Date.now() / 1000);
  const event = (id, source, type, refId, title, actor, xlm, ago) => ({
    id, source, type, refId, title, actor, token: tokenOf(source, refId), amount: toStroops(xlm).toString(), at: now - ago, tx: null,
  });
  return [
    event("5", "pool", "contributed", 0, "Sam's birthday gift", ME, 40, 900),
    event("4", "stream", "withdrawn", 0, "Engineering salary", ME, 2500, 2 * DAY),
    event("3", "stream", "created", 1, "Ecosystem grant", ACME, 5000, 3 * DAY),
    event("2", "pool", "created", 1, "Cabin weekend", SAM, 900, 4 * DAY),
    event("1", "stream", "created", 2, "Cloud subscription", ME, 600, 5 * DAY),
  ];
}
