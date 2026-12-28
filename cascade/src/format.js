import { fromStroops } from "../../shared/amounts.js";

export const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");

export function xlm(stroops) {
  const [whole, frac] = fromStroops(stroops).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  return `${grouped}${frac ? `.${frac}` : ""} XLM`;
}

export function duration(secs) {
  const s = Math.max(0, Math.floor(secs));
  for (const [size, unit] of [[86400, "day"], [3600, "hour"], [60, "minute"]]) {
    const n = Math.floor(s / size);
    if (n >= 1) return `${n} ${unit}${n === 1 ? "" : "s"}`;
  }
  return `${s} second${s === 1 ? "" : "s"}`;
}
