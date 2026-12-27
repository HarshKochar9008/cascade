#![no_std]
//! BuzzSplit — on-chain group payment pools on Stellar / Soroban.
//!
//! A single contract instance acts as a registry of many pools. Anyone can:
//!   1. `create_pool` — open a pool with a recipient, a token, a funding target
//!      and a deadline. You get back a numeric pool id (shareable as a link).
//!   2. `contribute`  — pay tokens into a pool. Per-contributor amounts are
//!      tracked so refunds are exact.
//!   3. `settle`      — once the target is met, pay the full balance to the
//!      recipient. Permissionless so anyone can trigger the payout.
//!   4. `refund`      — if the deadline passes without the target being met,
//!      each contributor can pull their own money back.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, token,
    Address, Env, String,
};

/// Storage keys. Pool rows and contribution rows are `persistent`; the pool
/// counter lives in `instance` storage alongside the contract.
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// Number of pools ever created (also the next pool id).
    PoolCount,
    /// A pool, keyed by id.
    Pool(u32),
    /// A single address's running contribution to a pool.
    Contribution(u32, Address),
}

/// A funding pool.
#[contracttype]
#[derive(Clone)]
pub struct Pool {
    /// Who opened the pool.
    pub organizer: Address,
    /// Who receives the funds on settlement.
    pub recipient: Address,
    /// The token contract (Stellar Asset Contract) used for contributions.
    pub token: Address,
    /// Human-readable label, shown in the UI.
    pub title: String,
    /// Funding goal, in the token's smallest unit (stroops for XLM).
    pub target: i128,
    /// Unix timestamp after which the pool can no longer receive funds.
    pub deadline: u64,
    /// Total contributed so far.
    pub total: i128,
    /// True once funds have been paid out to the recipient.
    pub settled: bool,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    PoolNotFound = 1,
    AlreadySettled = 2,
    DeadlinePassed = 3,
    DeadlineNotReached = 4,
    TargetNotMet = 5,
    TargetAlreadyMet = 6,
    InvalidAmount = 7,
    NothingToRefund = 8,
    InvalidDeadline = 9,
}

#[contract]
pub struct BuzzSplit;

#[contractimpl]
impl BuzzSplit {
    /// Open a new pool. `organizer` must authorize. Returns the new pool id.
    pub fn create_pool(
        env: Env,
        organizer: Address,
        recipient: Address,
        token: Address,
        title: String,
        target: i128,
        deadline: u64,
    ) -> u32 {
        organizer.require_auth();

        if target <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        if deadline <= env.ledger().timestamp() {
            panic_with_error!(&env, Error::InvalidDeadline);
        }

        let id: u32 = env
            .storage()
            .instance()
            .get(&DataKey::PoolCount)
            .unwrap_or(0);

        let pool = Pool {
            organizer,
            recipient,
            token,
            title,
            target,
            deadline,
            total: 0,
            settled: false,
        };

        env.storage().persistent().set(&DataKey::Pool(id), &pool);
        env.storage()
            .instance()
            .set(&DataKey::PoolCount, &(id + 1));

        env.events().publish((symbol_short!("created"), id), pool);
        id
    }

    /// Contribute `amount` of the pool's token. `from` must authorize, and the
    /// transfer pulls tokens from `from` into this contract.
    pub fn contribute(env: Env, pool_id: u32, from: Address, amount: i128) {
        from.require_auth();

        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }

        let mut pool = Self::load(&env, pool_id);
        if pool.settled {
            panic_with_error!(&env, Error::AlreadySettled);
        }
        if env.ledger().timestamp() >= pool.deadline {
            panic_with_error!(&env, Error::DeadlinePassed);
        }

        // Move the tokens in. Requires `from` to have authorized the transfer.
        token::Client::new(&env, &pool.token).transfer(
            &from,
            &env.current_contract_address(),
            &amount,
        );

        let key = DataKey::Contribution(pool_id, from.clone());
        let prev: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        env.storage().persistent().set(&key, &(prev + amount));

        pool.total += amount;
        env.storage().persistent().set(&DataKey::Pool(pool_id), &pool);

        env.events()
            .publish((symbol_short!("contrib"), pool_id, from), amount);
    }

    /// Pay the full balance to the recipient. Permissionless, but only allowed
    /// once the target has been reached.
    pub fn settle(env: Env, pool_id: u32) {
        let mut pool = Self::load(&env, pool_id);
        if pool.settled {
            panic_with_error!(&env, Error::AlreadySettled);
        }
        if pool.total < pool.target {
            panic_with_error!(&env, Error::TargetNotMet);
        }

        pool.settled = true;
        env.storage().persistent().set(&DataKey::Pool(pool_id), &pool);

        token::Client::new(&env, &pool.token).transfer(
            &env.current_contract_address(),
            &pool.recipient,
            &pool.total,
        );

        env.events()
            .publish((symbol_short!("settled"), pool_id), pool.total);
    }

    /// Reclaim your contribution. Only after the deadline, only if the target
    /// was NOT met, and only your own funds.
    pub fn refund(env: Env, pool_id: u32, from: Address) {
        from.require_auth();

        let mut pool = Self::load(&env, pool_id);
        if pool.settled {
            panic_with_error!(&env, Error::AlreadySettled);
        }
        if env.ledger().timestamp() < pool.deadline {
            panic_with_error!(&env, Error::DeadlineNotReached);
        }
        if pool.total >= pool.target {
            // Target met: the correct action is `settle`, not refund.
            panic_with_error!(&env, Error::TargetAlreadyMet);
        }

        let key = DataKey::Contribution(pool_id, from.clone());
        let amount: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        if amount <= 0 {
            panic_with_error!(&env, Error::NothingToRefund);
        }

        // Zero out first, then pay, so a row can't be drained twice.
        env.storage().persistent().set(&key, &0i128);
        pool.total -= amount;
        env.storage().persistent().set(&DataKey::Pool(pool_id), &pool);

        token::Client::new(&env, &pool.token).transfer(
            &env.current_contract_address(),
            &from,
            &amount,
        );

        env.events()
            .publish((symbol_short!("refund"), pool_id, from), amount);
    }

    // ---- read-only views ----

    pub fn get_pool(env: Env, pool_id: u32) -> Pool {
        Self::load(&env, pool_id)
    }

    pub fn get_contribution(env: Env, pool_id: u32, who: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::Contribution(pool_id, who))
            .unwrap_or(0)
    }

    pub fn pool_count(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::PoolCount)
            .unwrap_or(0)
    }

    // ---- internal ----

    fn load(env: &Env, pool_id: u32) -> Pool {
        env.storage()
            .persistent()
            .get(&DataKey::Pool(pool_id))
            .unwrap_or_else(|| panic_with_error!(env, Error::PoolNotFound))
    }
}

#[cfg(test)]
mod test;
