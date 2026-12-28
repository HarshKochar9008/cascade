import { TESTNET, TESTNET_PASSPHRASE } from "../../shared/deployments.js";
import * as network from "../../shared/network.js";

// On testnet the public deployments are the default, so no .env is needed.
const known = network.NETWORK_PASSPHRASE === TESTNET_PASSPHRASE ? TESTNET : {};

export const STREAM_CONTRACT_ID = network.CONTRACT_ID || known.streamContract || "";
export const POOL_CONTRACT_ID =
  import.meta.env.VITE_POOL_CONTRACT_ID || known.poolContract || "";
export const TOKEN_ID = network.TOKEN_ID || known.token || "";
export const { USDC } = network;

// Anyone can make a token and call it money, so only these two are named.
const UNITS = { [TOKEN_ID]: "XLM", ...(USDC && { [USDC.contract]: "USDC" }) };
export const unitOf = (token) => UNITS[token] ?? "of an unknown token";

// Origin of the indexer API ("" = same origin). Unset in a production build,
// the app reads everything from the chain instead.
export const API_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "" : null);

// UI stream presets. The key is stored on-chain as a u32.
export const KINDS = {
  1: { label: "Payroll", days: 30, cliffDays: 0 },
  2: { label: "Subscription", days: 30, cliffDays: 0 },
  3: { label: "Vesting", days: 365, cliffDays: 90 },
  4: { label: "Grant", days: 90, cliffDays: 0 },
  0: { label: "Custom", days: 7, cliffDays: 0 },
};
