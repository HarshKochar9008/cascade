// XLM <-> stroops. Pure, so it runs in the browser, the indexer and tests.
export const DECIMALS = 7;
const UNIT = 10n ** BigInt(DECIMALS);

export function toStroops(amountXlm) {
  const [whole, frac = ""] = String(amountXlm).split(".");
  const fracPadded = (frac + "0".repeat(DECIMALS)).slice(0, DECIMALS);
  return BigInt(whole || "0") * UNIT + BigInt(fracPadded || "0");
}

export function fromStroops(stroops) {
  const v = BigInt(stroops);
  const abs = v < 0n ? -v : v;
  let frac = (abs % UNIT).toString().padStart(DECIMALS, "0");
  while (frac.endsWith("0")) frac = frac.slice(0, -1);
  const s = frac ? `${abs / UNIT}.${frac}` : `${abs / UNIT}`;
  return v < 0n ? `-${s}` : s;
}

// Number (XLM) from stroops, for charts/animation only: loses precision.
export function stroopsToNum(stroops) {
  return Number(BigInt(stroops)) / 10 ** DECIMALS;
}
