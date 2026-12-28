// Thin client over the Cascade streaming contract.
// Wallet, RPC and encoding helpers live in shared/stellar.js.
import { addr, i128, u32, u64, str, toStroops, readCall, writeCall } from "../../shared/stellar.js";
import { DECIMALS } from "./config.js";

export * from "../../shared/stellar.js";

// Number (XLM) from stroops — for charts/animation only, loses precision.
export function stroopsToNum(stroops) {
  return Number(BigInt(stroops)) / 10 ** DECIMALS;
}

// ---- public API ----
export async function createStream({
  sender,
  recipient,
  token,
  depositXlm,
  startUnix,
  cliffUnix,
  endUnix,
  title,
  kind,
}) {
  const { returnValue } = await writeCall(
    sender,
    "create_stream",
    addr(sender),
    addr(recipient),
    addr(token),
    i128(toStroops(depositXlm)),
    u64(startUnix),
    u64(cliffUnix),
    u64(endUnix),
    str(title),
    u32(kind),
  );
  return Number(returnValue); // stream id
}

export async function withdraw({ caller, streamId, amountStroops }) {
  return writeCall(caller, "withdraw", u32(streamId), i128(amountStroops));
}

export async function cancel({ caller, streamId }) {
  return writeCall(caller, "cancel", u32(streamId));
}

function normalizeStream(s, id) {
  return {
    id,
    sender: s.sender,
    recipient: s.recipient,
    token: s.token,
    deposit: s.deposit.toString(),
    start_time: Number(s.start_time),
    cliff_time: Number(s.cliff_time),
    end_time: Number(s.end_time),
    withdrawn: s.withdrawn.toString(),
    canceled: s.canceled,
    canceled_at: Number(s.canceled_at),
    title: s.title,
    kind: Number(s.kind),
  };
}

export async function getStream({ caller, streamId }) {
  const s = await readCall(caller, "get_stream", u32(streamId));
  return normalizeStream(s, streamId);
}

export async function streamCount({ caller }) {
  const n = await readCall(caller, "stream_count");
  return Number(n);
}

// Load every stream and tag each as incoming/outgoing for `me`.
export async function loadMyStreams({ caller }) {
  const count = await streamCount({ caller });
  const out = [];
  for (let i = 0; i < count; i++) {
    try {
      const s = await getStream({ caller, streamId: i });
      if (s.sender === caller || s.recipient === caller) {
        out.push({
          ...s,
          direction: s.recipient === caller ? "in" : "out",
        });
      }
    } catch {
      // skip unreadable/archived
    }
  }
  return out;
}

// ---- client-side vesting (mirrors the contract) for live display ----
export function vestedStroops(s, nowSec) {
  const t = s.canceled ? s.canceled_at : nowSec;
  const deposit = BigInt(s.deposit);
  if (t < s.cliff_time || t <= s.start_time) return 0n;
  if (t >= s.end_time) return deposit;
  const elapsed = BigInt(Math.floor(t - s.start_time));
  const duration = BigInt(s.end_time - s.start_time);
  return (deposit * elapsed) / duration;
}

// Continuous (sub-second) vested amount as a Number of XLM — for smooth UI only.
export function vestedXlmFloat(s, nowSecFloat) {
  const t = s.canceled ? s.canceled_at : nowSecFloat;
  const deposit = stroopsToNum(s.deposit);
  if (t < s.cliff_time || t <= s.start_time) return 0;
  if (t >= s.end_time) return deposit;
  return (deposit * (t - s.start_time)) / (s.end_time - s.start_time);
}

export function withdrawableStroops(s, nowSec) {
  const v = vestedStroops(s, nowSec) - BigInt(s.withdrawn);
  return v > 0n ? v : 0n;
}

// Rate in XLM per second.
export function ratePerSec(s) {
  const dur = s.end_time - s.start_time;
  if (dur <= 0) return 0;
  return stroopsToNum(s.deposit) / dur;
}
