#![cfg(test)]
//! Adversarial / penetration tests: each test actively tries to BREAK the
//! contract — bypass authorization, impersonate another user, double-spend,
//! steal across pools, overflow accounting, or drain funds via reentrancy — and
//! asserts the attack fails. Also includes a fund-conservation invariant.

use super::*;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token, Address, Env, IntoVal, String,
};

struct World {
    env: Env,
    contract: CascadePoolClient<'static>,
    contract_addr: Address,
    token: Address,
    token_client: token::Client<'static>,
    mint: token::StellarAssetClient<'static>,
}

/// Build a world WITH all auths mocked (auth is not what these tests probe).
fn world() -> World {
    let env = Env::default();
    env.mock_all_auths();
    build(env)
}

/// Build a world WITHOUT auth mocking (so require_auth actually gates calls).
fn world_no_auth() -> World {
    build(Env::default())
}

fn build(env: Env) -> World {
    let contract_addr = env.register(CascadePool, ());
    let contract = CascadePoolClient::new(&env, &contract_addr);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = sac.address();

    World {
        env: env.clone(),
        contract,
        contract_addr,
        token: token.clone(),
        token_client: token::Client::new(&env, &token),
        mint: token::StellarAssetClient::new(&env, &token),
    }
}

fn user(w: &World, funded: i128) -> Address {
    let a = Address::generate(&w.env);
    if funded > 0 {
        w.mint.mint(&a, &funded);
    }
    a
}

fn new_pool(
    w: &World,
    organizer: &Address,
    recipient: &Address,
    target: i128,
    deadline: u64,
) -> u32 {
    w.contract.create_pool(
        organizer,
        recipient,
        &w.token,
        &String::from_str(&w.env, "pool"),
        &target,
        &deadline,
        &0,
    )
}

// ============================================================
// 1. AUTHORIZATION — require_auth must actually gate state changes
// ============================================================

#[test]
fn contribute_requires_from_auth() {
    let w = world_no_auth();
    // Create a pool using an explicitly-authorized organizer call.
    let organizer = Address::generate(&w.env);
    let recipient = Address::generate(&w.env);
    let alice = Address::generate(&w.env);
    w.mint.mock_all_auths().mint(&alice, &1_000);

    let pool_id = w
        .contract
        .mock_auths(&[MockAuth {
            address: &organizer,
            invoke: &MockAuthInvoke {
                contract: &w.contract_addr,
                fn_name: "create_pool",
                args: (
                    organizer.clone(),
                    recipient.clone(),
                    w.token.clone(),
                    String::from_str(&w.env, "pool"),
                    100i128,
                    1_000u64,
                    0u64,
                )
                    .into_val(&w.env),
                sub_invokes: &[],
            },
        }])
        .create_pool(
            &organizer,
            &recipient,
            &w.token,
            &String::from_str(&w.env, "pool"),
            &100,
            &1_000,
            &0,
        );

    // Now attempt to contribute with NO auth provided for `alice`.
    let res = w.contract.try_contribute(&pool_id, &alice, &50);
    assert!(
        res.is_err(),
        "contribute must fail without from's authorization"
    );
}

#[test]
fn create_pool_requires_organizer_auth() {
    let w = world_no_auth();
    let organizer = Address::generate(&w.env);
    let recipient = Address::generate(&w.env);
    let res = w.contract.try_create_pool(
        &organizer,
        &recipient,
        &w.token,
        &String::from_str(&w.env, "pool"),
        &100,
        &1_000,
        &0,
    );
    assert!(res.is_err(), "create_pool must fail without organizer auth");
}

#[test]
fn attacker_cannot_impersonate_victim_refund() {
    // Victim funds a pool that misses its target; attacker tries to pull the
    // victim's money by calling refund(pool, victim) while authorizing only
    // themselves. require_auth(victim) must reject it.
    let w = world();
    let organizer = user(&w, 0);
    let recipient = user(&w, 0);
    let victim = user(&w, 1_000);
    let attacker = user(&w, 0);

    let pool_id = new_pool(&w, &organizer, &recipient, 500, 1_000);
    w.contract.contribute(&pool_id, &victim, &100);
    w.env.ledger().with_mut(|l| l.timestamp = 2_000); // past deadline, target missed

    // Switch off the blanket auth mock; authorize ONLY the attacker.
    let w2_env = &w.env;
    let res = w
        .contract
        .mock_auths(&[MockAuth {
            address: &attacker,
            invoke: &MockAuthInvoke {
                contract: &w.contract_addr,
                fn_name: "refund",
                args: (pool_id, victim.clone()).into_val(w2_env),
                sub_invokes: &[],
            },
        }])
        .try_refund(&pool_id, &victim);

    assert!(res.is_err(), "attacker must not refund victim's funds");
    // Victim's money is still escrowed, untouched.
    assert_eq!(w.contract.get_contribution(&pool_id, &victim), 100);
}

// ============================================================
// 2. DOUBLE-SPEND / REPLAY
// ============================================================

#[test]
fn double_refund_is_blocked() {
    let w = world();
    let (o, r) = (user(&w, 0), user(&w, 0));
    let alice = user(&w, 1_000);
    let pool_id = new_pool(&w, &o, &r, 500, 1_000);
    w.contract.contribute(&pool_id, &alice, &100);
    w.env.ledger().with_mut(|l| l.timestamp = 2_000);

    w.contract.refund(&pool_id, &alice);
    assert_eq!(w.token_client.balance(&alice), 1_000);

    // Second refund must find nothing.
    let err = w
        .contract
        .try_refund(&pool_id, &alice)
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(err, Error::NothingToRefund.into());
    assert_eq!(w.token_client.balance(&alice), 1_000); // not paid twice
}

#[test]
fn refund_without_contributing_yields_nothing() {
    let w = world();
    let (o, r) = (user(&w, 0), user(&w, 0));
    let funder = user(&w, 1_000);
    let freeloader = user(&w, 0);
    let pool_id = new_pool(&w, &o, &r, 500, 1_000);
    w.contract.contribute(&pool_id, &funder, &100);
    w.env.ledger().with_mut(|l| l.timestamp = 2_000);

    let err = w
        .contract
        .try_refund(&pool_id, &freeloader)
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(err, Error::NothingToRefund.into());
    assert_eq!(w.token_client.balance(&freeloader), 0);
}

#[test]
fn cannot_settle_then_refund() {
    let w = world();
    let (o, r) = (user(&w, 0), user(&w, 0));
    let alice = user(&w, 1_000);
    let pool_id = new_pool(&w, &o, &r, 100, 1_000);
    w.contract.contribute(&pool_id, &alice, &100);
    w.contract.settle(&pool_id);
    w.env.ledger().with_mut(|l| l.timestamp = 2_000);

    let err = w
        .contract
        .try_refund(&pool_id, &alice)
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(err, Error::AlreadySettled.into());
}

// ============================================================
// 3. CROSS-POOL ISOLATION — one pool can't touch another's funds
// ============================================================

#[test]
fn contribution_to_one_pool_is_not_refundable_from_another() {
    let w = world();
    let (o, r) = (user(&w, 0), user(&w, 0));
    let alice = user(&w, 1_000);

    let pool_a = new_pool(&w, &o, &r, 500, 1_000);
    let pool_b = new_pool(&w, &o, &r, 500, 1_000);
    w.contract.contribute(&pool_a, &alice, &100);
    w.env.ledger().with_mut(|l| l.timestamp = 2_000);

    // Alice never funded pool_b, so refunding there must give nothing...
    let err = w
        .contract
        .try_refund(&pool_b, &alice)
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(err, Error::NothingToRefund.into());
    // ...and pool_a's balance is intact.
    assert_eq!(w.contract.get_contribution(&pool_a, &alice), 100);
    assert_eq!(w.contract.get_pool(&pool_a).total, 100);
}

#[test]
fn settle_pays_fixed_recipient_not_the_caller() {
    // A permissionless settle must still only ever pay the pool's recipient.
    let w = world();
    let (o, recipient) = (user(&w, 0), user(&w, 0));
    let alice = user(&w, 1_000);
    let attacker = user(&w, 0);
    let pool_id = new_pool(&w, &o, &recipient, 100, 1_000);
    w.contract.contribute(&pool_id, &alice, &100);

    // Attacker triggers settlement hoping to receive funds.
    w.contract.settle(&pool_id);

    assert_eq!(w.token_client.balance(&recipient), 100); // recipient paid
    assert_eq!(w.token_client.balance(&attacker), 0); // attacker gets nothing
    assert_eq!(w.token_client.balance(&w.contract_addr), 0); // escrow drained correctly
}

// ============================================================
// 4. STATE-MACHINE GUARDS
// ============================================================

#[test]
fn settle_target_missed_fails_even_after_deadline() {
    let w = world();
    let (o, r) = (user(&w, 0), user(&w, 0));
    let alice = user(&w, 1_000);
    let pool_id = new_pool(&w, &o, &r, 500, 1_000);
    w.contract.contribute(&pool_id, &alice, &100);
    w.env.ledger().with_mut(|l| l.timestamp = 5_000); // long past deadline

    let err = w.contract.try_settle(&pool_id).err().unwrap().unwrap();
    assert_eq!(err, Error::TargetNotMet.into());
}

#[test]
fn cannot_contribute_to_settled_pool() {
    let w = world();
    let (o, r) = (user(&w, 0), user(&w, 0));
    let alice = user(&w, 1_000);
    let bob = user(&w, 1_000);
    let pool_id = new_pool(&w, &o, &r, 100, 1_000);
    w.contract.contribute(&pool_id, &alice, &100);
    w.contract.settle(&pool_id);

    let err = w
        .contract
        .try_contribute(&pool_id, &bob, &50)
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(err, Error::AlreadySettled.into());
    assert_eq!(w.token_client.balance(&bob), 1_000); // bob's funds untouched
}

#[test]
fn operations_on_nonexistent_pool_fail_cleanly() {
    let w = world();
    let ghost = user(&w, 1_000);
    assert_eq!(
        w.contract.try_get_pool(&999).err().unwrap().unwrap(),
        Error::PoolNotFound.into()
    );
    assert_eq!(
        w.contract
            .try_contribute(&999, &ghost, &10)
            .err()
            .unwrap()
            .unwrap(),
        Error::PoolNotFound.into()
    );
    assert_eq!(
        w.contract.try_settle(&999).err().unwrap().unwrap(),
        Error::PoolNotFound.into()
    );
}

// ============================================================
// 5. OVERFLOW — accounting must revert, never wrap
// ============================================================

#[test]
fn contribution_overflow_reverts_and_does_not_wrap() {
    let w = world();
    let (o, r) = (user(&w, 0), user(&w, 0));
    let whale = user(&w, i128::MAX);
    // Target is the max, so the pool stays open below it.
    let pool_id = new_pool(&w, &o, &r, i128::MAX, 1_000);

    w.contract.contribute(&pool_id, &whale, &(i128::MAX - 5));
    assert_eq!(w.contract.get_pool(&pool_id).total, i128::MAX - 5);

    // Adding 10 more overflows i128 — must revert, not wrap to a small number.
    let res = w.contract.try_contribute(&pool_id, &whale, &10);
    assert!(res.is_err(), "overflowing contribution must revert");
    // Total is unchanged (no silent wrap-around corruption).
    assert_eq!(w.contract.get_pool(&pool_id).total, i128::MAX - 5);
}

// ============================================================
// 6. FUND-CONSERVATION INVARIANT
//    Contract balance == sum of unsettled pool totals, at every step.
// ============================================================

#[test]
fn balance_conservation_across_lifecycle() {
    let w = world();
    let (o, recipient) = (user(&w, 0), user(&w, 0));
    let alice = user(&w, 1_000);
    let bob = user(&w, 1_000);

    // Pool A will miss target and be refunded; Pool B will settle.
    let a = new_pool(&w, &o, &recipient, 1_000, 1_000);
    let b = new_pool(&w, &o, &recipient, 150, 1_000);

    let bal = || w.token_client.balance(&w.contract_addr);
    let unsettled_total = |w: &World| {
        let pa = w.contract.get_pool(&a);
        let pb = w.contract.get_pool(&b);
        let ta = if pa.settled { 0 } else { pa.total };
        let tb = if pb.settled { 0 } else { pb.total };
        ta + tb
    };

    w.contract.contribute(&a, &alice, &100);
    assert_eq!(bal(), unsettled_total(&w));
    w.contract.contribute(&b, &bob, &150); // meets B's target
    assert_eq!(bal(), unsettled_total(&w));

    // Settle B: its funds leave the contract, invariant still holds.
    w.contract.settle(&b);
    assert_eq!(w.token_client.balance(&recipient), 150);
    assert_eq!(bal(), unsettled_total(&w)); // == A's 100

    // A misses deadline; Alice refunds. Contract empties.
    w.env.ledger().with_mut(|l| l.timestamp = 2_000);
    w.contract.refund(&a, &alice);
    assert_eq!(bal(), 0);
    assert_eq!(unsettled_total(&w), 0);
    assert_eq!(w.token_client.balance(&alice), 1_000); // fully made whole

    // The contract never paid out more than it took in.
    assert_eq!(
        w.token_client.balance(&recipient)
            + w.token_client.balance(&alice)
            + w.token_client.balance(&bob),
        150 + 1_000 + 850, // recipient 150, alice 1000, bob 850 (gave 150)
    );
}

// ============================================================
// 7. REENTRANCY — a malicious token must not corrupt accounting
// ============================================================
//
// `EvilToken` masquerades as the pool's token. When CascadePool calls its
// `transfer` during a contribution, it tries to RE-ENTER CascadePool.contribute.
// Soroban's host forbids contract re-entry ("Contract re-entry is not allowed"),
// so the attack is rejected at the platform level and the whole atomic
// invocation reverts — no partial state is written. This is a stronger
// guarantee than our check-effects-interactions ordering, which stands as
// defense-in-depth on top of it.

#[contract]
pub struct EvilToken;

#[contractimpl]
impl EvilToken {
    /// Point the token at the CascadePool contract / pool / attacker to re-enter.
    pub fn arm(env: Env, cascade: Address, pool_id: u32, attacker: Address) {
        env.storage()
            .instance()
            .set(&symbol_short!("cascade"), &cascade);
        env.storage()
            .instance()
            .set(&symbol_short!("pool"), &pool_id);
        env.storage()
            .instance()
            .set(&symbol_short!("atk"), &attacker);
        env.storage()
            .instance()
            .set(&symbol_short!("struck"), &false);
    }

    /// Token-interface `transfer`. Re-enters CascadePool exactly once.
    pub fn transfer(env: Env, _from: Address, _to: Address, amount: i128) {
        let struck: bool = env
            .storage()
            .instance()
            .get(&symbol_short!("struck"))
            .unwrap_or(true);
        if !struck {
            env.storage()
                .instance()
                .set(&symbol_short!("struck"), &true);
            let cascade: Address = env
                .storage()
                .instance()
                .get(&symbol_short!("cascade"))
                .unwrap();
            let pool: u32 = env
                .storage()
                .instance()
                .get(&symbol_short!("pool"))
                .unwrap();
            let atk: Address = env.storage().instance().get(&symbol_short!("atk")).unwrap();
            // Re-enter the contract mid-transfer.
            CascadePoolClient::new(&env, &cascade).contribute(&pool, &atk, &amount);
        }
    }
}

#[test]
fn reentrant_token_attack_is_rejected() {
    let env = Env::default();
    env.mock_all_auths();

    let cascade_addr = env.register(CascadePool, ());
    let cascade = CascadePoolClient::new(&env, &cascade_addr);
    let evil_addr = env.register(EvilToken, ());
    let evil = EvilTokenClient::new(&env, &evil_addr);

    let organizer = Address::generate(&env);
    let recipient = Address::generate(&env);
    let attacker = Address::generate(&env);

    // Pool denominated in the malicious token.
    let pool_id = cascade.create_pool(
        &organizer,
        &recipient,
        &evil_addr,
        &String::from_str(&env, "trap"),
        &100,
        &1_000,
        &0,
    );
    evil.arm(&cascade_addr, &pool_id, &attacker);

    // The contribution triggers EvilToken.transfer, which tries to re-enter
    // CascadePool. The host rejects the re-entry, so the whole call fails.
    let res = cascade.try_contribute(&pool_id, &attacker, &60);
    assert!(
        res.is_err(),
        "reentrant attack must be rejected by the host"
    );

    // The atomic invocation reverted: NO partial state was committed.
    assert_eq!(cascade.get_pool(&pool_id).total, 0, "no funds recorded");
    assert_eq!(
        cascade.get_contribution(&pool_id, &attacker),
        0,
        "no contribution row"
    );
}
