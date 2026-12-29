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

const poolElapsed = (p, t) => Math.min(p.stream_secs, Math.max(0, t - p.started_at));

// What a pool that pays by the second has earned its recipient, claimed or not.
export function poolEarned(p, now) {
  if (!p.started_at) return 0n;
  return BigInt(p.kept) + (BigInt(p.active) * BigInt(Math.floor(poolElapsed(p, now)))) / BigInt(p.stream_secs);
}

export const poolClaimable = (p, now) => {
  const v = poolEarned(p, now) - BigInt(p.claimed);
  return v > 0n ? v : 0n;
};

// The same as a sub-second Number, for the ticking counters.
export const poolEarnedLive = (p, now) =>
  (p.started_at ? stroopsToNum(p.kept) + (stroopsToNum(p.active) * poolElapsed(p, now)) / p.stream_secs : 0);

export const poolClaimableLive = (p, now) => Math.max(0, poolEarnedLive(p, now) - stroopsToNum(p.claimed));

export const poolRatePerDay = (p) => (stroopsToNum(p.active) / Math.max(1, p.stream_secs)) * 86400;

// How much of the money raised is still unspent, as a percentage.
export function poolUnspent(p, now) {
  const total = stroopsToNum(p.total);
  return total > 0 ? (stroopsToNum(p.active) * (1 - poolElapsed(p, now) / p.stream_secs) * 100) / total : 0;
}

// What a backer gets back by leaving now. Rounds against them, like the contract.
export function poolReturn(p, now) {
  const mine = BigInt(p.mine ?? 0);
  if (!p.started_at) return 0n;
  const secs = BigInt(p.stream_secs);
  return mine - (mine * BigInt(Math.floor(poolElapsed(p, now))) + secs - 1n) / secs;
}

export function poolStatus(p, now) {
  if (p.started_at) {
    if (BigInt(p.active) === 0n) return "stopped";
    return now >= p.started_at + p.stream_secs ? "finished" : "streaming";
  }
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
