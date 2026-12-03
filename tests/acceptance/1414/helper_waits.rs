mod helper_scripts;

use std::time::Duration;

use deep_codecs::{Caps, Helper, DECODE_WORKER, HELPER_LIMIT};
use serde_json::json;

use helper_scripts::{returned_within, Folder};

const ID: &str = "#1414.969edcaa";
const MARGIN: Duration = Duration::from_secs(30);
const OP: &str = "probe";

fn outlives_the_test() -> u64 {
    (HELPER_LIMIT + MARGIN).as_secs() * 2 + 60
}

#[test]
fn ac11_a_helper_planted_to_never_reply_makes_ask_return_an_error_within_its_limit() {
    let folder = Folder::new("never-replies");
    let exe = folder.helper(
        "never-replies",
        &format!("read -r line\nexec sleep {}", outlives_the_test()),
    );
    let mut helper =
        Helper::start(&exe, DECODE_WORKER, &Caps::default(), None).expect("the planted helper starts");
    let request = json!({"op": OP, "path": "clip-1414.mov"});
    let (asked, helper) = returned_within(
        ID,
        HELPER_LIMIT + MARGIN,
        &format!("ask of the request {OP} to a helper that never replies"),
        move || (helper.ask(&request).map_err(|e| e.to_string()), helper),
    );
    returned_within(
        ID,
        HELPER_LIMIT + MARGIN,
        "dropping the helper that never replied",
        move || drop(helper),
    );
    match asked {
        Ok(reply) => panic!(
            "{ID}: ask of the request {OP} to a helper that never replied answered {reply} instead of an error"
        ),
        Err(why) => assert!(
            why.contains(OP),
            "{ID}: the expired ask's error names the request ({OP}); it says {why:?}"
        ),
    }
}

#[test]
fn ac11_dropping_a_helper_planted_to_ignore_its_closed_input_returns_within_its_limit() {
    let folder = Folder::new("ignores-closed-input");
    let exe = folder.helper(
        "ignores-closed-input",
        &format!("exec sleep {}", outlives_the_test()),
    );
    let helper =
        Helper::start(&exe, DECODE_WORKER, &Caps::default(), None).expect("the planted helper starts");
    returned_within(
        ID,
        HELPER_LIMIT + MARGIN,
        "dropping a helper that ignores its closed input",
        move || drop(helper),
    );
}
