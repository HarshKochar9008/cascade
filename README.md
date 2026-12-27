# 🐝 BuzzSplit

**Group payment pools that settle on Stellar.** Open a pool, share one link, let
everyone chip in, and pay the recipient in a single on-chain settlement — with
automatic refunds if the goal isn't met in time.

> Built for **Stellar Hacks: Full Orbit**. Soroban smart contract + React dApp,
> on Stellar testnet.

**Live on testnet:**
[`CCP5JV2L6GVCWQZQW2CHHFQTXCDHZCLJPSSIIESXEBJMW57J5TTT55TS`](https://stellar.expert/explorer/testnet/contract/CCP5JV2L6GVCWQZQW2CHHFQTXCDHZCLJPSSIIESXEBJMW57J5TTT55TS)
— a full create → contribute → settle cycle has been exercised on-chain.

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
- **Refund safety** — a contributor's row is zeroed *before* the transfer, so a
  reentrant or repeated call can't drain a pool twice.

## Tests

`cargo test` covers the full lifecycle: funding + settlement, refunds after a
missed deadline, and the guards (settle below target, refund before deadline,
contribute after deadline, double-settle, pool isolation).

## License

MIT
