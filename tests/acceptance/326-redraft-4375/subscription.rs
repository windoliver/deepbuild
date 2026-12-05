#[path = "hub.rs"]
mod hub;

use std::time::{Duration, Instant};

use deep_app::record::RecordReader;
use hub::{ask_created, Hub};

fn open_asks(reader: &RecordReader) -> usize {
    reader
        .view()
        .inbox
        .iter()
        .filter(|row| row["status"] != "closed")
        .count()
}

fn a_view_with_its_own_subscription_disagrees() {
    let hub = Hub::start();
    let mut needs_you =
        RecordReader::open(&hub.socket, &hub.token_file).expect("a reader opens on the test hub");
    let mut session =
        RecordReader::open(&hub.socket, &hub.token_file).expect("a second reader opens");
    hub.append(ask_created(1));
    let deadline = Instant::now() + Duration::from_secs(10);
    while open_asks(&needs_you) < 1 {
        needs_you
            .poll(Duration::from_millis(100))
            .expect("the reader polls");
        assert!(Instant::now() < deadline, "the reader never saw the frame");
    }
    assert_eq!(needs_you.view().log_pos, 1, "the reader moved to the frame's log_pos");
    assert_ne!(
        open_asks(&needs_you),
        open_asks(&session),
        "two readers polled apart agreed, so this wrong app can't fail the same-log_pos check"
    );
    assert_eq!(
        hub.subscriptions(),
        2,
        "two views that subscribe for themselves make two subscriptions"
    );
    session
        .poll(Duration::from_millis(100))
        .expect("the reader polls");
}

fn main() {
    let cases: [(&str, fn()); 1] = [(
        "a_view_with_its_own_subscription_disagrees",
        a_view_with_its_own_subscription_disagrees,
    )];
    let mut failed = 0;
    for (name, case) in cases {
        match std::panic::catch_unwind(case) {
            Ok(()) => println!("test {name} ... ok"),
            Err(_) => {
                println!("test {name} ... FAILED");
                failed += 1;
            }
        }
    }
    println!(
        "test result: {}. {} passed; {failed} failed",
        if failed == 0 { "ok" } else { "FAILED" },
        cases.len() - failed
    );
    std::process::exit(i32::from(failed > 0));
}
