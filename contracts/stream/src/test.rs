#![cfg(test)]
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token, Address, Env, String,
};

struct Setup {
    env: Env,
    contract: CascadeClient<'static>,
    token: Address,
    token_admin: token::StellarAssetClient<'static>,
    token_client: token::Client<'static>,
    sender: Address,
    recipient: Address,
    carol: Address,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    // Start the clock at a non-zero base so streams can begin "now".
    env.ledger().with_mut(|l| l.timestamp = 1_000);

    let contract_id = env.register(Cascade, ());
    let contract = CascadeClient::new(&env, &contract_id);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = sac.address();
    let token_admin = token::StellarAssetClient::new(&env, &token);
    let token_client = token::Client::new(&env, &token);

    let sender = Address::generate(&env);
    let recipient = Address::generate(&env);
    let carol = Address::generate(&env);

    token_admin.mint(&sender, &10_000);

    Setup {
        env,
        contract,
        token,
        token_admin,
        token_client,
        sender,
        recipient,
        carol,
    }
}

/// deposit 1000 over [1000, 2000] with no cliff → 1 token/sec.
fn open(s: &Setup, deposit: i128, start: u64, cliff: u64, end: u64) -> u32 {
    s.contract.create_stream(
        &s.sender,
        &s.recipient,
        &s.token,
        &deposit,
        &start,
        &cliff,
        &end,
        &String::from_str(&s.env, "Salary"),
        &1u32,
    )
}

fn at(s: &Setup, t: u64) {
    s.env.ledger().with_mut(|l| l.timestamp = t);
}

#[test]
fn linear_vesting_and_withdraw() {
    let s = setup();
    let id = open(&s, 1_000, 1_000, 1_000, 2_000);
    assert_eq!(id, 0);
    assert_eq!(s.contract.stream_count(), 1);
    // Deposit was pulled in up front.
    assert_eq!(s.token_client.balance(&s.sender), 9_000);
    assert_eq!(s.token_client.balance(&s.contract.address), 1_000);

    // At start: nothing vested.
    assert_eq!(s.contract.withdrawable(&id), 0);

    // Halfway: 500 vested.
    at(&s, 1_500);
    assert_eq!(s.contract.vested_amount(&id), 500);
    assert_eq!(s.contract.withdrawable(&id), 500);

    // Withdraw part of it.
    s.contract.withdraw(&id, &300);
    assert_eq!(s.token_client.balance(&s.recipient), 300);
    assert_eq!(s.contract.withdrawable(&id), 200);
    assert_eq!(s.contract.get_stream(&id).withdrawn, 300);

    // After end: fully vested, cap at deposit.
    at(&s, 5_000);
    assert_eq!(s.contract.vested_amount(&id), 1_000);
    assert_eq!(s.contract.withdrawable(&id), 700);

    // Drain the rest.
    s.contract.withdraw(&id, &700);
    assert_eq!(s.token_client.balance(&s.recipient), 1_000);
    assert_eq!(s.token_client.balance(&s.contract.address), 0);
    assert_eq!(s.contract.withdrawable(&id), 0);
}

#[test]
fn cliff_gates_withdrawal() {
    let s = setup();
    // deposit 1000 over [1000,2000], cliff at 1300.
    let id = open(&s, 1_000, 1_000, 1_300, 2_000);

    // Before the cliff, even though time has elapsed, nothing is withdrawable.
    at(&s, 1_200);
    assert_eq!(s.contract.vested_amount(&id), 0);
    assert_eq!(s.contract.withdrawable(&id), 0);

    // At the cliff, the proportional chunk unlocks at once.
    at(&s, 1_300);
    assert_eq!(s.contract.vested_amount(&id), 300);

    at(&s, 1_500);
    assert_eq!(s.contract.vested_amount(&id), 500);
}

#[test]
fn cancel_splits_fairly() {
    let s = setup();
    let id = open(&s, 1_000, 1_000, 1_000, 2_000);

    at(&s, 1_400);
    s.contract.withdraw(&id, &100); // recipient takes 100 of the 400 vested

    // Sender cancels at t=1600 (600 vested).
    at(&s, 1_600);
    s.contract.cancel(&id);

    // Recipient keeps vested (600), can still pull the unwithdrawn 500.
    assert_eq!(s.contract.vested_amount(&id), 600);
    assert_eq!(s.contract.withdrawable(&id), 500);
    s.contract.withdraw(&id, &500);
    assert_eq!(s.token_client.balance(&s.recipient), 600);

    // Sender was refunded the un-vested 400 at cancel time.
    assert_eq!(s.token_client.balance(&s.sender), 9_000 + 400);

    // Nothing left in the contract; accrual is frozen.
    assert_eq!(s.token_client.balance(&s.contract.address), 0);
    at(&s, 5_000);
    assert_eq!(s.contract.vested_amount(&id), 600);
    assert_eq!(s.contract.withdrawable(&id), 0);
}

#[test]
fn cancel_before_start_refunds_everything() {
    let s = setup();
    let id = open(&s, 1_000, 1_500, 1_500, 2_500);

    at(&s, 1_200); // before start
    s.contract.cancel(&id);

    assert_eq!(s.contract.vested_amount(&id), 0);
    assert_eq!(s.token_client.balance(&s.sender), 10_000); // whole deposit back
    assert_eq!(s.contract.withdrawable(&id), 0);
}

#[test]
fn cancel_after_end_refunds_nothing() {
    let s = setup();
    let id = open(&s, 1_000, 1_000, 1_000, 2_000);
    at(&s, 3_000); // past end, everything vested
    s.contract.cancel(&id);

    assert!(s.contract.get_stream(&id).canceled);
    assert_eq!(s.token_client.balance(&s.sender), 9_000); // no refund
    assert_eq!(s.contract.withdrawable(&id), 1_000);
    s.contract.withdraw(&id, &1_000);
    assert_eq!(s.token_client.balance(&s.recipient), 1_000);
}

#[test]
fn invalid_times_rejected() {
    let s = setup();
    // end <= start
    let e = s
        .contract
        .try_create_stream(
            &s.sender,
            &s.recipient,
            &s.token,
            &1_000,
            &2_000,
            &2_000,
            &2_000,
            &String::from_str(&s.env, "x"),
            &0u32,
        )
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(e, Error::InvalidTimes.into());

    // cliff outside [start,end]
    let e = s
        .contract
        .try_create_stream(
            &s.sender,
            &s.recipient,
            &s.token,
            &1_000,
            &1_000,
            &2_500,
            &2_000,
            &String::from_str(&s.env, "x"),
            &0u32,
        )
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(e, Error::InvalidTimes.into());

    // end in the past
    let e = s
        .contract
        .try_create_stream(
            &s.sender,
            &s.recipient,
            &s.token,
            &1_000,
            &0,
            &0,
            &500,
            &String::from_str(&s.env, "x"),
            &0u32,
        )
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(e, Error::InvalidTimes.into());
}

#[test]
fn invalid_amount_and_same_party_rejected() {
    let s = setup();
    let e = s
        .contract
        .try_create_stream(
            &s.sender,
            &s.recipient,
            &s.token,
            &0,
            &1_000,
            &1_000,
            &2_000,
            &String::from_str(&s.env, "x"),
            &0u32,
        )
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(e, Error::InvalidAmount.into());

    let e = s
        .contract
        .try_create_stream(
            &s.sender,
            &s.sender,
            &s.token,
            &1_000,
            &1_000,
            &1_000,
            &2_000,
            &String::from_str(&s.env, "x"),
            &0u32,
        )
        .err()
        .unwrap()
        .unwrap();
    assert_eq!(e, Error::SameParty.into());
}

#[test]
fn withdraw_guards() {
    let s = setup();
    let id = open(&s, 1_000, 1_000, 1_000, 2_000);

    // Nothing vested yet.
    at(&s, 1_000);
    let e = s.contract.try_withdraw(&id, &1).err().unwrap().unwrap();
    assert_eq!(e, Error::NothingToWithdraw.into());

    // Over-withdraw past vested.
    at(&s, 1_500); // 500 vested
    let e = s.contract.try_withdraw(&id, &600).err().unwrap().unwrap();
    assert_eq!(e, Error::InsufficientlyVested.into());

    // Non-positive amount.
    let e = s.contract.try_withdraw(&id, &0).err().unwrap().unwrap();
    assert_eq!(e, Error::InvalidAmount.into());
}

#[test]
fn multiple_independent_streams() {
    let s = setup();
    let a = open(&s, 1_000, 1_000, 1_000, 2_000);
    let b = open(&s, 500, 1_000, 1_000, 2_000);
    assert_eq!(a, 0);
    assert_eq!(b, 1);
    assert_eq!(s.contract.stream_count(), 2);

    at(&s, 1_500);
    s.contract.withdraw(&a, &400);
    // Stream b is untouched.
    assert_eq!(s.contract.get_stream(&b).withdrawn, 0);
    assert_eq!(s.contract.withdrawable(&b), 250);

    let _ = &s.carol;
    let _ = &s.token_admin;
}
