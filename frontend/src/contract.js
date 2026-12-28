// Thin client over the BuzzSplit Soroban contract.
// Wallet, RPC and encoding helpers live in shared/stellar.js.
import { addr, i128, u32, u64, str, toStroops, readCall, writeCall } from "../../shared/stellar.js";

export * from "../../shared/stellar.js";

// ---- public API ----
export async function createPool({
  organizer,
  recipient,
  token,
  title,
  targetXlm,
  deadlineUnix,
}) {
  const { returnValue } = await writeCall(
    organizer,
    "create_pool",
    addr(organizer),
    addr(recipient),
    addr(token),
    str(title),
    i128(toStroops(targetXlm)),
    u64(deadlineUnix),
  );
  return Number(returnValue); // pool id
}

export async function contribute({ caller, poolId, amountXlm }) {
  return writeCall(
    caller,
    "contribute",
    u32(poolId),
    addr(caller),
    i128(toStroops(amountXlm)),
  );
}

export async function settle({ caller, poolId }) {
  return writeCall(caller, "settle", u32(poolId));
}

export async function refund({ caller, poolId }) {
  return writeCall(caller, "refund", u32(poolId), addr(caller));
}

export async function getPool({ caller, poolId }) {
  const p = await readCall(caller, "get_pool", u32(poolId));
  return {
    organizer: p.organizer,
    recipient: p.recipient,
    token: p.token,
    title: p.title,
    target: p.target,
    deadline: Number(p.deadline),
    total: p.total,
    settled: p.settled,
  };
}

export async function getContribution({ caller, poolId, who }) {
  return readCall(caller, "get_contribution", u32(poolId), addr(who));
}

export async function poolCount({ caller }) {
  const n = await readCall(caller, "pool_count");
  return Number(n);
}
