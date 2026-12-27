# 🐝 BuzzSplit

![BuzzSplit](demo/cover.png)

**Group payment pools that settle on Stellar.** Open a pool, share one link, let
everyone chip in, and pay the recipient in a single on-chain settlement — with
automatic refunds if the goal isn't met in time.

🌐 **[Try it live →](https://harshkochar9008.github.io/buzzsplit/)** (Stellar testnet · needs [Freighter](https://www.freighter.app/))

> Built for **Stellar Hacks: Full Orbit**. Soroban smart contract + React dApp,
> on Stellar testnet.

**Live on testnet:**
[`CBZ46J46LYZQ4FOUMOCBJHWAR6KCSGJPTWH4ACLTIZL5VQ43XXP6E4FE`](https://stellar.expert/explorer/testnet/contract/CBZ46J46LYZQ4FOUMOCBJHWAR6KCSGJPTWH4ACLTIZL5VQ43XXP6E4FE)
— a full create → contribute → settle cycle has been exercised on-chain.

## Demo

![BuzzSplit](demo/screenshot.png)

▶️ **[Watch the demo](demo/buzzsplit-demo.mp4)** (49s) — problem → create a pool →
everyone chips in → settle → refund safety.

## Why

Splitting a group cost — a gift, rent, a shared booking — is still done over
screenshots, IOUs and "I'll pay you back." Custodial apps hold the money and
take a cut. BuzzSplit replaces the organizer's trust with a contract:

- Contributors keep custody until the goal is met — **funds only move to the
  recipient on settlement**.
- If the goal is missed by the deadline, **everyone pulls their exact amount
  back**. No one is left chasing the organizer.
- Identity is the wallet. **No accounts, no sign-up** — just a shareable link.

## How it works

One contract is a registry of many pools:

| Action | Who | Effect |
| --- | --- | --- |
| `create_pool` | organizer | opens a pool (recipient, token, target, deadline) → returns a pool id |
| `contribute` | anyone | pulls tokens into the pool, tracks your exact share |
| `settle` | anyone | once target is met, pays the full balance to the recipient |
| `refund` | contributor | after a missed deadline, reclaim your own funds |

Money is custodied by the contract only between contribution and settlement, and
the refund path guarantees no contributor can be stranded. Each contributor's
balance is tracked individually so refunds are exact and can't be double-spent.

## Project layout

```
buzzsplit/
├── contracts/pool/        Soroban contract (Rust) + unit tests
│   └── src/lib.rs          create / contribute / settle / refund
├── frontend/              React + Vite dApp (Freighter wallet)
│   └── src/contract.js     typed client over the contract (RPC + signing)
├── scripts/deploy.sh      build → deploy to testnet → print ids
└── Cargo.toml             workspace
```

## Run it

### 1. Prerequisites

```bash
# Rust toolchain + the Wasm target Soroban (CLI v30+) compiles to
rustup default stable
rustup target add wasm32v1-none

# Stellar CLI (macOS)
brew install stellar-cli     # or: cargo install --locked stellar-cli
```

### 2. Test the contract

```bash
cargo test
```

### 3. Deploy to testnet

```bash
# one-time: a funded testnet identity
stellar keys generate --global deployer --network testnet --fund

./scripts/deploy.sh          # prints CONTRACT_ID and TOKEN_ID
```

### 4. Run the frontend

```bash
cd frontend
cp .env.example .env         # paste the ids printed by deploy.sh
npm install
npm run dev                  # http://localhost:5173
```

Connect [Freighter](https://www.freighter.app/) (set to **Testnet**), create a
pool, and share the `?pool=<id>` link. Anyone with testnet XLM can chip in.

## Contract reference

```rust
create_pool(organizer, recipient, token, title, target: i128, deadline: u64) -> u32
contribute(pool_id: u32, from, amount: i128)
settle(pool_id: u32)                 // permissionless; requires target met
refund(pool_id: u32, from)           // after deadline, if target missed
get_pool(pool_id) -> Pool
get_contribution(pool_id, who) -> i128
pool_count() -> u32
```

Errors are typed (`PoolNotFound`, `TargetNotMet`, `DeadlinePassed`, …) so the
UI can react precisely. Amounts are in the token's smallest unit (stroops for
XLM; 1 XLM = 10⁷ stroops).

## Design notes

- **Any Stellar asset works** — the pool stores a token (Stellar Asset Contract)
  address, defaulting to native XLM, so pools can be denominated in any asset.
- **Permissionless settlement** — once the target is reached anyone can trigger
  the payout, so a pool never stalls on an absent organizer.
- **No dead money in** — once the target is reached the pool rejects further
  contributions, so nothing is accepted that can neither be refunded nor needed.
- **Reentrancy-safe** — state is written *before* every token transfer
  (check-effects-interactions); the refund row is zeroed before paying out, so a
  reentrant or repeated call can't drain a pool twice.
- **Storage won't archive out from under users** — pool, contribution and
  instance entries bump their TTL on every touch, so funds stay reachable even
  for long-dated pools.

## Quality & security

- `cargo test` — **22 tests**: 8 functional (full lifecycle + guards) and 14
  adversarial (`src/security.rs`) that actively try to break the contract.
- `cargo clippy --all-targets -D warnings` — clean.
- `cargo audit` — clean; the only advisories are in `soroban-env-host`'s crypto
  stack, a build/test-only dependency that is **not** in the deployed Wasm, and
  are documented in `.cargo/audit.toml`.
- `npm audit` (frontend) — 0 vulnerabilities.
- The contract passed an adversarial security review (storage TTL, auth,
  reentrancy/CEI, overfunding, economic edge cases); all findings were fixed.

### Attacks the test suite proves are defended

- **Authorization bypass** — `contribute`/`refund`/`create_pool` all fail
  without the right signer; an attacker can't refund a victim by impersonation.
- **Double-spend / replay** — a second refund, or refund-after-settle, is
  rejected; no one is paid twice.
- **Cross-pool theft** — a contribution to one pool can't be withdrawn from
  another; pool balances are isolated.
- **Recipient hijack** — permissionless settlement only ever pays the pool's
  fixed recipient, never the caller.
- **Overflow** — an accounting overflow reverts instead of wrapping to a small
  number.
- **Reentrancy** — a malicious token that re-enters mid-transfer is rejected by
  Soroban's host-level re-entry guard; the invocation reverts with no partial
  state. Our check-effects-interactions ordering is defense-in-depth on top.
- **Fund conservation** — an invariant test asserts the contract's balance
  always equals the sum of unsettled pool totals, and it never pays out more
  than it took in.

## Tests

`cargo test` covers the full lifecycle: funding + settlement, refunds after a
missed deadline, overfunding rejection, and the guards (settle below target,
refund before deadline, contribute after deadline, double-settle, pool
isolation).

## License

MIT
