# Cascade: DoraHacks BUIDL

Copy each section into the matching field of the "Stellar Hacks: Full Orbit" form.

## Name

Cascade

## Tagline

Pool money with a group, or pay someone by the second. A Stellar contract holds
the funds, so nobody has to.

## Links

- Live app: https://cascade-stellar.vercel.app/
- Demo, no wallet needed: https://cascade-stellar.vercel.app/?demo=1
- Source code: https://github.com/HarshKochar9008/cascade

## Images

- Logo: `demo/logo.png`
- Cover: `demo/cover.png`
- Screenshot: `demo/screenshot.png`

## Tags

Stellar, Soroban, Rust, USDC, Payments, DeFi, React, Freighter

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

Both work in **XLM or USDC**, so a salary or a shared bill can hold a steady value.

### Try it in a minute

1. Open the [demo](https://cascade-stellar.vercel.app/?demo=1) to look around with
   sample data.
2. For real testnet payments, install [Freighter](https://www.freighter.app/),
   switch it to Testnet and connect. The app can fund a new wallet with test XLM.
3. Open a pool or a stream, then share its link.
4. To pay in USDC, choose "Add USDC to this wallet" in the wallet menu and get free
   test USDC from [Circle's faucet](https://faucet.circle.com/).

**If Freighter shows a warning:** it may say this site was flagged as malicious. It
gives no reason, and we believe it is a false positive: the source is public and the
app only uses testnet. The demo needs no wallet. For real payments, use a new
Freighter wallet that holds nothing else, or run the app from the source code.

### Proof on Stellar testnet

| What happened | Transaction |
| --- | --- |
| Pool paid out after reaching its target | [c86dfe7b…](https://stellar.expert/explorer/testnet/tx/c86dfe7b46b2ec06fc4dd21eb1f5f0e58efb5890c7855150ef731bd35dd2e062) |
| Contributor refunded after a missed deadline | [3796b9d6…](https://stellar.expert/explorer/testnet/tx/3796b9d6946d917b48a5381f45e8c45b341a8fa52ed877af33c8e7008c074c4e) |
| Stream opened | [1b572276…](https://stellar.expert/explorer/testnet/tx/1b57227610f79b2c5a923b44eace0d0b3c0b0d7019035686136d4d062b7e7145) |
| Recipient withdrew from the stream | [b4aca0f1…](https://stellar.expert/explorer/testnet/tx/b4aca0f1d470cd0ad1d8c6959198759657f25133d391531969e144963f04a5cd) |
| Stream canceled and split | [e0ce6b91…](https://stellar.expert/explorer/testnet/tx/e0ce6b91f71d8911f369ec499e8c8cdf9b0fd0a46a664cf3a747ecc88cfd9aae) |
| Pool paid out in USDC | [560a6c04…](https://stellar.expert/explorer/testnet/tx/560a6c04c38507dd159a1e8c591afde86c0558c9dbcd8ee282f965b0e5dd736e) |
| Recipient withdrew USDC from a stream | [b97f5355…](https://stellar.expert/explorer/testnet/tx/b97f53558bb714143c3fb22125e27c91ef7a3c5d52bf0587657001424224c49b) |

Contracts:

- Pools: [`CBZ46J46LYZQ4FOUMOCBJHWAR6KCSGJPTWH4ACLTIZL5VQ43XXP6E4FE`](https://stellar.expert/explorer/testnet/contract/CBZ46J46LYZQ4FOUMOCBJHWAR6KCSGJPTWH4ACLTIZL5VQ43XXP6E4FE)
- Streams: [`CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL`](https://stellar.expert/explorer/testnet/contract/CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL)

### How it's built

- **Contracts:** two Soroban contracts in Rust, one for pools and one for streams.
- **App:** React and Vite, with Freighter for signing.
- **Indexer:** a small read-only Node service that follows contract events so the
  app loads quickly. It holds no keys and cannot move funds. If it is down, the
  app reads the chain directly.

### Testing

49 contract tests, 23 of them on security: signing as someone else, withdrawing
twice, draining another pool or stream, overflow, and a malicious token that calls
back into the contract. The app and indexer have 20 more.

### Why Stellar

Splitting a dinner or withdrawing an hour's pay only makes sense when a transfer
costs almost nothing and settles in seconds. That is what Stellar is built for.

### Limits today

Cascade runs on testnet only, and the contracts have not been audited.
