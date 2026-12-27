// Network + deployment config, read from Vite env (cascade/.env).
export const CONTRACT_ID = import.meta.env.VITE_CONTRACT_ID || "";
export const TOKEN_ID = import.meta.env.VITE_TOKEN_ID || "";
export const RPC_URL =
  import.meta.env.VITE_RPC_URL || "https://soroban-testnet.stellar.org";
export const NETWORK_PASSPHRASE =
  import.meta.env.VITE_NETWORK_PASSPHRASE ||
  "Test SDF Network ; September 2015";

// XLM has 7 decimals. Amounts on-chain are in stroops (1 XLM = 10^7 stroops).
export const DECIMALS = 7;

// UI stream presets. kind is stored on-chain as a u32.
export const KINDS = {
  0: { label: "Custom", icon: "sparkle" },
  1: { label: "Payroll", icon: "wallet" },
  2: { label: "Subscription", icon: "repeat" },
  3: { label: "Vesting", icon: "lock" },
  4: { label: "Grant", icon: "gift" },
};
