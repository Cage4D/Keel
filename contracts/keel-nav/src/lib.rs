#![no_std]
//! What each bond is worth, as its issuer published it.
//!
//! Every write carries the sha256 of the issuer's response, so anyone can check
//! the stored value against the response it came from.

use feed_types::NavRecord;
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    BytesN, Env,
};

const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND: u32 = 500_000;
/// How far ahead of the ledger an issuer's clock may run.
const MAX_CLOCK_SKEW_SECS: u64 = 300;

#[contracttype]
enum Key {
    Admin,
    Keeper(Address),
    Nav(Address),
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum NavError {
    NotKeeper = 1,
    BadNav = 2,
    OlderThanStored = 3,
    FromTheFuture = 4,
}

#[contractevent(topics = ["keeper_set"], data_format = "single-value")]
pub struct KeeperSet {
    #[topic]
    pub keeper: Address,
    pub allowed: bool,
}

#[contractevent(topics = ["nav"], data_format = "vec")]
pub struct NavPushed {
    #[topic]
    pub asset: Address,
    pub nav: i128,
    pub source_ts: u64,
    pub source_sha256: BytesN<32>,
}

#[contract]
pub struct KeelNav;

#[contractimpl]
impl KeelNav {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
    }

    pub fn set_keeper(env: Env, keeper: Address, allowed: bool) {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        env.storage()
            .instance()
            .set(&Key::Keeper(keeper.clone()), &allowed);
        extend(&env);
        KeeperSet { keeper, allowed }.publish(&env);
    }

    pub fn push(
        env: Env,
        keeper: Address,
        asset: Address,
        nav: i128,
        source_ts: u64,
        source_sha256: BytesN<32>,
    ) {
        keeper.require_auth();
        let store = env.storage().instance();
        if !store.get(&Key::Keeper(keeper)).unwrap_or(false) {
            panic_with_error!(&env, NavError::NotKeeper);
        }
        if nav <= 0 {
            panic_with_error!(&env, NavError::BadNav);
        }
        let now = env.ledger().timestamp();
        if source_ts > now.saturating_add(MAX_CLOCK_SKEW_SECS) {
            panic_with_error!(&env, NavError::FromTheFuture);
        }
        let key = Key::Nav(asset.clone());
        if let Some(prev) = store.get::<_, NavRecord>(&key) {
            if source_ts < prev.source_ts {
                panic_with_error!(&env, NavError::OlderThanStored);
            }
        }
        store.set(
            &key,
            &NavRecord {
                nav,
                source_ts,
                written_at: now,
                source_sha256: source_sha256.clone(),
            },
        );
        extend(&env);
        NavPushed {
            asset,
            nav,
            source_ts,
            source_sha256,
        }
        .publish(&env);
    }

    pub fn latest(env: Env, asset: Address) -> Option<NavRecord> {
        env.storage().instance().get(&Key::Nav(asset))
    }
}

fn extend(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

#[cfg(test)]
mod test;
