//! Issue #1172: the canvas side builds its store afresh for every call, and a pack version this
//! process already checked is not checked again, so the hub's later calls don't pay for it.
//!
//! Lanes' check (its libraries and interfaces, which Logic checks) counts in none of the sandbox's
//! counters, so this reads its cost: it is most of a first call, and a later call that checks it
//! again takes about as long. The bound is a ratio, not a
//! time, so a loaded machine slows both sides alike.
#![cfg(unix)]

mod common;

use common::{Side, Store};
use serde_json::{json, Value};

#[test]
fn a_checked_pack_version_is_not_checked_again_on_a_later_call() {
    let evidence = Store::new("1172-vet");
    let mut core = Side::open(json!({"evidence": evidence.0, "sessions": {}, "record": {},
        "docs": {}, "packs": common::packs("lanes")}));
    let call = json!({"call": {"call": "packs"}});

    // A row's `checks` counts this call's store's runs, so only the rest is compared.
    let held = |reply: &Value| {
        let r = &reply["reply"]["packs"][0];
        json!([r["state"], r["version"], r["issues"], r["layouts"]])
    };
    let (first, first_s) = core.timed(call.clone());
    let row = held(&first);
    assert_eq!(
        row[0], "installed",
        "the first call checks and installs lanes: {first}"
    );
    let mut later = Vec::new();
    for _ in 0..3 {
        let (again, s) = core.timed(call.clone());
        assert_eq!(
            held(&again),
            row,
            "a later call changed lanes' row: {again}"
        );
        later.push(s);
    }
    let fastest = later.iter().cloned().fold(f64::INFINITY, f64::min);
    println!("first call {first_s:.3} s, later calls {later:.3?} s");
    assert!(
        fastest < first_s / 4.0,
        "a later call took {fastest:.3} s against the first's {first_s:.3} s: it checked lanes again"
    );
}
