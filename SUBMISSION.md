# Cascade pools — DoraHacks submission pack

Copy-paste material for the "Full Orbit" BUIDL submission. Fill the repo + video
links where marked `<…>`.

---

## Tagline (one line)

Group payment pools that settle on Stellar — one shareable link, trustless
refunds if the goal isn't met.

## Elevator pitch (3–4 sentences)

Splitting a group cost — a gift, rent, a shared booking — still runs on
screenshots, IOUs and "I'll pay you back." Cascade replaces the organizer's
trust with a Soroban contract: contributors keep custody until the goal is met,
funds move to the recipient in a single on-chain settlement, and if the deadline
passes short of target everyone pulls their exact amount back. No accounts, no
custodian, no chasing — just a wallet and a link.

## The problem

- Collecting money from a group is coordination-heavy and trust-heavy.
- Custodial "pot" apps hold the funds, charge fees, and can freeze or fail.
- There's no guarantee contributors get refunded if a collection falls through.

## The solution

A single Soroban contract acts as a registry of many pools. Each pool holds a
recipient, a token, a funding target and a deadline:

- **contribute** — anyone pays in; the contract tracks each address's exact share.
- **settle** — permissionless once the target is met; pays the full balance to
  the recipient. A pool never stalls on an absent organizer.
- **refund** — after a missed deadline, each contributor reclaims their own funds;
  a row is zeroed before payout, so no pool can be drained twice.

Identity is the wallet, so a pool is just a `?pool=<id>` link you share.

## How it's built

- **Smart contract:** Rust / Soroban SDK 30, deployed to Stellar testnet.
  Typed errors, typed `#[contractevent]`s, per-contributor accounting, storage
  TTL management, reentrancy-safe transfers, works with any Stellar asset
  (defaults to native XLM via the Stellar Asset Contract).
- **Frontend:** React + Vite, Freighter wallet, `@stellar/stellar-sdk` RPC
  client that builds, simulates, signs and submits contract calls.
- **Tests:** 31 tests — 17 functional (lifecycle, guards, edge cases) and 14 adversarial
  (auth bypass, impersonation, double-spend, cross-pool theft, overflow,
  reentrancy, fund-conservation invariant). Clippy + cargo-audit + npm-audit
  clean.

## What's live

- Contract deployed on testnet:
  `CBZ46J46LYZQ4FOUMOCBJHWAR6KCSGJPTWH4ACLTIZL5VQ43XXP6E4FE`
- Verified on-chain end to end: create → contribute → settle (`settled → true`).
- Explorer: https://stellar.expert/explorer/testnet/contract/CBZ46J46LYZQ4FOUMOCBJHWAR6KCSGJPTWH4ACLTIZL5VQ43XXP6E4FE

## Maps to judging criteria

- **Working product (30):** deployed and exercised on-chain; full dApp runs locally.
- **Innovation (25):** permissionless settlement + guaranteed self-service refunds;
  shareable-link pools with wallet-as-identity.
- **Market fit (25):** group payments is Stellar's core use case; universal pain,
  no sign-up friction.
- **Code quality (20):** typed errors, reentrancy-safe refund ordering, full test
  suite, documented contract interface.

## Links to fill in

- Live demo: https://harshkochar9008.github.io/cascade/
- GitHub repo: https://github.com/HarshKochar9008/cascade
- Demo video: `<youtube/loom url>`
- Live frontend (optional, if deployed): `<url>`

---

## 90-second demo video script

> Record your screen with the frontend (`npm run dev`) + Freighter on **Testnet**.
> You'll need two browser profiles (or two Freighter accounts) to play organizer
> and contributor convincingly — or just narrate one wallet as "everyone."

1. **(0:00–0:15) Problem.** "Splitting a group gift means chasing people for
   money and trusting whoever holds the pot. Here's that, trustless, on Stellar."
2. **(0:15–0:35) Create.** Connect Freighter. Fill the form — "Sarah's birthday
   gift," recipient address, 10 XLM target, 48h deadline. Hit **Create pool &
   get link**. Approve in Freighter. Show the pool page and **Copy share link**.
3. **(0:35–1:00) Contribute.** Open the `?pool=` link (second profile). Chip in 6
   XLM, approve. Watch the progress bar move. Chip in the remaining 4 — bar hits
   100%, status flips to **target met**.
4. **(1:00–1:20) Settle.** Click **Pay out to recipient**, approve. Status flips
   to **settled ✓**. Note anyone could trigger this — the organizer doesn't have
   to be online.
5. **(1:20–1:30) Refund (tell, optionally show).** "If a pool misses its deadline
   instead, every contributor reclaims their exact amount — no one's stranded."
   Close on the explorer page showing the live contract.
