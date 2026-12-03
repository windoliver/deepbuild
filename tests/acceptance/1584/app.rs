fn main() {
    #[cfg(target_os = "macos")]
    std::process::exit(card::run());
    #[cfg(not(target_os = "macos"))]
    {
        println!("acceptance_1584_app: BLOCKED; the replica runs on macOS only, so no card was read");
        std::process::exit(1);
    }
}

#[cfg(target_os = "macos")]
mod card {
    use std::path::PathBuf;
    use std::time::Duration;

    use deep_replica::{CardSeen, Input, On, Phase, Replica, Source};
    use serde_json::{json, Value};

    pub fn run() -> i32 {
        let Ok(input) = std::env::var("DH1584_APP_CASE") else {
            eprintln!("acceptance_1584_app: set DH1584_APP_CASE to the case file the TypeScript tests write");
            return 2;
        };
        let text = std::fs::read_to_string(&input).unwrap_or_else(|error| panic!("{input}: {error}"));
        let case: Value = serde_json::from_str(&text).unwrap_or_else(|error| panic!("{input}: {error}"));
        let before = PathBuf::from(case["before"].as_str().expect("a case names its record before the kill"));
        let ask = case["ask"].as_str().expect("a case names its ask");
        let session = case["session"].as_str().expect("a case names its session");
        let mut replica = Replica::open(&before);
        replica.present(0, ask);
        replica.advance(Duration::from_millis(1_000));
        let live = replica.card_seen(0).map(seen);
        for event in case["after"].as_array().expect("a case lists the events after the kill") {
            let ts = event["ts"].as_u64().unwrap_or(0);
            if ts > replica.now() {
                replica.advance(Duration::from_millis(ts - replica.now()));
            }
            replica.append(session, event.clone());
        }
        replica.advance(Duration::from_millis(1_000));
        let up = replica.card(0);
        let after = replica.card_seen(0).map(seen);
        let mut sent = Vec::new();
        if after.is_some() {
            let at = replica.now();
            replica.press(0, Input { at, source: Source::Hid, on: On::Option(0), phase: Phase::Down });
            replica.press(0, Input { at: at + 80, source: Source::Hid, on: On::Option(0), phase: Phase::Up });
            replica.confirm(true);
            sent = replica.answers();
        }
        println!(
            "DH1584 {}",
            json!({"live": live, "card": up, "after": after, "sent": sent, "now": replica.now()})
        );
        0
    }

    fn seen(card: CardSeen) -> Value {
        json!({"ask": card.ask, "state": card.state, "text": card.text, "options": card.options})
    }
}
