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
    contract: CascadePoolClient<'static>,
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

    let contract_id = env.register(CascadePool, ());
    let contract = CascadePoolClient::new(&env, &contract_id);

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
        &0,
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

#[test]
fn deadline_is_exact_to_the_second() {
    let s = setup();
    let pool_id = open_pool(&s, 100, 1_000);
    s.env.ledger().set_timestamp(999);
    s.contract.contribute(&pool_id, &s.alice, &10);
    let early = s.contract.try_refund(&pool_id, &s.alice);
    assert_eq!(
        early.err().unwrap().unwrap(),
        Error::DeadlineNotReached.into()
    );

    s.env.ledger().set_timestamp(1_000);
    let late = s.contract.try_contribute(&pool_id, &s.bob, &10);
    assert_eq!(late.err().unwrap().unwrap(), Error::DeadlinePassed.into());
    s.contract.refund(&pool_id, &s.alice);
    assert_eq!(s.token_client.balance(&s.alice), 1_000);
}

#[test]
fn bad_pool_settings_are_rejected() {
    let s = setup();
    s.env.ledger().set_timestamp(500);
    for (target, deadline, expected) in [
        (0, 1_000, Error::InvalidAmount),
        (-1, 1_000, Error::InvalidAmount),
        (100, 500, Error::InvalidDeadline),
        (100, 499, Error::InvalidDeadline),
    ] {
        let title = String::from_str(&s.env, "Bad");
        let result = s.contract.try_create_pool(
            &s.organizer,
            &s.recipient,
            &s.token,
            &title,
            &target,
            &deadline,
            &0,
        );
        assert_eq!(result.err().unwrap().unwrap(), expected.into());
    }
    assert_eq!(s.contract.pool_count(), 0);
}

#[test]
fn zero_and_negative_contributions_are_rejected() {
    let s = setup();
    let pool_id = open_pool(&s, 100, 1_000);
    for amount in [0, -1, i128::MIN] {
        let result = s.contract.try_contribute(&pool_id, &s.alice, &amount);
        assert_eq!(result.err().unwrap().unwrap(), Error::InvalidAmount.into());
    }
    assert_eq!(s.contract.get_pool(&pool_id).total, 0);
}

#[test]
fn paying_over_the_target_pays_everything_out() {
    let s = setup();
    let pool_id = open_pool(&s, 100, 1_000);
    s.contract.contribute(&pool_id, &s.alice, &99);
    s.contract.contribute(&pool_id, &s.bob, &50);
    s.contract.settle(&pool_id);
    assert_eq!(s.token_client.balance(&s.recipient), 149);
    assert_eq!(s.token_client.balance(&s.contract.address), 0);
}

#[test]
fn repeat_contributions_add_up_and_refund_together() {
    let s = setup();
    let pool_id = open_pool(&s, 100, 1_000);
    for amount in [1, 20, 30] {
        s.contract.contribute(&pool_id, &s.alice, &amount);
    }
    assert_eq!(s.contract.get_contribution(&pool_id, &s.alice), 51);
    s.env.ledger().set_timestamp(1_000);
    s.contract.refund(&pool_id, &s.alice);
    assert_eq!(s.token_client.balance(&s.alice), 1_000);
    assert_eq!(s.contract.get_contribution(&pool_id, &s.alice), 0);
}

#[test]
fn twenty_contributors_each_get_their_exact_amount_back() {
    let s = setup();
    let pool_id = open_pool(&s, 1_000, 1_000);
    let people: [Address; 20] = core::array::from_fn(|_| Address::generate(&s.env));
    for (i, who) in people.iter().enumerate() {
        s.token_admin.mint(who, &100);
        s.contract.contribute(&pool_id, who, &(i as i128 + 1));
    }
    assert_eq!(s.contract.get_pool(&pool_id).total, 210);

    s.env.ledger().set_timestamp(1_000);
    for who in people.iter().rev() {
        s.contract.refund(&pool_id, who);
        assert_eq!(s.token_client.balance(who), 100);
    }
    assert_eq!(s.contract.get_pool(&pool_id).total, 0);
    assert_eq!(s.token_client.balance(&s.contract.address), 0);
}

#[test]
fn funded_pool_still_pays_out_after_the_deadline() {
    let s = setup();
    let pool_id = open_pool(&s, 100, 1_000);
    s.contract.contribute(&pool_id, &s.alice, &100);
    s.env.ledger().set_timestamp(5_000);
    let refund = s.contract.try_refund(&pool_id, &s.alice);
    assert_eq!(
        refund.err().unwrap().unwrap(),
        Error::TargetAlreadyMet.into()
    );
    s.contract.settle(&pool_id);
    assert_eq!(s.token_client.balance(&s.recipient), 100);
}

#[test]
fn unaffordable_contribution_changes_nothing() {
    let s = setup();
    let pool_id = open_pool(&s, 5_000, 1_000);
    assert!(s
        .contract
        .try_contribute(&pool_id, &s.alice, &1_001)
        .is_err());
    assert_eq!(s.contract.get_pool(&pool_id).total, 0);
    assert_eq!(s.contract.get_contribution(&pool_id, &s.alice), 0);
    assert_eq!(s.token_client.balance(&s.alice), 1_000);
}

#[test]
fn organizer_can_collect_for_themselves() {
    let s = setup();
    let title = String::from_str(&s.env, "Rent");
    let pool_id = s
        .contract
        .create_pool(&s.alice, &s.alice, &s.token, &title, &300, &1_000, &0);
    s.contract.contribute(&pool_id, &s.alice, &100);
    s.contract.contribute(&pool_id, &s.bob, &200);
    s.contract.settle(&pool_id);
    assert_eq!(s.token_client.balance(&s.alice), 1_200);
    assert_eq!(s.token_client.balance(&s.bob), 800);
}
