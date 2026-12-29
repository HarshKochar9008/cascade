// Turns wallet, RPC and contract failures into sentences a person can act on.
export const POOL_ERRORS = {
  1: "That pool doesn't exist.",
  2: "This pool has already been paid out.",
  3: "This pool's deadline has passed, so it can't take more money.",
  4: "Refunds open once the deadline has passed.",
  5: "This pool hasn't reached its target yet.",
  6: "This pool has already reached its target.",
  7: "Enter an amount above zero.",
  8: "You have nothing to take back from this pool.",
  9: "The deadline has to be in the future.",
  10: "This pool pays by the second, so there's no single payout.",
  11: "This pool isn't paying by the second.",
  12: "There's nothing to collect yet.",
  13: "You have nothing left to take back from this pool.",
};

export const STREAM_ERRORS = {
  1: "That stream doesn't exist.",
  2: "Enter an amount above zero.",
  3: "Those dates don't work. The stream has to end in the future, after any locked period.",
  4: "There's nothing to withdraw yet.",
  5: "That's more than has been earned so far. Wait a few seconds and try again.",
  6: "This stream has already been canceled.",
  7: "You can't stream to your own wallet.",
};

const KNOWN = [
  // Token errors reuse the contracts' numbers, so match their text first.
  [/trustline (entry )?(is )?missing|Error\(Contract, #13\)/i, "That wallet hasn't added USDC yet, so it can't send or receive it. Its owner can add it from the wallet menu here."],
  [/account entry is missing|account missing/i, "The receiving wallet isn't active on testnet yet. It needs some test XLM first."],
  [/balance is not sufficient|not sufficient to spend|Error\(Contract, #10\)|txInsufficientBalance|tx_insufficient_balance/i, "This wallet doesn't have enough XLM or USDC for that. Some XLM always has to stay in it as Stellar's minimum balance."],
  [/account not found/i, "This wallet has no test XLM yet. Get some from the wallet menu first."],
  [/user (rejected|declined)|declined access/i, "You declined the request in Freighter. Nothing was sent."],
  [/failed to fetch|network ?error|load failed|timeout of/i, "Couldn't reach the Stellar network. Check your connection and try again."],
];

// Freighter reports errors as { code, message } objects, not Error instances.
export function errorText(e) {
  if (typeof e === "string") return e;
  return e?.message || "Something went wrong. Try again.";
}

export function friendlyError(e, contractErrors = {}) {
  const text = errorText(e);
  const known = KNOWN.find(([pattern]) => pattern.test(text));
  if (known) return new Error(known[1], { cause: e });
  const code = /Error\(Contract, #(\d+)\)/.exec(text)?.[1];
  if (code) {
    return new Error(contractErrors[code] ?? `The contract refused this (code ${code}).`, { cause: e });
  }
  return new Error(text.split("\n")[0], { cause: e });
}
