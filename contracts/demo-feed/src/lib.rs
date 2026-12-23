#![no_std]
//! A market price feed we control, for the demo only.
//!
//! It stands in for the exchange price a pool would normally read, so the demo
//! can set the fake price. It keeps republishing its last price, as a live feed
//! would, so the timestamp is always the current ledger's.

use feed_types::{Asset, PriceData, DECIMALS};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Env,
};

const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND: u32 = 500_000;

#[contracttype]
enum Key {
    Admin,
    Price(Address),
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum FeedError {
    BadPrice = 1,
}

#[contractevent(topics = ["price_set"], data_format = "single-value")]
pub struct PriceSet {
    #[topic]
    pub asset: Address,
    pub price: i128,
}

#[contract]
pub struct DemoFeed;

#[contractimpl]
impl DemoFeed {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
    }

    pub fn set_price(env: Env, asset: Address, price: i128) {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        if price <= 0 {
            panic_with_error!(&env, FeedError::BadPrice);
        }
        env.storage()
            .instance()
            .set(&Key::Price(asset.clone()), &price);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        PriceSet { asset, price }.publish(&env);
    }

    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        let Asset::Stellar(token) = asset else {
            return None;
        };
        let price = env.storage().instance().get(&Key::Price(token))?;
        Some(PriceData {
            price,
            timestamp: env.ledger().timestamp(),
        })
    }

    pub fn decimals(_env: Env) -> u32 {
        DECIMALS
    }
}

#[cfg(test)]
mod test;
