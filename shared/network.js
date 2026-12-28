// Network + deployment config, read from Vite env (each app's own .env).
import { TESTNET, TESTNET_PASSPHRASE } from "./deployments.js";

export const CONTRACT_ID = import.meta.env.VITE_CONTRACT_ID || "";
export const TOKEN_ID = import.meta.env.VITE_TOKEN_ID || "";
export const RPC_URL =
  import.meta.env.VITE_RPC_URL || "https://soroban-testnet.stellar.org";
export const NETWORK_PASSPHRASE =
  import.meta.env.VITE_NETWORK_PASSPHRASE ||
  TESTNET_PASSPHRASE;
// null on networks where it isn't set up.
export const USDC = NETWORK_PASSPHRASE === TESTNET_PASSPHRASE ? TESTNET.usdc : null;

export { DECIMALS } from "./amounts.js";
