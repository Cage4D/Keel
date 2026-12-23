#![no_std]
//! Types and clients for the price sources Keel reads and the interface it exposes.

use soroban_sdk::{contractclient, contracttype, Address, Env, String, Symbol, U256};

/// Every price in this repo is a USD value with 14 decimals.
pub const DECIMALS: u32 = 14;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

/// The part of SEP-40 that Blend and Keel call.
#[contractclient(name = "Sep40Client")]
pub trait Sep40 {
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
    fn decimals(env: Env) -> u32;
}

/// RedStone's multi-feed adapter: 8 decimals, timestamps in milliseconds.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedStonePrice {
    pub package_timestamp: u64,
    pub price: U256,
    pub write_timestamp: u64,
}

#[contractclient(name = "RedStoneClient")]
pub trait RedStoneAdapter {
    fn read_price_data_for_feed(env: Env, feed_id: String) -> RedStonePrice;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavRecord {
    /// What one token is worth, in USD with 14 decimals.
    pub nav: i128,
    /// When the issuer published the value.
    pub source_ts: u64,
    /// When it was written on-chain.
    pub written_at: u64,
    /// sha256 of the issuer's exact response body.
    pub source_sha256: soroban_sdk::BytesN<32>,
}

#[contractclient(name = "NavStoreClient")]
pub trait NavStore {
    fn latest(env: Env, asset: Address) -> Option<NavRecord>;
}
