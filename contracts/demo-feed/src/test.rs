extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    Symbol,
};

fn setup() -> (Env, DemoFeedClient<'static>, Address) {
    let env = Env::default();
    let admin = Address::generate(&env);
    let id = env.register(DemoFeed, (admin,));
    let token = Address::generate(&env);
    (env.clone(), DemoFeedClient::new(&env, &id), token)
}

#[test]
fn returns_the_price_it_was_given_with_the_current_time() {
    let (env, feed, token) = setup();
    env.mock_all_auths();
    feed.set_price(&token, &107);
    env.ledger().set_timestamp(5_000);
    let got = feed.lastprice(&Asset::Stellar(token)).unwrap();
    assert_eq!(
        got,
        PriceData {
            price: 107,
            timestamp: 5_000
        }
    );
}

#[test]
fn has_no_price_for_assets_it_does_not_know() {
    let (env, feed, token) = setup();
    assert_eq!(feed.lastprice(&Asset::Stellar(token)), None);
    assert_eq!(
        feed.lastprice(&Asset::Other(Symbol::new(&env, "USTRY"))),
        None
    );
}

#[test]
fn rejects_zero_and_negative_prices() {
    let (env, feed, token) = setup();
    env.mock_all_auths();
    assert!(feed.try_set_price(&token, &0).is_err());
    assert!(feed.try_set_price(&token, &-1).is_err());
}

#[test]
fn only_the_admin_can_set_a_price() {
    let (_env, feed, token) = setup();
    assert!(feed.try_set_price(&token, &107).is_err());
}
