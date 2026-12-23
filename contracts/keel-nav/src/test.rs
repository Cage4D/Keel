extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events, Ledger},
    vec, IntoVal, Symbol, Val, Vec,
};

const NOW: u64 = 1_800_000_000;
const NAV: i128 = 108_455_000_000_000;

struct T {
    env: Env,
    store: KeelNavClient<'static>,
    keeper: Address,
    asset: Address,
    sha: BytesN<32>,
}

fn setup() -> T {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    env.mock_all_auths();
    let id = env.register(KeelNav, (Address::generate(&env),));
    let store = KeelNavClient::new(&env, &id);
    let keeper = Address::generate(&env);
    store.set_keeper(&keeper, &true);
    let asset = Address::generate(&env);
    let sha = BytesN::from_array(&env, &[7; 32]);
    T {
        env,
        store,
        keeper,
        asset,
        sha,
    }
}

#[test]
fn stores_what_the_keeper_pushes() {
    let t = setup();
    assert_eq!(t.store.latest(&t.asset), None);
    t.store.push(&t.keeper, &t.asset, &NAV, &(NOW - 60), &t.sha);
    assert_eq!(
        t.store.latest(&t.asset),
        Some(NavRecord {
            nav: NAV,
            source_ts: NOW - 60,
            written_at: NOW,
            source_sha256: t.sha
        })
    );
}

#[test]
fn emits_the_value_time_and_fingerprint() {
    let t = setup();
    t.store.push(&t.keeper, &t.asset, &NAV, &(NOW - 60), &t.sha);
    let topics: Vec<Val> = (Symbol::new(&t.env, "nav"), t.asset.clone()).into_val(&t.env);
    let data: Val = (NAV, NOW - 60, t.sha.clone()).into_val(&t.env);
    assert_eq!(
        t.env.events().all(),
        vec![&t.env, (t.store.address.clone(), topics, data)]
    );
}

#[test]
fn refuses_accounts_that_are_not_keepers() {
    let t = setup();
    let stranger = Address::generate(&t.env);
    assert_eq!(
        t.store.try_push(&stranger, &t.asset, &NAV, &NOW, &t.sha),
        Err(Ok(NavError::NotKeeper.into()))
    );
    t.store.set_keeper(&t.keeper, &false);
    assert_eq!(
        t.store.try_push(&t.keeper, &t.asset, &NAV, &NOW, &t.sha),
        Err(Ok(NavError::NotKeeper.into()))
    );
}

#[test]
fn needs_the_keepers_signature() {
    let t = setup();
    t.env.set_auths(&[]);
    assert!(t
        .store
        .try_push(&t.keeper, &t.asset, &NAV, &NOW, &t.sha)
        .is_err());
}

#[test]
fn refuses_bad_values() {
    let t = setup();
    for nav in [0, -1] {
        assert_eq!(
            t.store.try_push(&t.keeper, &t.asset, &nav, &NOW, &t.sha),
            Err(Ok(NavError::BadNav.into()))
        );
    }
    assert_eq!(
        t.store
            .try_push(&t.keeper, &t.asset, &NAV, &(NOW + 301), &t.sha),
        Err(Ok(NavError::FromTheFuture.into()))
    );
}

#[test]
fn never_goes_back_to_an_older_value() {
    let t = setup();
    t.store.push(&t.keeper, &t.asset, &NAV, &NOW, &t.sha);
    assert_eq!(
        t.store
            .try_push(&t.keeper, &t.asset, &NAV, &(NOW - 1), &t.sha),
        Err(Ok(NavError::OlderThanStored.into()))
    );
}
