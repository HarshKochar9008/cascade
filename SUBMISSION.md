# Cascade: DoraHacks BUIDL

Copy each section into the matching field of the "Stellar Hacks: Full Orbit" form.

## Name

Cascade

## Tagline

Fund someone together, by the second, and leave whenever you like. A Stellar
contract holds the money, so nobody has to.

## Links

- Live app: https://cascade-stellar.vercel.app/
- Real transactions, no wallet needed: https://cascade-stellar.vercel.app/?view=try
- Source code: https://github.com/HarshKochar9008/cascade

## Images

- Logo: `demo/logo.png`
- Cover: `demo/cover.png`
- Screenshot: `demo/screenshot.png`

## Tags

Stellar, Soroban, Rust, USDC, Payments, DeFi, React, Varial

## Description

### The problem

Two everyday payments still depend on trusting someone.

**Collecting from a group.** One person holds everyone's money for the gift, the
cabin or the dinner. If the plan falls through, getting it back is up to them.

**Getting paid over time.** Salaries, subscriptions, vesting and grants arrive in
lumps, after the work is done. Until then, all you have is a promise.

### What Cascade does

Cascade puts a smart contract in the middle instead of a person.

**Pools** collect towards a target before a deadline.

- Share a link, and anyone with a Stellar wallet can chip in.
- If the target is met, anyone can trigger the payout, so it never waits for an
  absent organizer.
- If the deadline passes first, each person takes back exactly what they put in.

**Streams** pay one person continuously.

- The sender locks a deposit, and it unlocks to the recipient every second, with
  an optional locked period at the start.
- The recipient withdraws what has unlocked whenever they like.
- If the sender cancels, the recipient keeps what has unlocked and the sender gets
  the rest back.

**Pools that stream** combine the two, and they are what's new here.

- A group funds one person, who is then paid by the second.
- If the work stops, **any backer can leave on their own** and take back only their
  unspent share. There is no vote and no organizer to ask, and nobody else's money
  is affected.
- It fits people who are backed by many others: open-source maintainers, creators,
  community grants.

All of them work in **XLM or USDC**, so a salary or a shared bill can hold a steady value.

### Try it in a minute

1. Open the [walkthrough](https://cascade-stellar.vercel.app/?view=try). It needs no
   wallet: it makes three throwaway testnet accounts, then you open a pool, fill it,
   leave it and pay the recipient. Every step has a receipt on Stellar.
2. To use your own wallet, install [Varial](https://varialwallet.com/) (formerly
   Freighter), switch it to Testnet and connect. The app can fund a new wallet with test XLM.
3. Open a pool or a stream, then share its link.
4. To pay in USDC, choose "Add USDC to this wallet" in the wallet menu and get free
   test USDC from [Circle's faucet](https://faucet.circle.com/).

**If your wallet shows a warning:** it may say this site was flagged as malicious. It
gives no reason, and we believe it is a false positive: the source is public and the
app only uses testnet. The walkthrough needs no wallet. Otherwise, use a new
wallet that holds nothing else, or run the app from the source code.

### Proof on Stellar testnet

| What happened | Transaction |
| --- | --- |
| Streaming pool met its target and started paying | [e0ceeccd…](https://stellar.expert/explorer/testnet/tx/e0ceeccd5e33d1981d54802703ac72d08da30b690ca281046afddb4f20fd2d8a) |
| A backer left and got back only their unspent share | [92991d4d…](https://stellar.expert/explorer/testnet/tx/92991d4d3d3dd841d3227153d8dd94687b66ed154b4e9b5bf338ef6c7bc600e1) |
| The recipient collected the rest of that pool | [b522084a…](https://stellar.expert/explorer/testnet/tx/b522084aaee9be57e7984b254ba3c3e623dea0a01cedd196272cf88567cac1be) |
| Pool paid out after reaching its target | [949b8449…](https://stellar.expert/explorer/testnet/tx/949b844995262f55fe011b489357752e19ea185444efc4d086703afe7d92279c) |
| Contributor refunded after a missed deadline | [c321b130…](https://stellar.expert/explorer/testnet/tx/c321b130986b4be553da6b11c2d0d367154ed94044309c154f1c49028c2d8068) |
| Stream opened | [1b572276…](https://stellar.expert/explorer/testnet/tx/1b57227610f79b2c5a923b44eace0d0b3c0b0d7019035686136d4d062b7e7145) |
| Recipient withdrew from the stream | [b4aca0f1…](https://stellar.expert/explorer/testnet/tx/b4aca0f1d470cd0ad1d8c6959198759657f25133d391531969e144963f04a5cd) |
| Stream canceled and split | [e0ce6b91…](https://stellar.expert/explorer/testnet/tx/e0ce6b91f71d8911f369ec499e8c8cdf9b0fd0a46a664cf3a747ecc88cfd9aae) |
| Recipient collected USDC from a streaming pool | [06ed7b31…](https://stellar.expert/explorer/testnet/tx/06ed7b31c3d8e14ce2a8e03c9ae214bd8c9bc787d1245e7b86ff2525f81fa688) |
| Recipient withdrew USDC from a stream | [b97f5355…](https://stellar.expert/explorer/testnet/tx/b97f53558bb714143c3fb22125e27c91ef7a3c5d52bf0587657001424224c49b) |

Contracts:

- Pools: [`CA6RJWISJIY3JH2XGXI3JU2LV3OHBRKRIT2LU25IUDVO77AGMJQFHQAP`](https://stellar.expert/explorer/testnet/contract/CA6RJWISJIY3JH2XGXI3JU2LV3OHBRKRIT2LU25IUDVO77AGMJQFHQAP)
- Streams: [`CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL`](https://stellar.expert/explorer/testnet/contract/CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL)

### How it's built

- **Contracts:** two Soroban contracts in Rust, one for pools and one for streams.
- **App:** React and Vite, with Varial for signing.
- **Indexer:** a small read-only Node service that follows contract events so the
  app loads quickly. It holds no keys and cannot move funds. If it is down, the
  app reads the chain directly.

### Testing

58 contract tests, including attacks on both contracts: signing as someone else,
withdrawing twice, draining another pool or stream, overflow, and a malicious token that calls
back into the contract. The app and indexer have 28 more.

Streaming pools keep two running totals instead of looping over backers, so a call
costs the same for two backers or two thousand. Rounding always leaves the pool able
to pay everyone, which is checked against 60 random histories.

### Why Stellar

Splitting a dinner or withdrawing an hour's pay only makes sense when a transfer
costs almost nothing and settles in seconds. That is what Stellar is built for.

### Limits today

Cascade runs on testnet only, and the contracts have not been audited. A streaming
pool starts when its target is met, but backers can leave right after, so the
recipient is never promised the full amount.
