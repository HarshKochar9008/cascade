# Cascade — DoraHacks submission pack

Copy-paste material for the "Stellar Hacks: Full Orbit" BUIDL.

## Name
Cascade

## Tagline
Money that moves by the second — streaming payroll, subscriptions, vesting and grants on Stellar.

## Tags / tech stack
Stellar, Soroban, Rust, smart contracts, payments, streaming, DeFi, React, Freighter

## Description

**The problem.** Payments today are discrete and backward-looking: you work a
month, then get paid; you prepay a year of SaaS; equity vests in quarterly cliffs
you can't touch in between. Every one of these is "trust me, I'll pay you later,"
settled in lumps.

**The solution.** Cascade streams value **continuously** on Stellar. A sender
locks a deposit in a Soroban contract; it vests to the recipient linearly, second
by second, with an optional cliff. The recipient withdraws whatever has vested,
whenever they want — no invoices, no payday. If the sender cancels, the split is
exact and enforced on-chain: the recipient keeps precisely what vested, the
sender is refunded the rest, and the two can never jointly claim more than the
deposit.

One primitive expresses **payroll, subscriptions, token vesting, and grants.**

**What's live.** The contract is deployed and verified end-to-end on Stellar
testnet — a real 10-XLM stream was created, accrued per second on-chain, and the
recipient withdrew mid-stream. A live React dashboard shows **per-second ticking
balances**, incoming/outgoing streams, a create flow with presets, and a
shareable single-stream view. 18 tests pass (10 functional + 8 adversarial:
authorization, double-spend, fair-cancellation, cross-stream isolation,
reentrancy); clippy and fmt are clean.

## Links
- Live demo: https://harshkochar9008.github.io/buzzsplit/ (Stellar testnet · Freighter)
- Explore without a wallet: https://harshkochar9008.github.io/buzzsplit/?demo=1
- Source code: https://github.com/HarshKochar9008/buzzsplit
- Demo video: ⬜ (add after recording)
- Contract (testnet): CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL
- Explorer: https://stellar.expert/explorer/testnet/contract/CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL

## Why it fits the judging criteria
- **Working product (30):** deployed and exercised on-chain (create → accrue →
  withdraw verified); full live dashboard with real-time balances.
- **Innovation (25):** real-time money streaming on Stellar — continuous payroll,
  subscriptions and vesting from one primitive, with provably-fair cancellation.
- **Market fit (25):** payroll/subscriptions/vesting is a large, paying category;
  Stellar's core purpose is value transfer, so streaming is a natural fit.
- **Code quality (20):** linear-vesting math with cliff, solvency invariant,
  check-effects-interactions, reentrancy-tested, 18 tests, clippy/fmt clean.

## Testnet facts
- Contract: CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL
- Native XLM SAC: CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC
- RPC: https://soroban-testnet.stellar.org
- Network passphrase: Test SDF Network ; September 2015
