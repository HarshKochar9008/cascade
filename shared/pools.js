// Client for the pool contract.
import { POOL_ERRORS } from "./errors.js";
import { addr, i128, u32, u64, str, toStroops, contractClient } from "./stellar.js";

export function createPoolClient(contractId) {
  const { readCall, writeCall } = contractClient(contractId, POOL_ERRORS);

  async function createPool({
    organizer,
    recipient,
    token,
    title,
    target,
    deadlineUnix,
    streamSecs = 0,
  }) {
    const { returnValue } = await writeCall(
      organizer,
      "create_pool",
      addr(organizer),
      addr(recipient),
      addr(token),
      str(title),
      i128(toStroops(target)),
      u64(deadlineUnix),
      u64(streamSecs),
    );
    return Number(returnValue); // pool id
  }

  async function contribute({ caller, poolId, amount }) {
    return writeCall(
      caller,
      "contribute",
      u32(poolId),
      addr(caller),
      i128(toStroops(amount)),
    );
  }

  async function settle({ caller, poolId }) {
    return writeCall(caller, "settle", u32(poolId));
  }

  async function refund({ caller, poolId }) {
    return writeCall(caller, "refund", u32(poolId), addr(caller));
  }

  async function claim({ caller, poolId }) {
    return writeCall(caller, "claim", u32(poolId));
  }

  async function leave({ caller, poolId }) {
    return writeCall(caller, "leave", u32(poolId), addr(caller));
  }

  async function getPool({ caller, poolId }) {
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

  async function getContribution({ caller, poolId, who }) {
    return readCall(caller, "get_contribution", u32(poolId), addr(who));
  }

  async function poolCount({ caller }) {
    const n = await readCall(caller, "pool_count");
    return Number(n);
  }

  return { createPool, contribute, settle, refund, claim, leave, getPool, getContribution, poolCount };
}
