//! Reading prices from other contracts. Any failure becomes "no price".

use crate::Source;
use feed_types::{NavStoreClient, PriceData, RedStoneClient, Sep40Client, DECIMALS};
use soroban_sdk::{Address, Env};

const REDSTONE_DECIMALS: u32 = 8;

pub fn read(env: &Env, source: &Source) -> Option<PriceData> {
    match source {
        Source::Sep40(contract, asset) => {
            let feed = Sep40Client::new(env, contract);
            let last = feed.try_lastprice(asset).ok()?.ok()??;
            let decimals = feed.try_decimals().ok()?.ok()?;
            Some(PriceData {
                price: rescale(last.price, decimals)?,
                timestamp: last.timestamp,
            })
        }
        Source::RedStone(adapter, feed_id) => {
            let last = RedStoneClient::new(env, adapter)
                .try_read_price_data_for_feed(feed_id)
                .ok()?
                .ok()?;
            let raw = i128::try_from(last.price.to_u128()?).ok()?;
            Some(PriceData {
                price: rescale(raw, REDSTONE_DECIMALS)?,
                timestamp: last.package_timestamp / 1000,
            })
        }
    }
}

/// What the bond is worth, dated by when its issuer published it.
pub fn read_nav(env: &Env, store: &Address, token: &Address) -> Option<PriceData> {
    let r = NavStoreClient::new(env, store)
        .try_latest(token)
        .ok()?
        .ok()??;
    Some(PriceData {
        price: r.nav,
        timestamp: r.source_ts,
    })
}

/// Convert a price to 14 decimals.
fn rescale(price: i128, from: u32) -> Option<i128> {
    if from <= DECIMALS {
        price.checked_mul(10i128.checked_pow(DECIMALS - from)?)
    } else {
        price.checked_div(10i128.checked_pow(from - DECIMALS)?)
    }
}
