#![no_std]
//! Cascade — programmable money streams on Stellar / Soroban.
//!
//! A single contract instance is a registry of many *streams*. A stream moves a
//! locked `deposit` of a token from a `sender` to a `recipient` continuously and
//! linearly between `start_time` and `end_time`, with an optional `cliff_time`
//! before which nothing can be withdrawn. This one primitive expresses:
//!
//!   * **Payroll**      — a 30-day salary that accrues every second.
//!   * **Subscriptions**— value that flows to a provider in real time.
//!   * **Vesting**      — tokens that unlock over months, after a cliff.
//!   * **Grants**       — milestone funding that drips out over time.
//!
//! Lifecycle:
//!   1. `create_stream` — `sender` locks the full deposit up front. Returns a
//!      numeric stream id.
//!   2. `withdraw`      — `recipient` pulls any amount up to what has vested so
//!      far (vested minus already-withdrawn). Can be called any number of times.
//!   3. `cancel`        — `sender` stops the stream. The recipient keeps exactly
//!      what had vested at the moment of cancellation; the sender is refunded the
//!      un-vested remainder. Neither party can take more than their fair share.
//!
//! Solvency invariant: the contract's token balance always equals the sum over
//! all streams of `deposit - withdrawn - refunded`. The contract never pays out
//! more than was deposited, and the two parties can never jointly claim more
//! than `deposit`.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Env, String,
};

// Storage TTL management. Stellar closes a ledger roughly every 5s (~17,280 per
// day). Persistent entries are archived once their TTL lapses, so stream and
// instance entries are bumped far past any realistic stream lifetime on every
// touch. `extend_ttl` is clamped to the network max, so a generous value is safe.
const LEDGERS_PER_DAY: u32 = 17_280;
const BUMP_THRESHOLD: u32 = LEDGERS_PER_DAY * 200;
const BUMP_AMOUNT: u32 = LEDGERS_PER_DAY * 230;

/// Storage keys. Stream rows are `persistent`; the counter lives in `instance`
/// storage alongside the contract.
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// Number of streams ever created (also the next stream id).
    StreamCount,
    /// A stream, keyed by id.
    Stream(u32),
}

/// A continuous payment stream.
#[contracttype]
#[derive(Clone)]
pub struct Stream {
    /// Who funds the stream (and may cancel it).
    pub sender: Address,
    /// Who the value flows to.
    pub recipient: Address,
    /// The token contract (Stellar Asset Contract) being streamed.
    pub token: Address,
    /// Total locked at creation, in the token's smallest unit (stroops for XLM).
    pub deposit: i128,
    /// When accrual begins (unix seconds).
    pub start_time: u64,
    /// Nothing is withdrawable before this time (>= start, <= end). Equal to
    /// `start_time` means "no cliff".
    pub cliff_time: u64,
    /// When accrual completes and the full deposit has vested (unix seconds).
    pub end_time: u64,
    /// How much the recipient has already pulled out.
    pub withdrawn: i128,
    /// True once the sender has cancelled the stream.
    pub canceled: bool,
    /// The timestamp accrual was frozen at on cancellation (0 while active).
    pub canceled_at: u64,
    /// Human-readable label shown in the UI.
    pub title: String,
    /// UI preset: 0 custom, 1 payroll, 2 subscription, 3 vesting, 4 grant.
    pub kind: u32,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    StreamNotFound = 1,
    InvalidAmount = 2,
    InvalidTimes = 3,
    NothingToWithdraw = 4,
    InsufficientlyVested = 5,
    AlreadyCanceled = 6,
    SameParty = 7,
}

/// Emitted when a stream is opened.
#[contractevent]
pub struct Created {
    #[topic]
    pub stream_id: u32,
    #[topic]
    pub sender: Address,
    #[topic]
    pub recipient: Address,
    pub stream: Stream,
}

/// Emitted when a recipient withdraws vested funds.
#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub stream_id: u32,
    #[topic]
    pub recipient: Address,
    pub amount: i128,
}

/// Emitted when a sender cancels a stream.
#[contractevent]
pub struct Canceled {
    #[topic]
    pub stream_id: u32,
    /// Amount that had vested to the recipient (kept claimable).
    pub vested: i128,
    /// Un-vested amount returned to the sender.
    pub refunded: i128,
}

#[contract]
pub struct Cascade;

#[contractimpl]
impl Cascade {
    /// Open a new stream. `sender` must authorize, and the full `deposit` is
    /// pulled from `sender` into this contract up front. Returns the stream id.
    #[allow(clippy::too_many_arguments)]
    pub fn create_stream(
        env: Env,
        sender: Address,
        recipient: Address,
        token: Address,
        deposit: i128,
        start_time: u64,
        cliff_time: u64,
        end_time: u64,
        title: String,
        kind: u32,
    ) -> u32 {
        sender.require_auth();

        if sender == recipient {
            panic_with_error!(&env, Error::SameParty);
        }
        if deposit <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        // end must be strictly after start, the stream must have future value
        // (end in the future), and the cliff must sit within [start, end].
        let now = env.ledger().timestamp();
        if end_time <= start_time
            || end_time <= now
            || cliff_time < start_time
            || cliff_time > end_time
        {
            panic_with_error!(&env, Error::InvalidTimes);
        }

        let id: u32 = env
            .storage()
            .instance()
            .get(&DataKey::StreamCount)
            .unwrap_or(0);

        let stream = Stream {
            sender: sender.clone(),
            recipient: recipient.clone(),
            token: token.clone(),
            deposit,
            start_time,
            cliff_time,
            end_time,
            withdrawn: 0,
            canceled: false,
            canceled_at: 0,
            title,
            kind,
        };

        // Effects before interaction.
        env.storage()
            .persistent()
            .set(&DataKey::Stream(id), &stream);
        env.storage()
            .instance()
            .set(&DataKey::StreamCount, &(id + 1));
        Self::bump_stream(&env, id);
        Self::bump_instance(&env);

        // Pull the deposit in. Requires `sender` to have authorized the transfer.
        token::Client::new(&env, &token).transfer(
            &sender,
            env.current_contract_address(),
            &deposit,
        );

        Created {
            stream_id: id,
            sender,
            recipient,
            stream,
        }
        .publish(&env);
        id
    }

    /// Withdraw `amount` of vested funds to the recipient. `recipient` must
    /// authorize. `amount` must not exceed the currently withdrawable balance.
    pub fn withdraw(env: Env, stream_id: u32, amount: i128) {
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }

        let mut stream = Self::load(&env, stream_id);
        stream.recipient.require_auth();

        let available = Self::vested_of(&env, &stream) - stream.withdrawn;
        if available <= 0 {
            panic_with_error!(&env, Error::NothingToWithdraw);
        }
        if amount > available {
            panic_with_error!(&env, Error::InsufficientlyVested);
        }

        // Effects before interaction: credit the withdrawal before paying out, so
        // a reentrant or repeated call can never double-spend a stream.
        stream.withdrawn += amount;
        let recipient = stream.recipient.clone();
        let token = stream.token.clone();
        env.storage()
            .persistent()
            .set(&DataKey::Stream(stream_id), &stream);
        Self::bump_stream(&env, stream_id);

        token::Client::new(&env, &token).transfer(
            &env.current_contract_address(),
            &recipient,
            &amount,
        );

        Withdrawn {
            stream_id,
            recipient,
            amount,
        }
        .publish(&env);
    }

    /// Cancel a stream. Only the `sender` may cancel. The recipient keeps exactly
    /// what had vested at this moment (still withdrawable afterwards); the sender
    /// is refunded the remaining un-vested amount immediately.
    pub fn cancel(env: Env, stream_id: u32) {
        let mut stream = Self::load(&env, stream_id);
        stream.sender.require_auth();

        if stream.canceled {
            panic_with_error!(&env, Error::AlreadyCanceled);
        }

        let vested = Self::vested_of(&env, &stream);
        let refund = stream.deposit - vested;

        // Effects before interaction: freeze accrual at `now` and mark cancelled
        // before moving any tokens.
        stream.canceled = true;
        stream.canceled_at = env.ledger().timestamp();
        let sender = stream.sender.clone();
        let token = stream.token.clone();
        env.storage()
            .persistent()
            .set(&DataKey::Stream(stream_id), &stream);
        Self::bump_stream(&env, stream_id);

        if refund > 0 {
            token::Client::new(&env, &token).transfer(
                &env.current_contract_address(),
                &sender,
                &refund,
            );
        }

        Canceled {
            stream_id,
            vested,
            refunded: refund,
        }
        .publish(&env);
    }

    // ---- read-only views ----

    pub fn get_stream(env: Env, stream_id: u32) -> Stream {
        Self::load(&env, stream_id)
    }

    /// Total amount vested so far (frozen at cancellation time if cancelled).
    pub fn vested_amount(env: Env, stream_id: u32) -> i128 {
        let stream = Self::load(&env, stream_id);
        Self::vested_of(&env, &stream)
    }

    /// Amount the recipient can withdraw right now (vested minus withdrawn).
    pub fn withdrawable(env: Env, stream_id: u32) -> i128 {
        let stream = Self::load(&env, stream_id);
        let avail = Self::vested_of(&env, &stream) - stream.withdrawn;
        if avail > 0 {
            avail
        } else {
            0
        }
    }

    pub fn stream_count(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::StreamCount)
            .unwrap_or(0)
    }

    // ---- internal ----

    /// Linear vesting with a cliff. Returns the amount vested at the effective
    /// time — `now` for an active stream, or the cancellation time for a
    /// cancelled one. Nothing vests before the cliff; everything has vested at or
    /// after `end_time`.
    fn vested_of(env: &Env, s: &Stream) -> i128 {
        let t = if s.canceled {
            s.canceled_at
        } else {
            env.ledger().timestamp()
        };

        if t < s.cliff_time || t <= s.start_time {
            return 0;
        }
        if t >= s.end_time {
            return s.deposit;
        }
        let elapsed = (t - s.start_time) as i128;
        let duration = (s.end_time - s.start_time) as i128;
        // deposit * elapsed / duration. `overflow-checks` makes the multiply
        // revert rather than wrap on absurdly large deposits.
        s.deposit * elapsed / duration
    }

    /// Load a stream, keeping its storage (and the instance) alive on access.
    fn load(env: &Env, stream_id: u32) -> Stream {
        let stream: Stream = env
            .storage()
            .persistent()
            .get(&DataKey::Stream(stream_id))
            .unwrap_or_else(|| panic_with_error!(env, Error::StreamNotFound));
        Self::bump_stream(env, stream_id);
        Self::bump_instance(env);
        stream
    }

    fn bump_instance(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(BUMP_THRESHOLD, BUMP_AMOUNT);
    }

    fn bump_stream(env: &Env, stream_id: u32) {
        env.storage().persistent().extend_ttl(
            &DataKey::Stream(stream_id),
            BUMP_THRESHOLD,
            BUMP_AMOUNT,
        );
    }
}

#[cfg(test)]
mod test;

#[cfg(test)]
mod security;
