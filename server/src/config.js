import { fileURLToPath } from "node:url";
import { TESTNET } from "../../shared/deployments.js";

const path = (rel) => fileURLToPath(new URL(rel, import.meta.url));

function int(name, fallback, min) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) throw new Error(`${name} must be an integer >= ${min}`);
  return n;
}

export const config = {
  port: int("PORT", 8787, 0),
  host: process.env.HOST || "127.0.0.1",
  dbPath: process.env.DB_PATH || path("../data/index.db"),
  rpcUrl: process.env.RPC_URL || "https://soroban-testnet.stellar.org",
  pollMs: int("POLL_MS", 5000, 1000),
  corsOrigin: process.env.CORS_ORIGIN || "*",
  streamContract: process.env.STREAM_CONTRACT_ID || TESTNET.streamContract,
  poolContract: process.env.POOL_CONTRACT_ID || TESTNET.poolContract,
  staticDir: path("../../cascade/dist"),
};
