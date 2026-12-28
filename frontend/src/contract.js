// The pools-only app's client: shared Stellar helpers plus the pool contract calls.
import { createPoolClient } from "../../shared/pools.js";
import { CONTRACT_ID } from "./config.js";

export * from "../../shared/stellar.js";
export const {
  createPool,
  contribute,
  settle,
  refund,
  getPool,
  getContribution,
  poolCount,
} = createPoolClient(CONTRACT_ID);
