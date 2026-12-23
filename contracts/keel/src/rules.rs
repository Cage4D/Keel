//! The pricing rules. Pure: no storage, no clock, no calls to other contracts.
//! `packages/shared` holds a TypeScript port that CI compares with these.

use feed_types::PriceData;
use soroban_sdk::{contracttype, Env, Vec};

pub const BPS: i128 = 10_000;
/// How far ahead of the ledger a source's clock may run.
const MAX_CLOCK_SKEW_SECS: u64 = 300;

/// Why Keel gave no price. The SDK can't put an integer enum inside an `Option`,
/// so an accepted price carries `NotRefused`.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Refusal {
    NotRefused = 0,
    AboveBand = 1,
    BelowBand = 2,
    MarketStale = 3,
    NavStale = 4,
    NotEnoughFresh = 5,
    SourcesDisagree = 6,
    UnknownAsset = 7,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Verdict {
    pub accepted: bool,
    pub price: Option<i128>,
    pub timestamp: Option<u64>,
    pub market: Option<i128>,
    pub nav: Option<i128>,
    /// How far the market price is from what the bond is worth, rounded toward zero.
    pub gap_bps: Option<i32>,
    pub refusal: Refusal,
}

impl Verdict {
    pub fn accepted(price: i128, timestamp: u64) -> Self {
        Verdict {
            accepted: true,
            price: Some(price),
            timestamp: Some(timestamp),
            market: None,
            nav: None,
            gap_bps: None,
            refusal: Refusal::NotRefused,
        }
    }

    pub fn refused(why: Refusal) -> Self {
        Verdict {
            accepted: false,
            price: None,
            timestamp: None,
            market: None,
            nav: None,
            gap_bps: None,
            refusal: why,
        }
    }
}

/// A price counts only if it's positive, no older than `max_age`, and not from the future.
fn fresh(p: &Option<PriceData>, max_age: u64, now: u64) -> bool {
    matches!(p, Some(p) if p.price > 0
        && now.saturating_sub(p.timestamp) <= max_age
        && p.timestamp <= now.saturating_add(MAX_CLOCK_SKEW_SECS))
}

/// Is `diff` more than `bps` of `of`? Exact; an overflow counts as "yes".
fn exceeds(diff: i128, of: i128, bps: u32) -> bool {
    match (diff.checked_mul(BPS), of.checked_mul(bps as i128)) {
        (Some(d), Some(limit)) => d > limit,
        _ => true,
    }
}

/// Pass the market price through only while it stays within the band around
/// what the bond is worth.
pub fn nav_band(
    market: Option<PriceData>,
    nav: Option<PriceData>,
    band_bps: u32,
    max_market_age: u64,
    max_nav_age: u64,
    now: u64,
) -> Verdict {
    let seen = |v: Verdict| Verdict {
        market: market.as_ref().map(|p| p.price),
        nav: nav.as_ref().map(|p| p.price),
        ..v
    };
    if !fresh(&nav, max_nav_age, now) {
        return seen(Verdict::refused(Refusal::NavStale));
    }
    if !fresh(&market, max_market_age, now) {
        return seen(Verdict::refused(Refusal::MarketStale));
    }
    let (Some(m), Some(n)) = (&market, &nav) else {
        return seen(Verdict::refused(Refusal::MarketStale));
    };

    // Both are positive here, so the subtraction can't overflow.
    let diff = m.price - n.price;
    let gap_bps = Some(match diff.checked_mul(BPS) {
        Some(d) => (d / n.price).clamp(i32::MIN as i128, i32::MAX as i128) as i32,
        None if diff > 0 => i32::MAX,
        None => i32::MIN,
    });
    let verdict = if !exceeds(diff.abs(), n.price, band_bps) {
        Verdict::accepted(m.price, m.timestamp.min(n.timestamp))
    } else if diff > 0 {
        Verdict::refused(Refusal::AboveBand)
    } else {
        Verdict::refused(Refusal::BelowBand)
    };
    seen(Verdict { gap_bps, ..verdict })
}

/// The middle price of the fresh sources that agree with each other.
pub fn median(
    env: &Env,
    readings: Vec<PriceData>,
    max_age: u64,
    max_deviation_bps: u32,
    min_agree: u32,
    now: u64,
) -> Verdict {
    let mut usable = Vec::new(env);
    for r in readings.iter() {
        if fresh(&Some(r.clone()), max_age, now) {
            insert_sorted(&mut usable, r);
        }
    }
    if usable.is_empty() || usable.len() < min_agree {
        return Verdict::refused(Refusal::NotEnoughFresh);
    }
    let mid = middle(&usable);
    let mut agree = Vec::new(env);
    for r in usable.iter() {
        if !exceeds((r.price - mid).abs(), mid, max_deviation_bps) {
            agree.push_back(r);
        }
    }
    if agree.is_empty() || agree.len() < min_agree {
        return Verdict::refused(Refusal::SourcesDisagree);
    }
    let oldest = agree.iter().map(|r| r.timestamp).min().unwrap_or(0);
    Verdict::accepted(middle(&agree), oldest)
}

fn insert_sorted(list: &mut Vec<PriceData>, item: PriceData) {
    let at = list
        .iter()
        .position(|x| x.price > item.price)
        .unwrap_or(list.len() as usize);
    list.insert(at as u32, item);
}

/// Median of a non-empty list sorted by price.
fn middle(sorted: &Vec<PriceData>) -> i128 {
    let n = sorted.len();
    let hi = sorted.get_unchecked(n / 2).price;
    if n % 2 == 1 {
        return hi;
    }
    let lo = sorted.get_unchecked(n / 2 - 1).price;
    lo + (hi - lo) / 2
}
