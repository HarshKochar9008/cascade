// Client-side mirror of the contracts' rules, for live display only: the
// contracts decide what is actually paid.
import { stroopsToNum } from "../../shared/amounts.js";

export const nowSec = () => Date.now() / 1000;

const accruedUntil = (s, t) => (s.canceled ? s.canceled_at : t);

export function vestedStroops(s, now) {
  const t = accruedUntil(s, now);
  const deposit = BigInt(s.deposit);
  if (t < s.cliff_time || t <= s.start_time) return 0n;
  if (t >= s.end_time) return deposit;
  return (deposit * BigInt(Math.floor(t - s.start_time))) / BigInt(s.end_time - s.start_time);
}

export function withdrawableStroops(s, now) {
  const v = vestedStroops(s, now) - BigInt(s.withdrawn);
  return v > 0n ? v : 0n;
}

// Sub-second vested XLM as a Number, for the ticking counters.
export function vestedXlm(s, now) {
  const t = accruedUntil(s, now);
  const deposit = stroopsToNum(s.deposit);
  if (t < s.cliff_time || t <= s.start_time) return 0;
  if (t >= s.end_time) return deposit;
  return (deposit * (t - s.start_time)) / (s.end_time - s.start_time);
}

export const claimableXlm = (s, now) => Math.max(0, vestedXlm(s, now) - stroopsToNum(s.withdrawn));

export const ratePerDay = (s) =>
  (stroopsToNum(s.deposit) / Math.max(1, s.end_time - s.start_time)) * 86400;

export function streamStatus(s, now) {
  if (s.canceled) return "canceled";
  if (now >= s.end_time) return "completed";
  if (now < s.start_time) return "scheduled";
  return now < s.cliff_time ? "cliff" : "streaming";
}

export function streamProgress(s, now) {
  const p = (accruedUntil(s, now) - s.start_time) / (s.end_time - s.start_time);
  return Math.min(1, Math.max(0, p)) * 100;
}

export function poolStatus(p, now) {
  if (p.settled) return "settled";
  if (BigInt(p.total) >= BigInt(p.target)) return "funded";
  return now >= p.deadline ? "missed" : "open";
}

export function poolProgress(p) {
  const target = BigInt(p.target);
  return target > 0n ? Math.min(100, Number((BigInt(p.total) * 1000n) / target) / 10) : 0;
}

// `rows` arrive newest first; equal amounts keep that order.
export function arrangeActivity(rows, source, sort) {
  const kept = rows.filter((e) => source === "all" || e.source === source);
  if (sort === "oldest") return kept.reverse();
  if (sort === "newest") return kept;
  const sign = sort === "largest" ? -1 : 1;
  return kept.sort((a, b) => {
    const [x, y] = [BigInt(a.amount), BigInt(b.amount)];
    return x === y ? 0 : x < y ? -sign : sign;
  });
}
