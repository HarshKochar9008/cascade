// Wallet-signed calls to both contracts. Reads live in data.js.
import { addr, i128, u32, u64, str, toStroops, contractClient } from "../../shared/stellar.js";
import { STREAM_ERRORS } from "../../shared/errors.js";
import { createPoolClient } from "../../shared/pools.js";
import { POOL_CONTRACT_ID, STREAM_CONTRACT_ID } from "./config.js";

export {
  addUsdc,
  connectWallet,
  fundTestnetAccount,
  getBalance,
  newPracticeAccount,
  onTransaction,
  readWallet,
} from "../../shared/stellar.js";
export const { createPool, contribute, settle, refund, claim, leave } = createPoolClient(POOL_CONTRACT_ID);

const { writeCall } = contractClient(STREAM_CONTRACT_ID, STREAM_ERRORS);

export async function createStream({
  sender,
  recipient,
  token,
  amount,
  startUnix,
  cliffUnix,
  endUnix,
  title,
  kind,
}) {
  const { returnValue } = await writeCall(
    sender,
    "create_stream",
    addr(sender),
    addr(recipient),
    addr(token),
    i128(toStroops(amount)),
    u64(startUnix),
    u64(cliffUnix),
    u64(endUnix),
    str(title),
    u32(kind),
  );
  return Number(returnValue); // stream id
}

export async function withdraw({ caller, streamId, amountStroops }) {
  return writeCall(caller, "withdraw", u32(streamId), i128(amountStroops));
}

export async function cancel({ caller, streamId }) {
  return writeCall(caller, "cancel", u32(streamId));
}
