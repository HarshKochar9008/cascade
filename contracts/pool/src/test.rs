#![cfg(test)]
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token, Address, Env, String,
};

/// Spin up a test env, a mock token (Stellar Asset Contract) and three funded
/// users. Returns everything a test needs.
struct Setup {
    env: Env,
    contract: BuzzSplitClient<'static>,
    token: Address,
    token_admin: token::StellarAssetClient<'static>,
    token_client: token::Client<'static>,
    organizer: Address,
    recipient: Address,
    alice: Address,
    bob: Address,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(BuzzSplit, ());
    let contract = BuzzSplitClient::new(&env, &contract_id);

    // A mock asset to contribute with.
    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = sac.address();
    let token_admin = token::StellarAssetClient::new(&env, &token);
    let token_client = token::Client::new(&env, &token);

    let organizer = Address::generate(&env);
    let recipient = Address::generate(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    // Fund the contributors.
    token_admin.mint(&alice, &1_000);
    token_admin.mint(&bob, &1_000);

    Setup {
        env,
        contract,
        token,
        token_admin,
        token_client,
        organizer,
        recipient,
        alice,
        bob,
    }
}

fn open_pool(s: &Setup, target: i128, deadline: u64) -> u32 {
    s.contract.create_pool(
        &s.organizer,
        &s.recipient,
        &s.token,
        &String::from_str(&s.env, "Group gift"),
        &target,
        &deadline,
    )
}

#[test]
fn full_funding_and_settle() {
    let s = setup();
    let pool_id = open_pool(&s, 150, 1_000);
    assert_eq!(pool_id, 0);
    assert_eq!(s.contract.pool_count(), 1);

    s.contract.contribute(&pool_id, &s.alice, &100);
    s.contract.contribute(&pool_id, &s.bob, &50);

    let pool = s.contract.get_pool(&pool_id);
    assert_eq!(pool.total, 150);
    assert_eq!(s.contract.get_contribution(&pool_id, &s.alice), 100);
    assert_eq!(s.token_client.balance(&s.recipient), 0);

    // Target met -> anyone can settle, recipient is paid in full.
    s.contract.settle(&pool_id);
    assert!(s.contract.get_pool(&pool_id).settled);
    assert_eq!(s.token_client.balance(&s.recipient), 150);
    assert_eq!(s.token_client.balance(&s.alice), 900);
    assert_eq!(s.token_client.balance(&s.bob), 950);
}

#[test]
fn refund_after_missed_deadline() {
    let s = setup();
    let pool_id = open_pool(&s, 500, 1_000);

    s.contract.contribute(&pool_id, &s.alice, &100);
    s.contract.contribute(&pool_id, &s.bob, &100);

    // Jump past the deadline with the target unmet.
    s.env.ledger().with_mut(|l| l.timestamp = 2_000);

    s.contract.refund(&pool_id, &s.alice);
    assert_eq!(s.token_client.balance(&s.alice), 1_000); // whole-made
    assert_eq!(s.contract.get_contribution(&pool_id, &s.alice), 0);
    assert_eq!(s.contract.get_pool(&pool_id).total, 100);

    // Bob can still pull his out independently.
    s.contract.refund(&pool_id, &s.bob);
    assert_eq!(s.token_client.balance(&s.bob), 1_000);
    assert_eq!(s.contract.get_pool(&pool_id).total, 0);
}

#[test]
fn settle_rejected_below_target() {
    let s = setup();
    let pool_id = open_pool(&s, 500, 1_000);
    s.contract.contribute(&pool_id, &s.alice, &100);

    let err = s.contract.try_settle(&pool_id).err().unwrap().unwrap();
    assert_eq!(err, Error::TargetNotMet.into());
}

#[test]
fn refund_rejected_before_deadline() {
    let s = setup();
    let pool_id = open_pool(&s, 500, 1_000);
    s.contract.contribute(&pool_id, &s.alice, &100);

    let err = s
        .contract
        .try_refund(&pool_id, &s.alice)
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(err, Error::DeadlineNotReached.into());
}

#[test]
fn contribute_rejected_after_deadline() {
    let s = setup();
    let pool_id = open_pool(&s, 500, 1_000);
    s.env.ledger().with_mut(|l| l.timestamp = 2_000);

    let err = s
        .contract
        .try_contribute(&pool_id, &s.alice, &100)
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(err, Error::DeadlinePassed.into());
}

#[test]
fn cannot_settle_twice() {
    let s = setup();
    let pool_id = open_pool(&s, 100, 1_000);
    s.contract.contribute(&pool_id, &s.alice, &100);
    s.contract.settle(&pool_id);

    let err = s.contract.try_settle(&pool_id).err().unwrap().unwrap();
    assert_eq!(err, Error::AlreadySettled.into());
}

#[test]
fn contribute_rejected_once_target_met() {
    let s = setup();
    let pool_id = open_pool(&s, 100, 1_000);
    s.contract.contribute(&pool_id, &s.alice, &100); // meets target exactly

    let err = s
        .contract
        .try_contribute(&pool_id, &s.bob, &50)
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(err, Error::TargetAlreadyMet.into());
    // Bob's funds were never taken.
    assert_eq!(s.token_client.balance(&s.bob), 1_000);
    assert_eq!(s.contract.get_pool(&pool_id).total, 100);
}

#[test]
fn multiple_independent_pools() {
    let s = setup();
    let a = open_pool(&s, 100, 1_000);
    let b = open_pool(&s, 200, 1_000);
    assert_eq!(a, 0);
    assert_eq!(b, 1);
    assert_eq!(s.contract.pool_count(), 2);

    s.contract.contribute(&a, &s.alice, &100);
    // Pool b is untouched by a contribution to pool a.
    assert_eq!(s.contract.get_pool(&b).total, 0);

    // Silence unused-field warnings for fields only some tests read.
    let _ = &s.token_admin;
}
