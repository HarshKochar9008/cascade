#![cfg(test)]
//! Adversarial tests: these actively try to break Cascade — steal funds, bypass
//! authorization, double-spend, re-enter, or violate the solvency invariant.

use super::*;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token, Address, Env, IntoVal, String,
};

struct S {
    env: Env,
    id: Address,
    client: CascadeClient<'static>,
    token: Address,
    token_client: token::Client<'static>,
    sender: Address,
    recipient: Address,
    attacker: Address,
}

fn s() -> S {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.timestamp = 1_000);

    let id = env.register(Cascade, ());
    let client = CascadeClient::new(&env, &id);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = sac.address();
    token::StellarAssetClient::new(&env, &token).mint(&Address::generate(&env), &0);
    let token_admin = token::StellarAssetClient::new(&env, &token);
    let token_client = token::Client::new(&env, &token);

    let sender = Address::generate(&env);
    let recipient = Address::generate(&env);
    let attacker = Address::generate(&env);
    token_admin.mint(&sender, &10_000);

    S {
        env,
        id,
        client,
        token,
        token_client,
        sender,
        recipient,
        attacker,
    }
}

fn open(s: &S, deposit: i128) -> u32 {
    s.client.create_stream(
        &s.sender,
        &s.recipient,
        &s.token,
        &deposit,
        &1_000,
        &1_000,
        &2_000,
        &String::from_str(&s.env, "Salary"),
        &1u32,
    )
}

#[test]
fn withdraw_requires_recipient_auth() {
    let s = s();
    let id = open(&s, 1_000);
    s.env.ledger().with_mut(|l| l.timestamp = 1_500);
    s.client.withdraw(&id, &100);
    // The address the contract demanded authorization from is the recipient,
    // never the caller/sender.
    let auths = s.env.auths();
    assert_eq!(auths.first().unwrap().0, s.recipient);
}

#[test]
fn cancel_requires_sender_auth() {
    let s = s();
    let id = open(&s, 1_000);
    s.env.ledger().with_mut(|l| l.timestamp = 1_500);
    s.client.cancel(&id);
    let auths = s.env.auths();
    assert_eq!(auths.first().unwrap().0, s.sender);
}

#[test]
fn attacker_cannot_withdraw_a_victims_stream() {
    let s = s();
    let id = open(&s, 1_000);
    s.env.ledger().with_mut(|l| l.timestamp = 1_500);

    // Only the attacker signs — but withdraw needs the recipient's signature.
    s.env.mock_auths(&[MockAuth {
        address: &s.attacker,
        invoke: &MockAuthInvoke {
            contract: &s.id,
            fn_name: "withdraw",
            args: (id, 100i128).into_val(&s.env),
            sub_invokes: &[],
        },
    }]);
    assert!(s.client.try_withdraw(&id, &100).is_err());
    // Nothing moved.
    assert_eq!(s.token_client.balance(&s.attacker), 0);
    assert_eq!(s.client.get_stream(&id).withdrawn, 0);
}

#[test]
fn attacker_cannot_cancel_a_victims_stream() {
    let s = s();
    let id = open(&s, 1_000);

    s.env.mock_auths(&[MockAuth {
        address: &s.attacker,
        invoke: &MockAuthInvoke {
            contract: &s.id,
            fn_name: "cancel",
            args: (id,).into_val(&s.env),
            sub_invokes: &[],
        },
    }]);
    assert!(s.client.try_cancel(&id).is_err());
    assert!(!s.client.get_stream(&id).canceled);
}

#[test]
fn cannot_cancel_twice() {
    let s = s();
    let id = open(&s, 1_000);
    s.env.ledger().with_mut(|l| l.timestamp = 1_500);
    s.client.cancel(&id);
    let e = s.client.try_cancel(&id).err().unwrap().unwrap();
    assert_eq!(e, Error::AlreadyCanceled.into());
}

#[test]
fn no_double_spend_after_full_withdraw() {
    let s = s();
    let id = open(&s, 1_000);
    s.env.ledger().with_mut(|l| l.timestamp = 3_000); // fully vested
    s.client.withdraw(&id, &1_000);
    assert_eq!(s.token_client.balance(&s.recipient), 1_000);

    // A second withdraw finds nothing left.
    let e = s.client.try_withdraw(&id, &1).err().unwrap().unwrap();
    assert_eq!(e, Error::NothingToWithdraw.into());
    // The contract is drained to exactly zero for this stream.
    assert_eq!(s.token_client.balance(&s.id), 0);
}

#[test]
fn recipient_and_sender_never_jointly_exceed_deposit() {
    // The core solvency property: across the full lifecycle, everything that
    // leaves the contract (recipient withdrawals + sender refund) sums to exactly
    // the deposit, and the contract balance tracks deposit - withdrawn - refunded.
    let s = s();
    let id = open(&s, 1_000);
    assert_eq!(s.token_client.balance(&s.id), 1_000);

    s.env.ledger().with_mut(|l| l.timestamp = 1_300); // 300 vested
    s.client.withdraw(&id, &200); // recipient: 200
    assert_eq!(s.token_client.balance(&s.id), 800);

    s.env.ledger().with_mut(|l| l.timestamp = 1_700); // 700 vested
    s.client.cancel(&id); // refund sender 1000-700=300; contract holds 700-200=500
    assert_eq!(s.token_client.balance(&s.id), 500);

    let recip_before = s.token_client.balance(&s.recipient);
    s.client.withdraw(&id, &500); // recipient pulls remaining vested
    assert_eq!(s.token_client.balance(&s.recipient), recip_before + 500);

    // Conservation: recipient 700 + sender refund 300 == deposit 1000; nothing
    // stranded, nothing conjured.
    assert_eq!(s.token_client.balance(&s.recipient), 700);
    assert_eq!(s.token_client.balance(&s.sender), 9_000 + 300);
    assert_eq!(s.token_client.balance(&s.id), 0);
}

#[test]
fn cross_stream_funds_are_isolated() {
    let s = s();
    let a = open(&s, 1_000);
    let b = open(&s, 400);
    assert_eq!(s.token_client.balance(&s.id), 1_400);

    s.env.ledger().with_mut(|l| l.timestamp = 5_000); // both fully vested

    // Draining A fully leaves B's funds exactly intact.
    s.client.withdraw(&a, &1_000);
    assert_eq!(s.token_client.balance(&s.id), 400);
    assert_eq!(s.client.withdrawable(&b), 400);
    assert_eq!(s.client.get_stream(&a).withdrawn, 1_000);
    assert_eq!(s.client.get_stream(&b).withdrawn, 0);
}

// ---- reentrancy ----

/// A malicious "token" that re-enters Cascade in the middle of a transfer.
#[contract]
pub struct EvilToken;

#[contractimpl]
impl EvilToken {
    pub fn arm(env: Env, cascade: Address, stream_id: u32) {
        env.storage()
            .instance()
            .set(&symbol_short!("CASCADE"), &cascade);
        env.storage()
            .instance()
            .set(&symbol_short!("SID"), &stream_id);
        env.storage().instance().set(&symbol_short!("ARMED"), &true);
    }

    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        let armed: bool = env
            .storage()
            .instance()
            .get(&symbol_short!("ARMED"))
            .unwrap_or(false);
        if armed {
            let cascade: Address = env
                .storage()
                .instance()
                .get(&symbol_short!("CASCADE"))
                .unwrap();
            let sid: u32 = env.storage().instance().get(&symbol_short!("SID")).unwrap();
            // Try to re-enter Cascade mid-payout. The host must reject this.
            CascadeClient::new(&env, &cascade).withdraw(&sid, &amount);
        }
        let _ = (from, to, amount);
    }
}

#[test]
fn reentrant_token_attack_is_rejected() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.timestamp = 1_000);

    let id = env.register(Cascade, ());
    let client = CascadeClient::new(&env, &id);
    let evil_id = env.register(EvilToken, ());
    let evil = EvilTokenClient::new(&env, &evil_id);

    let sender = Address::generate(&env);
    let recipient = Address::generate(&env);

    let sid = client.create_stream(
        &sender,
        &recipient,
        &evil_id,
        &1_000,
        &1_000,
        &1_000,
        &2_000,
        &String::from_str(&env, "x"),
        &0u32,
    );

    env.ledger().with_mut(|l| l.timestamp = 1_500); // 500 vested
    evil.arm(&id, &sid);

    // The payout leg calls EvilToken.transfer, which re-enters withdraw. The
    // Soroban host forbids contract re-entry, so the whole call reverts.
    assert!(client.try_withdraw(&sid, &200).is_err());

    // Effects-before-interaction + atomic rollback: no partial state survives.
    assert_eq!(client.get_stream(&sid).withdrawn, 0);
}
