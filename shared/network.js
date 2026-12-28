// Network + deployment config, read from Vite env (each app's own .env).
export const CONTRACT_ID = import.meta.env.VITE_CONTRACT_ID || "";
export const TOKEN_ID = import.meta.env.VITE_TOKEN_ID || "";
export const RPC_URL =
  import.meta.env.VITE_RPC_URL || "https://soroban-testnet.stellar.org";
export const NETWORK_PASSPHRASE =
  import.meta.env.VITE_NETWORK_PASSPHRASE ||
  "Test SDF Network ; September 2015";

export { DECIMALS } from "./amounts.js";
