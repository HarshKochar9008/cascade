export * from "../../shared/network.js";

// UI stream presets. kind is stored on-chain as a u32.
export const KINDS = {
  0: { label: "Custom", icon: "sparkle" },
  1: { label: "Payroll", icon: "wallet" },
  2: { label: "Subscription", icon: "repeat" },
  3: { label: "Vesting", icon: "lock" },
  4: { label: "Grant", icon: "gift" },
};
