# <img src="cascade/src/logo.svg" width="36" alt=""> Cascade — pool and stream money on Stellar

![Cascade](demo/cover.png)

[![CI](https://github.com/HarshKochar9008/cascade/actions/workflows/ci.yml/badge.svg)](https://github.com/HarshKochar9008/cascade/actions/workflows/ci.yml)

Three ways to move money, all held by smart contracts instead of a middleman:

- **Pools** collect from a group. If the target is met, anyone can trigger the
  payout. If the deadline passes first, everyone takes back exactly what they
  put in.
- **Streams** pay one person by the second: payroll, subscriptions, vesting with
  a locked period, and grants. Cancel at any time and the split is exact.
- **Pools that stream** do both. A group funds one person, who is paid by the
  second, and **any backer can leave at any time and take back only their own
  unspent share**. No vote, no organizer, no effect on anyone else.

All of them work in **XLM or USDC**.

🌐 **[Try it live →](https://cascade-stellar.vercel.app/)**
· **[Try the real contract, no wallet →](https://cascade-stellar.vercel.app/?view=try)**
(Stellar testnet · [Varial](https://varialwallet.com/), formerly Freighter, to use your own wallet)

> **For judges:** the [walkthrough](https://cascade-stellar.vercel.app/?view=try)
> takes about a minute and needs no wallet. It makes three throwaway accounts,
> then opens a pool, fills it, leaves it and pays the recipient, with a receipt
> for every transaction. To run it from source: `npm start`.
>
> If you connect a wallet instead, it may warn that this site was flagged as
> malicious. It gives no reason, and we believe it is a false positive: the full
> source is in this repo and the app only uses testnet. Use a new wallet that
> holds nothing else.

> Built for **Stellar Hacks: Full Orbit**. Soroban smart contract + a live React
> dashboard, on Stellar testnet.

**Live on testnet:**

- Streams: [`CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL`](https://stellar.expert/explorer/testnet/contract/CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL)
  — a full create → accrue → withdraw cycle has been exercised on-chain.
- Pools: [`CA6RJWISJIY3JH2XGXI3JU2LV3OHBRKRIT2LU25IUDVO77AGMJQFHQAP`](https://stellar.expert/explorer/testnet/contract/CA6RJWISJIY3JH2XGXI3JU2LV3OHBRKRIT2LU25IUDVO77AGMJQFHQAP)
  — a payout, a refund, a stream and a backer leaving have all been exercised on-chain.
- See one running: [a pool paying USDC by the second](https://cascade-stellar.vercel.app/?pool=3)
  and [an open one you can chip in to](https://cascade-stellar.vercel.app/?pool=4).

## Demo

![Pools in the Cascade app](demo/screenshot.png)

---

## Why streaming

Payments today are discrete and backward-looking: you work a month, then get
paid; you prepay a year of SaaS; equity vests in quarterly cliffs you can't
touch between. **Streaming makes money continuous and forward-looking.** The
moment work happens, value is already moving. No invoices, no "payment terms,"
no trusting a counterparty to pay you later — the funds are locked in a contract
and vest to you by the second.

This is a real, growing category (Superfluid, Sablier on EVM). Cascade brings it
to **Stellar**, whose entire reason for existing is fast, cheap value transfer.

## How it works

One contract is a registry of many streams. Each stream locks a `deposit` and
vests it linearly from `start` to `end`, with an optional `cliff`:

| Action | Who | Effect |
| --- | --- | --- |
| `create_stream` | sender | locks the full deposit, returns a stream id |
| `withdraw` | recipient | pulls any amount up to what has vested so far |
| `cancel` | sender | stops the stream — recipient keeps vested, sender refunded the rest |

```
vested(t) = 0                              if t < cliff
          = deposit                        if t ≥ end
          = deposit · (t − start)/(end − start)   otherwise
withdrawable = vested(t) − already_withdrawn
```

**Solvency invariant:** the contract's balance always equals
`Σ (deposit − withdrawn − refunded)`. It never pays out more than was deposited,
and the sender and recipient can never jointly claim more than the deposit.

One primitive expresses **payroll, subscriptions, vesting, and grants.**

### Pools

A second contract is a registry of many pools, each with a recipient, a target
and a deadline:

| Action | Who | Effect |
| --- | --- | --- |
| `create_pool` | organizer | opens the pool, returns an id to share as a link |
| `contribute` | anyone | pays in until the target is met or the deadline passes |
| `settle` | anyone | once the target is met, pays everything to the recipient |
| `refund` | contributor | after a missed deadline, returns their exact amount |
| `claim` | anyone | pays the recipient what a streaming pool has earned them |
| `leave` | contributor | stops their funding, returns their own unspent share |

### Pools that stream

Crowdfunding makes you choose between trusting someone with all the money up
front and voting on milestones. Cascade does neither: set `stream_secs` when you
open a pool, and the contribution that meets the target starts paying the
recipient by the second. From then on each backer holds their own off switch.

```
earned(t)      = kept + active · elapsed / stream_secs
leave: kept   += ⌈contribution · elapsed / stream_secs⌉     goes to the recipient
       active −= contribution                               the rest goes back
```

- **Constant cost.** Every contribution behaves as its own stream, but only two
  running totals are stored, so no call ever loops over the backers.
- **Always solvent.** `earned` rounds down and `leave` rounds up. Rounded the
  other way, a claim followed by a departure could leave the pool a unit short;
  a test covers exactly that case, and another replays 60 random histories.
- **Proof:** [target met, stream starts](https://stellar.expert/explorer/testnet/tx/e0ceeccd5e33d1981d54802703ac72d08da30b690ca281046afddb4f20fd2d8a),
  [a backer leaves](https://stellar.expert/explorer/testnet/tx/92991d4d3d3dd841d3227153d8dd94687b66ed154b4e9b5bf338ef6c7bc600e1),
  [the recipient collects the rest](https://stellar.expert/explorer/testnet/tx/b522084aaee9be57e7984b254ba3c3e623dea0a01cedd196272cf88567cac1be).

**Know the limit:** the target only decides when a stream starts. A backer can meet
it and leave right away, so a streaming pool doesn't promise the recipient the
full amount. The other backers can leave just as freely.

## What's live

- Contract deployed and verified end-to-end on **Stellar testnet**.
- A real 10-XLM stream was created on-chain, accrued per second, and the
  recipient withdrew mid-stream ([create tx](https://stellar.expert/explorer/testnet/tx/a95f382512cd9cadd5613458f2b088ed54c55c779d13bb9fa1935bdb3ec87e85),
  [withdraw tx](https://stellar.expert/explorer/testnet/tx/116677a58cc4757ee87ae9d66fbde84ff1e96772e3026e9d70b3271ead0556a0)).
- A live React dashboard with **per-second ticking balances**, incoming/outgoing
  streams, a create flow with presets, and a shareable single-stream view.

## Project layout

```
cascade/                 React + Vite app: pools and streams in one place
├── src/contract.js       wallet-signed calls to both contracts
├── src/data.js           reads: indexer first, straight from the chain otherwise
├── src/math.js           client-side vesting and pool rules, for live display
└── src/*.jsx             landing page, streams, pools, activity, new payment
server/                  Optional read-only indexer + API (Node, SQLite)
├── src/indexer.js        follows contract events, re-reads what changed
├── src/db.js             the index; safe to delete, rebuilt from the chain
└── src/http.js           JSON API, and serves cascade/dist when it is built
shared/                  Stellar client, bulk ledger reader, amounts, contract ids
contracts/stream/        Cascade streaming contract (Rust / Soroban)
├── src/lib.rs            create_stream / withdraw / cancel + views
├── src/test.rs           9 functional tests (vesting, cliff, cancel, guards)
└── src/security.rs       9 adversarial tests (auth, conservation, reentrancy)
contracts/pool/          Pool contract, first released as v1
├── src/lib.rs            create_pool / contribute / settle / refund / claim / leave
├── src/test.rs           17 functional tests (lifecycle, deadlines, edge cases)
├── src/streaming.rs      9 tests of streaming pools (leaving, rounding, random histories)
└── src/security.rs       14 adversarial tests (auth, theft, overflow, reentrancy)
```

> **Versions.** `v1` (tag) introduced group payment pools and `v2` added
> streaming payments. The app in `cascade/` now covers both. Both contracts are
> deployed on testnet.

## How to run

You need [Node](https://nodejs.org) 24 or newer. From the repo's main folder:

```bash
npm start                # installs the app and opens http://localhost:5173
```

No wallet, `.env` or Rust needed: the app uses the contracts already on testnet.
Choose **Try it, no wallet** to use them right away. `npm test` runs the app and
indexer tests.

### Contracts

```bash
rustup target add wasm32v1-none
cargo test --workspace                       # 58 tests
stellar contract build
```

### App

```bash
cd cascade
npm install              # testnet contract ids are built in; .env is optional
npm run dev              # http://localhost:5173
```

### Indexer (optional)

The app works without it by reading the chain directly. The indexer makes loading
independent of how many payments exist, and keeps activity older than the roughly
7 days that Stellar RPC retains. It holds no keys and cannot move funds.

```bash
cd server
npm install
npm start                # http://localhost:8787, proxied by the app's dev server
npm test
```

To serve everything from one process, build the app with `VITE_API_URL= npm run build`
in `cascade/`, then open the indexer's address.

Connect [Varial](https://varialwallet.com/) on **Testnet**, open a stream,
and watch it flow. Fresh wallet? The app funds it from Friendbot in one click.

To pay in USDC, choose **Add USDC to this wallet** in the wallet menu, then get
free test USDC from [Circle's faucet](https://faucet.circle.com/) (pick Stellar
Testnet). Anyone you pay in USDC has to add it to their wallet too.

## Contract reference

```rust
create_stream(sender, recipient, token, deposit: i128,
              start_time: u64, cliff_time: u64, end_time: u64,
              title: String, kind: u32) -> u32
withdraw(stream_id: u32, amount: i128)   // recipient; up to vested − withdrawn
cancel(stream_id: u32)                     // sender; fair split, instant refund
get_stream(stream_id) -> Stream
vested_amount(stream_id) -> i128
withdrawable(stream_id) -> i128
stream_count() -> u32

create_pool(organizer, recipient, token, title: String, target: i128,
            deadline: u64, stream_secs: u64) -> u32   // 0 pays all at once
contribute(pool_id: u32, from, amount: i128)
settle(pool_id: u32)                       // lump-sum pool, target met
refund(pool_id: u32, from)                 // target missed
claim(pool_id: u32)                        // streaming pool; pays the recipient
leave(pool_id: u32, from)                  // streaming pool; own unspent share
get_pool(pool_id) -> Pool
get_contribution(pool_id, who) -> i128
claimable(pool_id) -> i128
pool_count() -> u32
```

Amounts are in the token's smallest unit (stroops for XLM; 1 XLM = 10⁷ stroops).
The contracts accept any Stellar asset. The app offers XLM and Circle's testnet
USDC, both through their Stellar Asset Contracts and both with 7 decimals.

## Quality & security

- `cargo test -p cascade-stream` — **18 tests**: 9 functional (linear vesting,
  cliff gating, fair cancel, conservation, guards) and 9 adversarial
  (`src/security.rs`).
- `cargo test -p cascade-pool` — **40 tests**: 17 functional, 14 adversarial and
  9 for streaming pools.
- `cargo clippy --all-targets -D warnings` — clean. `cargo fmt --check` — clean.
- **Effects-before-interaction** (check-effects-interactions) on every token
  transfer; the recipient's withdrawal is credited before payout.
- Storage TTL management so long-dated streams never archive out from under users.

### Attacks the test suite proves are defended

- **Authorization** — only the recipient can `withdraw`, only the sender can
  `cancel`; an attacker signing instead is rejected.
- **Double-spend** — a second withdraw past what's vested, or after a full
  withdrawal, is rejected; no stream pays out twice.
- **Fair cancellation** — recipient gets exactly the vested amount, sender gets
  exactly the remainder; their claims always sum to the deposit, never more.
- **Cross-stream isolation** — draining one stream can't touch another's funds.
- **Reentrancy** — a malicious token that re-enters mid-payout is rejected by
  Soroban's host-level re-entry guard; the call reverts with no partial state.
  Check-effects-interactions is defense-in-depth on top.

## License

[MIT](LICENSE)

## Deploy

- **Backend (Render):** create a Blueprint from this repo; `render.yaml` holds the
  settings. It needs no secrets.
- **App (Vercel):** import this repo and keep the root directory as is;
  `vercel.json` holds the settings. Set `VITE_API_URL` to the Render URL, without
  a trailing slash, then redeploy. Without it the app reads the chain directly.
