mod helper_scripts;

use std::fmt::Display;
use std::time::Duration;

use deep_codecs::{Caps, Helper, DECODE_WORKER};
use serde_json::{json, Value};

use helper_scripts::{returned_within, Folder};

const ID: &str = "#1414.db5ebbac";
const BOUND: Duration = Duration::from_secs(120);
const OP: &str = "probe";

trait Answer {
    fn answer(self) -> Result<Value, String>;
}

impl Answer for Value {
    fn answer(self) -> Result<Value, String> {
        Ok(self)
    }
}

impl<E: Display> Answer for Result<Value, E> {
    fn answer(self) -> Result<Value, String> {
        self.map_err(|e| e.to_string())
    }
}

fn asked(folder: &Folder, name: &str, body: &str) -> Result<Value, String> {
    let exe = folder.helper(name, body);
    let request = json!({"op": OP, "path": "clip-1414.mov"});
    returned_within(ID, BOUND, &format!("ask of a helper that {name}"), move || {
        let mut helper =
            Helper::start(&exe, DECODE_WORKER, &Caps::default(), None).expect("the planted helper starts");
        helper.ask(&request).answer()
    })
}

#[test]
fn ac10_a_helper_that_exits_after_half_a_reply_line_makes_ask_return_an_error_naming_the_request() {
    let folder = Folder::new("half-reply");
    let half = "read -r line\nprintf '{\"reply\":{\"frame\":0,\"fi'\nexit 0";
    match asked(&folder, "writes half a reply line and exits", half) {
        Ok(reply) => panic!(
            "{ID}: ask of the request {OP} to a helper that exited after half a reply line answered {reply} instead of an error naming the request"
        ),
        Err(why) => assert!(
            why.contains(OP),
            "{ID}: the cut reply's error names the request ({OP}); it says {why:?}"
        ),
    }
}

#[test]
fn ac10_an_empty_or_non_json_reply_makes_ask_return_an_error_naming_the_request() {
    let folder = Folder::new("unreadable-reply");
    let mut wrong = Vec::new();
    for (name, body) in [
        ("answers an empty line", "read -r line\necho\nexit 0"),
        ("answers a line that isn't JSON", "read -r line\necho 'no reply here'\nexit 0"),
    ] {
        match asked(&folder, name, body) {
            Ok(reply) => wrong.push(format!(
                "a helper that {name}: ask of the request {OP} answered {reply}"
            )),
            Err(why) if !why.contains(OP) => wrong.push(format!(
                "a helper that {name}: the error doesn't name the request {OP}: {why:?}"
            )),
            Err(_) => {}
        }
    }
    assert!(
        wrong.is_empty(),
        "{ID}: a reply that is empty or not JSON is an error naming the request: {}",
        wrong.join("; ")
    );
}
