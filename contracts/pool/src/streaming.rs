#![cfg(test)]
//! Pools that pay by the second: the payout itself, leaving, and attempts to
//! take more than a fair share out of one.

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token, Address, Env, IntoVal, String,
};

const START: u64 = 500;
const DEADLINE: u64 = 1_000;

struct World {
    env: Env,
    pool: CascadePoolClient<'static>,
    token: token::Client<'static>,
    mint: token::StellarAssetClient<'static>,
    recipient: Address,
}

fn world() -> World {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.timestamp = START);
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    World {
        pool: CascadePoolClient::new(&env, &env.register(CascadePool, ())),
        token: token::Client::new(&env, &sac.address()),
        mint: token::StellarAssetClient::new(&env, &sac.address()),
        recipient: Address::generate(&env),
        env,
    }
}

impl World {
    fn open(&self, target: i128, stream_secs: u64) -> u32 {
        self.pool.create_pool(
            &Address::generate(&self.env),
            &self.recipient,
            &self.token.address,
            &String::from_str(&self.env, "Maintainer fund"),
            &target,
            &DEADLINE,
            &stream_secs,
        )
    }

    /// A new wallet that puts `amount` into the pool and holds nothing else.
    fn backer(&self, id: u32, amount: i128) -> Address {
        let who = Address::generate(&self.env);
        self.mint.mint(&who, &amount);
        self.pool.contribute(&id, &who, &amount);
        who
    }

    fn at(&self, secs: u64) {
        self.env.ledger().with_mut(|l| l.timestamp = START + secs);
    }

    fn held(&self) -> i128 {
        self.token.balance(&self.pool.address)
    }
}

macro_rules! assert_refused {
    ($call:expr, $error:expr) => {
        assert_eq!($call.err().unwrap().unwrap(), $error.into())
    };
}

#[test]
fn meeting_the_target_starts_the_stream() {
    let w = world();
    let id = w.open(300, 100);
    w.backer(id, 100);
    assert_eq!(w.pool.get_pool(&id).started_at, 0);
    assert_eq!(w.pool.claimable(&id), 0);

    w.at(20);
    w.backer(id, 200);
    let pool = w.pool.get_pool(&id);
    assert_eq!((pool.started_at, pool.active), (START + 20, 300));

    w.at(20 + 25);
    assert_eq!(w.pool.claimable(&id), 75);
    w.pool.claim(&id);
    assert_eq!(w.token.balance(&w.recipient), 75);
    assert_eq!(w.pool.claimable(&id), 0);

    // Long after the end, exactly the rest is left.
    w.at(10_000);
    w.pool.claim(&id);
    assert_eq!(w.token.balance(&w.recipient), 300);
    assert_eq!(w.held(), 0);
}

#[test]
fn leaving_returns_only_your_own_unspent_share() {
    let w = world();
    let id = w.open(300, 100);
    let ana = w.backer(id, 100);
    let leo = w.backer(id, 200);

    w.at(40);
    w.pool.leave(&id, &ana);
    assert_eq!(w.token.balance(&ana), 60);
    // What Ana had already paid stays earned, and Leo is not affected.
    assert_eq!(w.pool.claimable(&id), 120);
    assert_eq!(w.pool.get_contribution(&id, &leo), 200);

    // From here only Leo's money flows: 40 kept from Ana + 200 from Leo.
    w.at(100);
    assert_eq!(w.pool.claimable(&id), 240);
    w.pool.claim(&id);
    assert_eq!(w.held(), 0);
}

#[test]
fn everyone_leaving_stops_the_stream() {
    let w = world();
    let id = w.open(300, 100);
    let ana = w.backer(id, 100);
    let leo = w.backer(id, 200);
    w.at(50);
    w.pool.leave(&id, &ana);
    w.pool.leave(&id, &leo);
    w.at(90);
    assert_eq!(w.pool.claimable(&id), 150);
    w.pool.claim(&id);
    assert_eq!(w.held(), 0);
    assert_refused!(w.pool.try_claim(&id), Error::NothingToClaim);
}

#[test]
fn a_missed_target_still_refunds_in_full() {
    let w = world();
    let id = w.open(300, 100);
    let ana = w.backer(id, 299);
    w.env.ledger().with_mut(|l| l.timestamp = DEADLINE);
    assert_refused!(w.pool.try_claim(&id), Error::NotStreaming);
    assert_refused!(w.pool.try_leave(&id, &ana), Error::NotStreaming);
    w.pool.refund(&id, &ana);
    assert_eq!(w.token.balance(&ana), 299);
}

#[test]
fn lump_sum_and_streaming_pools_do_not_mix() {
    let w = world();
    let lump = w.open(100, 0);
    let ana = w.backer(lump, 100);
    assert_refused!(w.pool.try_claim(&lump), Error::NotStreaming);
    assert_refused!(w.pool.try_leave(&lump, &ana), Error::NotStreaming);

    let flow = w.open(100, 100);
    let leo = w.backer(flow, 100);
    // Settling would hand over money that hasn't been earned.
    assert_refused!(w.pool.try_settle(&flow), Error::PaysOverTime);
    w.env.ledger().with_mut(|l| l.timestamp = DEADLINE);
    assert_refused!(w.pool.try_refund(&flow, &leo), Error::TargetAlreadyMet);
    // The other pool's money is untouched by a full payout of this one.
    w.pool.claim(&flow);
    assert_eq!(w.held(), 100);
}

#[test]
fn nobody_can_leave_twice_late_or_without_paying_in() {
    let w = world();
    let id = w.open(300, 100);
    let ana = w.backer(id, 100);
    let leo = w.backer(id, 200);
    w.at(10);
    w.pool.leave(&id, &ana);
    assert_refused!(w.pool.try_leave(&id, &ana), Error::NothingToTakeBack);
    let stranger = Address::generate(&w.env);
    assert_refused!(w.pool.try_leave(&id, &stranger), Error::NothingToTakeBack);
    w.at(100);
    assert_refused!(w.pool.try_leave(&id, &leo), Error::NothingToTakeBack);
}

#[test]
fn only_the_backer_can_leave_and_only_the_recipient_is_paid() {
    let w = world();
    let id = w.open(300, 100);
    let ana = w.backer(id, 300);
    w.at(50);

    // A thief signs, but names Ana as the one leaving.
    let thief = Address::generate(&w.env);
    let invoke = MockAuthInvoke {
        contract: &w.pool.address,
        fn_name: "leave",
        args: (id, ana.clone()).into_val(&w.env),
        sub_invokes: &[],
    };
    let auths = [MockAuth {
        address: &thief,
        invoke: &invoke,
    }];
    let forged = w.pool.mock_auths(&auths);
    assert!(forged.try_leave(&id, &ana).is_err());
    assert_eq!(w.pool.get_contribution(&id, &ana), 300);

    // Anyone may trigger a claim, with no signature, but it pays the recipient.
    w.pool.mock_auths(&[]).claim(&id);
    assert_eq!(w.token.balance(&w.recipient), 150);
}

/// The rounding trap: claim, then leave in the same second, with shares that
/// never divide evenly. Rounding `kept` down here would leave the pool short.
#[test]
fn rounding_never_leaves_the_pool_short() {
    let w = world();
    let id = w.open(9, 7);
    let backers = [w.backer(id, 3), w.backer(id, 3), w.backer(id, 3)];
    w.at(3);
    w.pool.claim(&id); // 9 * 3 / 7 = 3
    for b in &backers {
        w.pool.leave(&id, b); // 3 * 3 / 7 = 1.28: 2 kept, 1 returned
    }
    assert_eq!(w.pool.claimable(&id), 3);
    w.pool.claim(&id);
    assert_eq!(w.held(), 0);
}

/// Random claims and departures. After every step the recipient's earnings must
/// not have dropped, and the pool must be able to pay everyone still owed.
#[test]
fn random_histories_always_stay_solvent() {
    // xorshift: fixed seeds, so a failure is repeatable.
    let mut seed: u64 = 0x9E37_79B9_7F4A_7C15;
    let mut rand = |below: u64| {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed % below
    };
    for _ in 0..60 {
        let w = world();
        let secs = 1 + rand(5_000);
        let shares: [i128; 6] = core::array::from_fn(|_| 1 + rand(100_000) as i128);
        let total: i128 = shares.iter().sum();
        let id = w.open(total, secs);
        let backers = shares.map(|c| w.backer(id, c));
        let mut inside = [true; 6];
        let (mut now, mut earned) = (0, 0);

        for _ in 0..15 {
            now += rand(secs / 6 + 2);
            w.at(now);
            if rand(3) == 0 {
                let _ = w.pool.try_claim(&id);
            } else {
                let i = rand(6) as usize;
                if w.pool.try_leave(&id, &backers[i]).is_ok() {
                    assert!(inside[i], "left twice");
                    inside[i] = false;
                    let fair = shares[i] - shares[i] * now as i128 / secs as i128;
                    let got = w.token.balance(&backers[i]);
                    assert!(got == fair || got == fair - 1, "unfair: {got} of {fair}");
                }
            }
            let earned_now = w.pool.get_pool(&id).claimed + w.pool.claimable(&id);
            assert!(earned_now >= earned, "the recipient lost earnings");
            earned = earned_now;
            assert!(w.held() >= w.pool.claimable(&id), "pool is short");
        }

        w.at(now + secs);
        let _ = w.pool.try_claim(&id);
        assert_eq!(w.held(), 0, "nothing may be stranded");
        let returned: i128 = backers.iter().map(|b| w.token.balance(b)).sum();
        assert_eq!(w.token.balance(&w.recipient) + returned, total);
    }
}
