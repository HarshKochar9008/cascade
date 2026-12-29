#![no_std]
//! Cascade pools — on-chain group payment pools on Stellar / Soroban.
//!
//! A single contract instance acts as a registry of many pools. Anyone can:
//!   1. `create_pool` — open a pool with a recipient, a token, a funding target
//!      and a deadline. You get back a numeric pool id (shareable as a link).
//!   2. `contribute`  — pay tokens into a pool. Per-contributor amounts are
//!      tracked so refunds are exact. Once the target is reached the pool stops
//!      accepting funds, so no contribution is taken that can't be refunded.
//!   3. `settle`      — once the target is met, pay the full balance to the
//!      recipient. Permissionless so anyone can trigger the payout.
//!   4. `refund`      — if the deadline passes without the target being met,
//!      each contributor can pull their own money back.
//!
//! A pool opened with `stream_secs > 0` pays by the second instead of all at
//! once. The contribution that meets the target starts it, and from then on:
//!   * `claim` — pay the recipient everything earned so far. Permissionless.
//!   * `leave` — a backer takes back their own unspent share and stops funding
//!     the recipient. Nobody votes, and nobody else's money is affected.
//!
//! Every contribution `c` behaves as its own stream: after `e` of `d` seconds
//! `c * e / d` of it belongs to the recipient. Summing those shares only needs
//! two running totals (`active` and `kept`), so the cost of every call is the
//! same whether a pool has two backers or two thousand.
//!
//! Solvency invariant: a streaming pool holds `active + kept - claimed`, which
//! always covers what is claimable plus what every remaining backer could take
//! back. Rounding goes against the backer who leaves, by at most one unit, so
//! the recipient's earnings never go down.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Env, String,
};

// Storage TTL management. Stellar closes a ledger roughly every 5s (~17,280 per
// day). Persistent entries are archived when their TTL lapses and then can't be
// read until restored, so we bump pool/contribution/instance entries well past
// any sane pool lifetime on every touch. `extend_to` is clamped to the network
// max, so a generous value is safe.
const LEDGERS_PER_DAY: u32 = 17_280;
const BUMP_THRESHOLD: u32 = LEDGERS_PER_DAY * 160;
const BUMP_AMOUNT: u32 = LEDGERS_PER_DAY * 180;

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
    /// True once funds have been paid out to the recipient in one go. Always
    /// false for a streaming pool.
    pub settled: bool,
    /// How long the payout takes once the target is met. 0 pays all at once.
    pub stream_secs: u64,
    /// When the payout started streaming (0 until then).
    pub started_at: u64,
    /// Contributions of the backers still funding the stream.
    pub active: i128,
    /// What backers who left had already paid the recipient by then.
    pub kept: i128,
    /// How much the recipient has been paid from the stream so far.
    pub claimed: i128,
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
    /// `settle` on a streaming pool: it pays through `claim` instead.
    PaysOverTime = 10,
    /// `claim` or `leave` on a pool that isn't streaming.
    NotStreaming = 11,
    NothingToClaim = 12,
    /// `leave` with no share left to take back.
    NothingToTakeBack = 13,
}

/// Emitted when a pool is opened.
#[contractevent]
pub struct Created {
    #[topic]
    pub pool_id: u32,
    pub pool: Pool,
}

/// Emitted when someone contributes to a pool.
#[contractevent]
pub struct Contributed {
    #[topic]
    pub pool_id: u32,
    #[topic]
    pub from: Address,
    pub amount: i128,
}

/// Emitted when a pool pays out to its recipient.
#[contractevent]
pub struct Settled {
    #[topic]
    pub pool_id: u32,
    pub total: i128,
}

/// Emitted when a contributor reclaims funds after a missed deadline.
#[contractevent]
pub struct Refunded {
    #[topic]
    pub pool_id: u32,
    #[topic]
    pub from: Address,
    pub amount: i128,
}

/// Emitted when a streaming pool meets its target and starts paying.
#[contractevent]
pub struct Started {
    #[topic]
    pub pool_id: u32,
    pub total: i128,
    pub started_at: u64,
}

/// Emitted when the recipient is paid what a streaming pool has earned them.
#[contractevent]
pub struct Claimed {
    #[topic]
    pub pool_id: u32,
    #[topic]
    pub recipient: Address,
    pub amount: i128,
}

/// Emitted when a backer leaves a streaming pool.
#[contractevent]
pub struct Left {
    #[topic]
    pub pool_id: u32,
    #[topic]
    pub from: Address,
    /// Unspent share returned to the backer.
    pub amount: i128,
    /// What their contribution had already paid the recipient.
    pub kept: i128,
}

#[contract]
pub struct CascadePool;

#[contractimpl]
impl CascadePool {
    /// Open a new pool. `organizer` must authorize. Returns the new pool id.
    /// `stream_secs` is how long the payout takes: 0 pays it all at once.
    #[allow(clippy::too_many_arguments)]
    pub fn create_pool(
        env: Env,
        organizer: Address,
        recipient: Address,
        token: Address,
        title: String,
        target: i128,
        deadline: u64,
        stream_secs: u64,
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
            stream_secs,
            started_at: 0,
            active: 0,
            kept: 0,
            claimed: 0,
        };

        env.storage().persistent().set(&DataKey::Pool(id), &pool);
        env.storage().instance().set(&DataKey::PoolCount, &(id + 1));
        Self::bump_pool(&env, id);
        Self::bump_instance(&env);

        Created { pool_id: id, pool }.publish(&env);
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
        // Close the pool to new funds once the goal is reached, so no one's
        // money is accepted that can neither be refunded nor is needed.
        if pool.total >= pool.target {
            panic_with_error!(&env, Error::TargetAlreadyMet);
        }

        // Effects before interaction: record the contribution and the new total
        // BEFORE moving tokens, so a malicious (non-SAC) token cannot re-enter
        // and corrupt accounting. The invocation is atomic, so if the transfer
        // reverts these writes roll back with it.
        let key = DataKey::Contribution(pool_id, from.clone());
        let prev: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        env.storage().persistent().set(&key, &(prev + amount));

        pool.total += amount;
        let starts = pool.stream_secs > 0 && pool.total >= pool.target;
        if starts {
            pool.started_at = env.ledger().timestamp();
            pool.active = pool.total;
        }
        env.storage()
            .persistent()
            .set(&DataKey::Pool(pool_id), &pool);

        Self::bump_contribution(&env, pool_id, &from);

        // Interaction last. Requires `from` to have authorized the transfer.
        token::Client::new(&env, &pool.token).transfer(
            &from,
            env.current_contract_address(),
            &amount,
        );

        Contributed {
            pool_id,
            from,
            amount,
        }
        .publish(&env);
        if starts {
            Started {
                pool_id,
                total: pool.total,
                started_at: pool.started_at,
            }
            .publish(&env);
        }
    }

    /// Pay the full balance to the recipient. Permissionless, but only allowed
    /// once the target has been reached, and not for streaming pools.
    pub fn settle(env: Env, pool_id: u32) {
        let mut pool = Self::load(&env, pool_id);
        if pool.stream_secs > 0 {
            panic_with_error!(&env, Error::PaysOverTime);
        }
        if pool.settled {
            panic_with_error!(&env, Error::AlreadySettled);
        }
        if pool.total < pool.target {
            panic_with_error!(&env, Error::TargetNotMet);
        }

        pool.settled = true;
        env.storage()
            .persistent()
            .set(&DataKey::Pool(pool_id), &pool);

        token::Client::new(&env, &pool.token).transfer(
            &env.current_contract_address(),
            &pool.recipient,
            &pool.total,
        );

        Settled {
            pool_id,
            total: pool.total,
        }
        .publish(&env);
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
        env.storage()
            .persistent()
            .set(&DataKey::Pool(pool_id), &pool);
        Self::bump_contribution(&env, pool_id, &from);

        token::Client::new(&env, &pool.token).transfer(
            &env.current_contract_address(),
            &from,
            &amount,
        );

        Refunded {
            pool_id,
            from,
            amount,
        }
        .publish(&env);
    }

    /// Pay the recipient everything a streaming pool has earned them so far.
    /// Permissionless, like `settle`: the money can only go to the recipient.
    pub fn claim(env: Env, pool_id: u32) {
        let mut pool = Self::load(&env, pool_id);
        if pool.started_at == 0 {
            panic_with_error!(&env, Error::NotStreaming);
        }
        let amount = Self::earned_of(&env, &pool) - pool.claimed;
        if amount <= 0 {
            panic_with_error!(&env, Error::NothingToClaim);
        }

        // Effects before interaction, as everywhere else.
        pool.claimed += amount;
        env.storage()
            .persistent()
            .set(&DataKey::Pool(pool_id), &pool);

        token::Client::new(&env, &pool.token).transfer(
            &env.current_contract_address(),
            &pool.recipient,
            &amount,
        );

        Claimed {
            pool_id,
            recipient: pool.recipient,
            amount,
        }
        .publish(&env);
    }

    /// Stop backing a streaming pool. `from` gets back the part of their own
    /// contribution that hasn't reached the recipient yet; the recipient keeps
    /// the rest, and every other backer's money keeps flowing.
    pub fn leave(env: Env, pool_id: u32, from: Address) {
        from.require_auth();

        let mut pool = Self::load(&env, pool_id);
        if pool.started_at == 0 {
            panic_with_error!(&env, Error::NotStreaming);
        }
        let key = DataKey::Contribution(pool_id, from.clone());
        let contributed: i128 = env.storage().persistent().get(&key).unwrap_or(0);

        // Round what they already paid UP. `earned_of` rounds the group's total
        // down, so rounding this down too could take back a unit the recipient
        // has already claimed and leave the pool short.
        let (elapsed, duration) = Self::progress(&env, &pool);
        let kept = (contributed * elapsed + duration - 1) / duration;
        let amount = contributed - kept;
        if amount <= 0 {
            panic_with_error!(&env, Error::NothingToTakeBack);
        }

        env.storage().persistent().set(&key, &0i128);
        pool.active -= contributed;
        pool.kept += kept;
        env.storage()
            .persistent()
            .set(&DataKey::Pool(pool_id), &pool);
        Self::bump_contribution(&env, pool_id, &from);

        token::Client::new(&env, &pool.token).transfer(
            &env.current_contract_address(),
            &from,
            &amount,
        );

        Left {
            pool_id,
            from,
            amount,
            kept,
        }
        .publish(&env);
    }

    // ---- read-only views ----

    pub fn get_pool(env: Env, pool_id: u32) -> Pool {
        Self::load(&env, pool_id)
    }

    pub fn get_contribution(env: Env, pool_id: u32, who: Address) -> i128 {
        let key = DataKey::Contribution(pool_id, who);
        let amount: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        if amount > 0 {
            env.storage()
                .persistent()
                .extend_ttl(&key, BUMP_THRESHOLD, BUMP_AMOUNT);
        }
        amount
    }

    /// What a streaming pool would pay its recipient right now.
    pub fn claimable(env: Env, pool_id: u32) -> i128 {
        let pool = Self::load(&env, pool_id);
        if pool.started_at == 0 {
            return 0;
        }
        Self::earned_of(&env, &pool) - pool.claimed
    }

    pub fn pool_count(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::PoolCount)
            .unwrap_or(0)
    }

    // ---- internal ----

    /// Seconds streamed so far and in total. Only for a pool that has started.
    fn progress(env: &Env, pool: &Pool) -> (i128, i128) {
        let elapsed = env.ledger().timestamp() - pool.started_at;
        (
            elapsed.min(pool.stream_secs) as i128,
            pool.stream_secs as i128,
        )
    }

    /// Everything the recipient has earned from a stream, claimed or not.
    fn earned_of(env: &Env, pool: &Pool) -> i128 {
        let (elapsed, duration) = Self::progress(env, pool);
        pool.kept + pool.active * elapsed / duration
    }

    /// Load a pool, keeping its storage (and the instance) alive on access.
    fn load(env: &Env, pool_id: u32) -> Pool {
        let pool: Pool = env
            .storage()
            .persistent()
            .get(&DataKey::Pool(pool_id))
            .unwrap_or_else(|| panic_with_error!(env, Error::PoolNotFound));
        Self::bump_pool(env, pool_id);
        Self::bump_instance(env);
        pool
    }

    fn bump_instance(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(BUMP_THRESHOLD, BUMP_AMOUNT);
    }

    fn bump_pool(env: &Env, pool_id: u32) {
        env.storage()
            .persistent()
            .extend_ttl(&DataKey::Pool(pool_id), BUMP_THRESHOLD, BUMP_AMOUNT);
    }

    fn bump_contribution(env: &Env, pool_id: u32, who: &Address) {
        env.storage().persistent().extend_ttl(
            &DataKey::Contribution(pool_id, who.clone()),
            BUMP_THRESHOLD,
            BUMP_AMOUNT,
        );
    }
}

#[cfg(test)]
mod test;

#[cfg(test)]
mod security;

#[cfg(test)]
mod streaming;
