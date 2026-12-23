extern crate std;
use super::*;
use demo_feed::{DemoFeed, DemoFeedClient};
use feed_types::RedStonePrice;
use keel_nav::{KeelNav, KeelNavClient};
use proptest::prelude::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    vec, BytesN, U256,
};

const USD: i128 = 100_000_000_000_000;
const NAV: i128 = 108_455_000_000_000;
const NOW: u64 = 1_800_000_000;
const DAY: u64 = 86_400;
const HOUR: u64 = 3_600;
const BAND: u32 = 300;

fn eval(market: i128, market_ts: u64, nav: i128, nav_ts: u64) -> Verdict {
    let env = Env::default();
    Keel::evaluate_nav(
        env,
        market,
        market_ts,
        nav,
        nav_ts,
        BAND,
        DAY,
        96 * HOUR,
        NOW,
    )
}

fn why(v: Verdict) -> Refusal {
    assert!(!v.accepted);
    assert_eq!((v.price, v.timestamp), (None, None));
    v.refusal
}

// The band rule

#[test]
fn accepts_the_market_price_unchanged_inside_the_band() {
    let v = eval(NAV + USD / 100, NOW - 10, NAV, NOW - 50);
    assert!(v.accepted);
    assert_eq!(v.price, Some(NAV + USD / 100));
    assert_eq!(v.refusal, Refusal::NotRefused);
    assert_eq!(v.timestamp, Some(NOW - 50), "dated by the older input");
}

#[test]
fn band_edges_are_inclusive() {
    let nav = 100 * USD;
    let edge = nav * BAND as i128 / 10_000;
    assert!(eval(nav + edge, NOW, nav, NOW).accepted);
    assert!(eval(nav - edge, NOW, nav, NOW).accepted);
    assert_eq!(why(eval(nav + edge + 1, NOW, nav, NOW)), Refusal::AboveBand);
    assert_eq!(why(eval(nav - edge - 1, NOW, nav, NOW)), Refusal::BelowBand);
}

#[test]
fn reports_the_gap() {
    assert_eq!(eval(2 * USD, NOW, USD, NOW).gap_bps, Some(10_000));
    assert_eq!(eval(USD / 2, NOW, USD, NOW).gap_bps, Some(-5_000));
}

#[test]
fn refuses_a_bond_value_past_its_age_limit() {
    assert!(eval(NAV, NOW, NAV, NOW - 72 * HOUR).accepted);
    assert!(eval(NAV, NOW, NAV, NOW - 96 * HOUR).accepted);
    assert_eq!(why(eval(NAV, NOW, NAV, NOW - 97 * HOUR)), Refusal::NavStale);
}

#[test]
fn refuses_an_old_market_price() {
    assert!(eval(NAV, NOW - DAY, NAV, NOW).accepted);
    assert_eq!(
        why(eval(NAV, NOW - DAY - 1, NAV, NOW)),
        Refusal::MarketStale
    );
}

#[test]
fn refuses_prices_from_the_future() {
    assert!(eval(NAV, NOW + 300, NAV, NOW + 300).accepted);
    for ts in [NOW + 301, NOW + 10 * 365 * DAY, u64::MAX] {
        assert_eq!(why(eval(NAV, ts, NAV, NOW)), Refusal::MarketStale);
        assert_eq!(why(eval(NAV, NOW, NAV, ts)), Refusal::NavStale);
    }
}

#[test]
fn zero_and_negative_inputs_count_as_missing() {
    for bad in [0, -1, i128::MIN] {
        assert_eq!(why(eval(bad, NOW, NAV, NOW)), Refusal::MarketStale);
        assert_eq!(why(eval(NAV, NOW, bad, NOW)), Refusal::NavStale);
    }
}

#[test]
fn huge_inputs_are_refused_without_overflowing() {
    assert_eq!(why(eval(i128::MAX, NOW, 1, NOW)), Refusal::AboveBand);
    assert_eq!(why(eval(1, NOW, i128::MAX, NOW)), Refusal::BelowBand);
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    #[test]
    fn inside_the_band_the_result_is_the_market_price(
        nav in 1_000_000i128..1_000 * USD, gap in -300i128..=300,
    ) {
        let market = nav + nav * gap / 10_000;
        let v = eval(market, NOW, nav, NOW);
        prop_assert!(v.accepted);
        prop_assert_eq!(v.price, Some(market));
    }

    #[test]
    fn outside_the_band_there_is_never_a_price(
        nav in 1_000_000i128..1_000 * USD, market in 1i128..100_000 * USD,
    ) {
        prop_assume!((market - nav).abs() * 10_000 > nav * BAND as i128);
        let v = eval(market, NOW, nav, NOW);
        prop_assert!(!v.accepted);
        prop_assert_eq!(v.price, None);
    }

    #[test]
    fn no_input_makes_it_fail_or_return_a_price_above_the_band(
        market in any::<i128>(), nav in any::<i128>(), mts in any::<u64>(), nts in any::<u64>(),
    ) {
        let v = eval(market, mts, nav, nts);
        prop_assert_eq!(v.accepted, v.price.is_some());
        if let Some(p) = v.price {
            prop_assert!(p > 0 && p - nav <= nav / 10_000 * BAND as i128 + BAND as i128);
        }
    }
}

#[test]
fn the_batch_check_matches_the_single_one() {
    let env = Env::default();
    let markets = [NAV, NAV * 104 / 100, NAV * 96 / 100, 107 * USD, 0];
    let mut points = Vec::new(&env);
    for market in markets {
        points.push_back(NavPoint {
            market,
            nav: NAV,
            at: NOW,
        });
    }
    let got = Keel::evaluate_nav_many(env.clone(), points, BAND);
    assert_eq!(got.len(), markets.len() as u32);
    for (i, market) in markets.into_iter().enumerate() {
        assert_eq!(got.get(i as u32).unwrap(), eval(market, NOW, NAV, NOW));
    }
}

/// `packages/shared/test/parity.test.ts` checks the TypeScript port against the same file.
#[test]
fn matches_the_shared_parity_table() {
    let rows = include_str!("../testdata/parity.csv")
        .trim()
        .lines()
        .skip(1);
    for row in rows {
        let c: std::vec::Vec<&str> = row.split(',').collect();
        let secs = |i: usize| c[i].parse::<u64>().unwrap();
        let v = Keel::evaluate_nav(
            Env::default(),
            c[0].parse().unwrap(),
            secs(1),
            c[2].parse().unwrap(),
            secs(3),
            c[4].parse().unwrap(),
            secs(5),
            secs(6),
            secs(7),
        );
        assert_eq!(v.accepted, c[8] == "1", "{row}");
        assert_eq!(v.gap_bps, c[9].parse().ok(), "{row}");
        assert_eq!(v.refusal as u32, c[10].parse::<u32>().unwrap(), "{row}");
    }
}

// The median rule

fn med(env: &Env, prices: &[(i128, u64)], min_agree: u32) -> Verdict {
    let mut list = Vec::new(env);
    for (price, timestamp) in prices {
        list.push_back(PriceData {
            price: *price,
            timestamp: *timestamp,
        });
    }
    rules::median(env, list, HOUR, 100, min_agree, NOW)
}

#[test]
fn median_takes_the_middle_price() {
    let env = Env::default();
    let v = med(&env, &[(1_002, NOW), (1_000, NOW - 9), (1_001, NOW)], 2);
    assert_eq!((v.price, v.timestamp), (Some(1_001), Some(NOW - 9)));
    assert_eq!(
        med(&env, &[(1_004, NOW), (1_000, NOW)], 2).price,
        Some(1_002)
    );
}

#[test]
fn median_drops_stale_missing_and_outlying_sources() {
    let env = Env::default();
    let v = med(
        &env,
        &[
            (1_000, NOW),
            (1_001, NOW),
            (900_000, NOW),
            (5, NOW - 2 * HOUR),
            (0, NOW),
        ],
        2,
    );
    assert_eq!(v.price, Some(1_000));
}

#[test]
fn median_refuses_when_too_few_sources_are_left() {
    let env = Env::default();
    assert_eq!(why(med(&env, &[], 1)), Refusal::NotEnoughFresh);
    assert_eq!(
        why(med(&env, &[(1_000, NOW), (1_000, NOW - 2 * HOUR)], 2)),
        Refusal::NotEnoughFresh
    );
    assert_eq!(
        why(med(&env, &[(1_000, NOW), (2_000, NOW)], 2)),
        Refusal::SourcesDisagree
    );
}

proptest! {
    #[test]
    fn median_stays_between_the_lowest_and_highest_source(
        prices in proptest::collection::vec(1i128..1_000 * USD, 1..8),
    ) {
        let env = Env::default();
        let list: std::vec::Vec<_> = prices.iter().map(|p| (*p, NOW)).collect();
        if let Some(p) = med(&env, &list, 1).price {
            prop_assert!(p >= *prices.iter().min().unwrap() && p <= *prices.iter().max().unwrap());
        }
    }
}

// The contract, with the real NAV store and market feed

#[contract]
struct FakeRedStone;

#[contractimpl]
impl FakeRedStone {
    pub fn read_price_data_for_feed(env: Env, feed_id: String) -> RedStonePrice {
        assert_eq!(feed_id, String::from_str(&env, "USDC"));
        let ms = env.ledger().timestamp() * 1000;
        RedStonePrice {
            package_timestamp: ms,
            price: U256::from_u32(&env, 99_984_889),
            write_timestamp: ms,
        }
    }
}

struct T {
    env: Env,
    keel: KeelClient<'static>,
    feed: DemoFeedClient<'static>,
    nav: KeelNavClient<'static>,
    keeper: Address,
    bond: Address,
}

impl T {
    fn bond(&self) -> Asset {
        Asset::Stellar(self.bond.clone())
    }
    fn push_nav(&self, nav: i128) {
        let sha = BytesN::from_array(&self.env, &[1; 32]);
        self.nav.push(
            &self.keeper,
            &self.bond,
            &nav,
            &self.env.ledger().timestamp(),
            &sha,
        );
    }
    fn market(&self) -> Source {
        Source::Sep40(self.feed.address.clone(), self.bond())
    }
}

fn setup() -> T {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);
    let admin = Address::generate(&env);
    let keel = KeelClient::new(&env, &env.register(Keel, (admin.clone(),)));
    let feed = DemoFeedClient::new(&env, &env.register(DemoFeed, (admin.clone(),)));
    let nav = KeelNavClient::new(&env, &env.register(KeelNav, (admin,)));
    let keeper = Address::generate(&env);
    nav.set_keeper(&keeper, &true);
    let t = T {
        bond: Address::generate(&env),
        env,
        keel,
        feed,
        nav,
        keeper,
    };
    t.keel.set_asset(
        &t.bond,
        &Mode::NavBand(NavBand {
            market: t.market(),
            nav: t.nav.address.clone(),
            band_bps: BAND,
            max_market_age: DAY,
            max_nav_age: DAY,
        }),
    );
    t.push_nav(NAV);
    t.feed.set_price(&t.bond, &NAV);
    t
}

#[test]
fn stops_the_attack_and_recovers() {
    let t = setup();
    assert_eq!(t.keel.lastprice(&t.bond()).unwrap().price, NAV);

    t.feed.set_price(&t.bond, &(107 * USD));
    assert_eq!(t.keel.lastprice(&t.bond()), None);
    let v = t.keel.check(&t.bond());
    assert_eq!(
        (v.refusal, v.market, v.nav),
        (Refusal::AboveBand, Some(107 * USD), Some(NAV))
    );

    t.feed.set_price(&t.bond, &NAV);
    assert_eq!(t.keel.lastprice(&t.bond()).unwrap().price, NAV);
}

#[test]
fn has_no_price_exactly_when_check_refuses() {
    let t = setup();
    for market in [
        1,
        NAV / 2,
        NAV * 97 / 100,
        NAV,
        NAV * 103 / 100,
        NAV * 104 / 100,
        107 * USD,
    ] {
        t.feed.set_price(&t.bond, &market);
        let v = t.keel.check(&t.bond());
        assert_eq!(t.keel.lastprice(&t.bond()).map(|p| p.price), v.price);
        assert_eq!(v.accepted, v.price.is_some());
    }
}

#[test]
fn refuses_once_the_bond_value_is_too_old() {
    let t = setup();
    t.env.ledger().set_timestamp(NOW + DAY);
    assert!(t.keel.lastprice(&t.bond()).is_some());
    t.env.ledger().set_timestamp(NOW + DAY + 1);
    assert_eq!(t.keel.check(&t.bond()).refusal, Refusal::NavStale);
}

#[test]
fn a_broken_source_means_no_price_not_a_crash() {
    let t = setup();
    let nobody = Address::generate(&t.env);
    let rule = |market, nav| {
        Mode::NavBand(NavBand {
            market,
            nav,
            band_bps: BAND,
            max_market_age: DAY,
            max_nav_age: DAY,
        })
    };
    t.keel.set_asset(
        &t.bond,
        &rule(
            Source::Sep40(nobody.clone(), t.bond()),
            t.nav.address.clone(),
        ),
    );
    assert_eq!(t.keel.check(&t.bond()).refusal, Refusal::MarketStale);
    // A contract that exists but has none of the functions Keel calls.
    t.keel
        .set_asset(&t.bond, &rule(t.market(), t.feed.address.clone()));
    assert_eq!(t.keel.check(&t.bond()).refusal, Refusal::NavStale);
}

#[test]
fn combines_two_kinds_of_source_for_a_liquid_asset() {
    let t = setup();
    let usdc = Address::generate(&t.env);
    let as_asset = Asset::Stellar(usdc.clone());
    t.feed.set_price(&usdc, &99_983_504_834_705);
    let redstone = t.env.register(FakeRedStone, ());
    t.keel.set_asset(
        &usdc,
        &Mode::Median(Median {
            sources: vec![
                &t.env,
                Source::Sep40(t.feed.address.clone(), as_asset.clone()),
                Source::RedStone(redstone, String::from_str(&t.env, "USDC")),
            ],
            max_age: DAY,
            max_deviation_bps: 100,
            min_agree: 2,
        }),
    );
    let got = t.keel.lastprice(&as_asset).unwrap();
    assert_eq!(got.price, (99_983_504_834_705 + 99_984_889_000_000) / 2);
    assert_eq!(got.timestamp, NOW);
}

#[test]
fn speaks_sep40() {
    let t = setup();
    assert_eq!(t.keel.decimals(), 14);
    assert_eq!(t.keel.resolution(), 300);
    assert_eq!(t.keel.base(), Asset::Other(Symbol::new(&t.env, "USD")));
    assert_eq!(t.keel.assets(), vec![&t.env, t.bond()]);
    assert_eq!(t.keel.price(&t.bond(), &NOW), None);
    assert_eq!(t.keel.prices(&t.bond(), &5).unwrap().len(), 1);
    assert_eq!(t.keel.prices(&t.bond(), &0), None);
    assert_eq!(
        t.keel
            .check(&Asset::Stellar(Address::generate(&t.env)))
            .refusal,
        Refusal::UnknownAsset
    );
    assert_eq!(t.keel.lastprice(&t.keel.base()), None);
}

#[test]
fn a_fixed_price_is_always_current() {
    let t = setup();
    t.keel.set_asset(&t.bond, &Mode::Fixed(USD));
    assert_eq!(
        t.keel.lastprice(&t.bond()),
        Some(PriceData {
            price: USD,
            timestamp: NOW
        })
    );
}

#[test]
fn only_the_admin_sets_rules_and_bad_rules_are_rejected() {
    let t = setup();
    assert!(t.keel.try_set_asset(&t.bond, &Mode::Fixed(0)).is_err());
    let median = |min_agree| {
        Mode::Median(Median {
            sources: vec![&t.env, t.market()],
            max_age: DAY,
            max_deviation_bps: 100,
            min_agree,
        })
    };
    assert!(t.keel.try_set_asset(&t.bond, &median(0)).is_err());
    assert!(t.keel.try_set_asset(&t.bond, &median(2)).is_err());
    assert!(t.keel.try_set_asset(&t.bond, &median(1)).is_ok());
    let twice = Mode::Median(Median {
        sources: vec![&t.env, t.market(), t.market()],
        max_age: DAY,
        max_deviation_bps: 100,
        min_agree: 2,
    });
    assert!(t.keel.try_set_asset(&t.bond, &twice).is_err());
    t.env.set_auths(&[]);
    assert!(t.keel.try_set_asset(&t.bond, &Mode::Fixed(USD)).is_err());
}
