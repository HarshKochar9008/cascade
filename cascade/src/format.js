import { fromStroops } from "../../shared/amounts.js";

export const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");

// Both XLM and USDC have 7 decimals on Stellar.
export function money(stroops, unit) {
  const [whole, frac] = fromStroops(stroops).split(".");
  const grouped = BigInt(whole).toLocaleString("en-US");
  return `${grouped}${frac ? `.${frac}` : ""} ${unit}`;
}

export const xlm = (stroops) => money(stroops, "XLM");

export function duration(secs) {
  const s = Math.max(0, Math.floor(secs));
  for (const [size, unit] of [[86400, "day"], [3600, "hour"], [60, "minute"]]) {
    const n = Math.floor(s / size);
    if (n >= 1) return `${n} ${unit}${n === 1 ? "" : "s"}`;
  }
  return `${s} second${s === 1 ? "" : "s"}`;
}
