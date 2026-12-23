#![no_std]
//! Keel: a price source for lending pools that refuses prices it can't back.
//!
//! For a tokenized treasury, the market price passes through only while it stays
//! close to what the bond is worth. For liquid assets, it's the median of the
//! sources that agree. When Keel refuses, `lastprice` returns nothing, so a pool
//! can't lend against the price.

mod rules;
mod sources;

use feed_types::{Asset, PriceData, DECIMALS};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Env, String, Symbol, Vec,
};

pub use rules::{Refusal, Verdict};

const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND: u32 = 500_000;
const RESOLUTION_SECS: u32 = 300;
const MAX_SOURCES: u32 = 8;

/// Where a price comes from.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Source {
    /// A SEP-40 contract, and the asset to ask it for.
    Sep40(Address, Asset),
    /// RedStone's multi-feed adapter, and the feed name.
    RedStone(Address, String),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavBand {
    pub market: Source,
    /// The contract that stores what the bond is worth.
    pub nav: Address,
    /// How far the market price may stray from it, in hundredths of a percent.
    pub band_bps: u32,
    pub max_market_age: u64,
    pub max_nav_age: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Median {
    pub sources: Vec<Source>,
    pub max_age: u64,
    pub max_deviation_bps: u32,
    pub min_agree: u32,
}

/// One past moment to check: the market price, what the bond was worth, and when.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavPoint {
    pub market: i128,
    pub nav: i128,
    pub at: u64,
}

/// How Keel prices an asset.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Mode {
    NavBand(NavBand),
    Median(Median),
    Fixed(i128),
}

#[contracttype]
enum Key {
    Admin,
    Tokens,
    Mode(Address),
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum KeelError {
    BadRule = 1,
}

#[contractevent(topics = ["asset_set"], data_format = "single-value")]
pub struct AssetSet {
    #[topic]
    pub token: Address,
    pub mode: Mode,
}

#[contract]
pub struct Keel;

#[contractimpl]
impl Keel {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
        env.storage()
            .instance()
            .set(&Key::Tokens, &Vec::<Address>::new(&env));
    }

    /// Set how `token` is priced. Admin only.
    pub fn set_asset(env: Env, token: Address, mode: Mode) {
        let store = env.storage().instance();
        let admin: Address = store.get(&Key::Admin).unwrap();
        admin.require_auth();
        if !valid(&mode) {
            panic_with_error!(&env, KeelError::BadRule);
        }
        let mut tokens: Vec<Address> = store.get(&Key::Tokens).unwrap();
        if !tokens.contains(&token) {
            tokens.push_back(token.clone());
            store.set(&Key::Tokens, &tokens);
        }
        store.set(&Key::Mode(token.clone()), &mode);
        store.extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        AssetSet { token, mode }.publish(&env);
    }

    /// How `token` is priced, if Keel knows it.
    pub fn mode(env: Env, token: Address) -> Option<Mode> {
        env.storage().instance().get(&Key::Mode(token))
    }

    /// Keel's decision on `asset` right now, with the reason. A source that
    /// fails counts as a missing price; it never makes this call fail.
    pub fn check(env: Env, asset: Asset) -> Verdict {
        let Asset::Stellar(token) = asset else {
            return Verdict::refused(Refusal::UnknownAsset);
        };
        let now = env.ledger().timestamp();
        match env.storage().instance().get(&Key::Mode(token.clone())) {
            None => Verdict::refused(Refusal::UnknownAsset),
            Some(Mode::Fixed(price)) => Verdict::accepted(price, now),
            Some(Mode::NavBand(rule)) => {
                let market = sources::read(&env, &rule.market);
                let nav = sources::read_nav(&env, &rule.nav, &token);
                rules::nav_band(
                    market,
                    nav,
                    rule.band_bps,
                    rule.max_market_age,
                    rule.max_nav_age,
                    now,
                )
            }
            Some(Mode::Median(rule)) => {
                let mut readings = Vec::new(&env);
                for source in rule.sources.iter() {
                    if let Some(p) = sources::read(&env, &source) {
                        readings.push_back(p);
                    }
                }
                rules::median(
                    &env,
                    readings,
                    rule.max_age,
                    rule.max_deviation_bps,
                    rule.min_agree,
                    now,
                )
            }
        }
    }

    /// The band rule on numbers you supply. Reads and changes nothing.
    #[allow(clippy::too_many_arguments)]
    pub fn evaluate_nav(
        _env: Env,
        market: i128,
        market_ts: u64,
        nav: i128,
        nav_ts: u64,
        band_bps: u32,
        max_market_age: u64,
        max_nav_age: u64,
        now: u64,
    ) -> Verdict {
        rules::nav_band(
            Some(PriceData {
                price: market,
                timestamp: market_ts,
            }),
            Some(PriceData {
                price: nav,
                timestamp: nav_ts,
            }),
            band_bps,
            max_market_age,
            max_nav_age,
            now,
        )
    }

    /// The band rule on a list of past moments, each judged as of its own time.
    /// Reads and changes nothing. The replay uses this.
    pub fn evaluate_nav_many(env: Env, points: Vec<NavPoint>, band_bps: u32) -> Vec<Verdict> {
        let mut out = Vec::new(&env);
        for p in points.iter() {
            let at = |price| {
                Some(PriceData {
                    price,
                    timestamp: p.at,
                })
            };
            out.push_back(rules::nav_band(
                at(p.market),
                at(p.nav),
                band_bps,
                0,
                0,
                p.at,
            ));
        }
        out
    }

    // SEP-40, the interface Blend pools call.

    pub fn base(env: Env) -> Asset {
        Asset::Other(Symbol::new(&env, "USD"))
    }

    pub fn assets(env: Env) -> Vec<Asset> {
        let tokens: Vec<Address> = env.storage().instance().get(&Key::Tokens).unwrap();
        let mut out = Vec::new(&env);
        for t in tokens.iter() {
            out.push_back(Asset::Stellar(t));
        }
        out
    }

    pub fn decimals(_env: Env) -> u32 {
        DECIMALS
    }

    pub fn resolution(_env: Env) -> u32 {
        RESOLUTION_SECS
    }

    /// The price a pool may use now, or nothing if Keel refuses it.
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        let v = Self::check(env, asset);
        match (v.accepted, v.price, v.timestamp) {
            (true, Some(price), Some(timestamp)) => Some(PriceData { price, timestamp }),
            _ => None,
        }
    }

    /// Keel keeps no history, so there is never a past price to return.
    pub fn price(_env: Env, _asset: Asset, _timestamp: u64) -> Option<PriceData> {
        None
    }

    /// Keel keeps no history, so this holds the current price at most.
    pub fn prices(env: Env, asset: Asset, records: u32) -> Option<Vec<PriceData>> {
        if records == 0 {
            return None;
        }
        let p = Self::lastprice(env.clone(), asset)?;
        Some(Vec::from_array(&env, [p]))
    }
}

fn valid(mode: &Mode) -> bool {
    match mode {
        Mode::Fixed(price) => *price > 0,
        Mode::NavBand(r) => {
            r.band_bps > 0
                && r.band_bps < rules::BPS as u32
                && r.max_market_age > 0
                && r.max_nav_age > 0
        }
        Mode::Median(r) => {
            r.min_agree > 0
                && r.min_agree <= r.sources.len()
                && r.sources.len() <= MAX_SOURCES
                && all_different(&r.sources)
                && r.max_age > 0
                && r.max_deviation_bps < rules::BPS as u32
        }
    }
}

/// A source listed twice would count as two that agree.
fn all_different(sources: &Vec<Source>) -> bool {
    (0..)
        .zip(sources.iter())
        .all(|(i, s)| sources.first_index_of(&s) == Some(i))
}

#[cfg(test)]
mod test;
