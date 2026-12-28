#[path = "../327/common.rs"]
mod common;

fn main() {
    std::env::set_var("TZ", "UTC");
    #[cfg(target_os = "macos")]
    std::process::exit(common::run(&[(
        "each_card_kind_renders_from_its_fixture_with_question_options_default_the_moment_it_applies_and_its_scope_fields",
        suite::each_card_kind_renders_from_its_fixture_with_question_options_default_the_moment_it_applies_and_its_scope_fields,
    )]));
    #[cfg(not(target_os = "macos"))]
    {
        println!("acceptance_327_redraft_3149: INCONCLUSIVE; the replica runs on macOS only, so nothing ran");
        std::process::exit(1);
    }
}

#[cfg(target_os = "macos")]
mod suite {
    use deep_replica::{CardSeen, Replica};
    use serde_json::Value;

    use super::common::{fixture, fixture_ask, fixture_ask_data, DAY, HOUR, KINDS};

    const MINUTE: u64 = 60_000;
    const WEEKDAY_OF_EPOCH_DAY: [&str; 7] = ["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"];

    fn moment_in_utc(at: u64, now: u64) -> String {
        let clock = format!("{:02}:{:02}", at % DAY / HOUR, at % HOUR / MINUTE);
        match at / DAY - now / DAY {
            0 => clock,
            1 => format!("tomorrow {clock}"),
            _ => format!("{} {clock}", WEEKDAY_OF_EPOCH_DAY[(at / DAY % 7) as usize]),
        }
    }

    fn label_of_option(data: &Value, id: &str) -> String {
        data["options"]
            .as_array()
            .unwrap()
            .iter()
            .find(|option| option["id"] == id)
            .and_then(|option| option["label"].as_str())
            .unwrap_or_else(|| panic!("the fixture's ask has no option {id:?}"))
            .to_owned()
    }

    fn scope_fields_of(kind: &str, data: &Value) -> Vec<String> {
        match kind {
            "batched authority" => vec!["diff".into(), "public".into(), "undo".into()],
            "taste" => vec!["reference".into()],
            "unblock" => data["steps"]
                .as_array()
                .unwrap()
                .iter()
                .chain([&data["proves"]])
                .map(|field| field.as_str().unwrap().to_owned())
                .collect(),
            "stalled claim" => vec!["split".into(), "fund".into(), "accept".into(), "USD".into()],
            "choice" => Vec::new(),
            "exception" => vec!["waive".into(), "change".into()],
            "early question about done" => vec!["done".into()],
            other => panic!("{other:?} is not one of the seven card kinds"),
        }
    }

    fn what_the_text_leaves_out(kind: &str, card: &CardSeen, data: &Value, now: u64) -> Vec<String> {
        let text = &card.text;
        let mut left_out = Vec::new();
        let question = data["question"].as_str().unwrap();
        if !text.contains(question) {
            left_out.push(format!("the question {question:?}"));
        }
        for option in data["options"].as_array().unwrap() {
            let label = option["label"].as_str().unwrap();
            if !text.contains(label) {
                left_out.push(format!("the option label {label:?}"));
            }
        }
        let default = label_of_option(data, data["default"].as_str().unwrap());
        let moment = moment_in_utc(data["deadline"].as_u64().unwrap(), now);
        match text.lines().find(|line| line.to_lowercase().contains("default")) {
            None => left_out.push(format!("the default {default:?} and the moment it applies, {moment:?}: no line names a default")),
            Some(line) => {
                if !line.contains(&default) {
                    left_out.push(format!("the default {default:?} on its line {line:?}"));
                }
                if !line.contains(&moment) {
                    left_out.push(format!("the moment the default applies, its deadline {moment:?}, on its line {line:?}"));
                }
            }
        }
        let lower = text.to_lowercase();
        for field in scope_fields_of(kind, data) {
            if !lower.contains(&field.to_lowercase()) {
                left_out.push(format!("the Scope's field {field:?}"));
            }
        }
        left_out
            .into_iter()
            .map(|what| format!("{kind} card {}: its text snapshot leaves out {what}; text: {text:?}", card.ask))
            .collect()
    }

    pub fn each_card_kind_renders_from_its_fixture_with_question_options_default_the_moment_it_applies_and_its_scope_fields() {
        let mut failures = Vec::new();
        for (file, kind) in KINDS {
            let mut replica = Replica::open(&fixture(file));
            let ask = fixture_ask(file, 0);
            let card = replica.present(0, &ask);
            let data = fixture_ask_data(file, &ask);
            failures.extend(what_the_text_leaves_out(kind, &card, &data, replica.now()));
        }
        assert!(failures.is_empty(), "{}", failures.join("\n"));
    }
}
