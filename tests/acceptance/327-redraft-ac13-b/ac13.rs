#[path = "../327/common.rs"]
mod common;

fn main() {
    #[cfg(target_os = "macos")]
    std::process::exit(suite::run());
    #[cfg(not(target_os = "macos"))]
    {
        println!("acceptance_327_redraft_ac13_b: INCONCLUSIVE; the replica runs on macOS only, so #327.fd4714c7 was not checked");
        std::process::exit(1);
    }
}

#[cfg(target_os = "macos")]
mod suite {
    use deep_replica::{Input, On, Phase, Planted, Replica, Source};
    use serde_json::{json, Value};

    use super::common::*;

    const STAMPED_BEFORE_DELIVERY: u64 = 100;
    const INTO_THE_HOLD: u64 = 4_000;

    struct Wanted {
        row: &'static str,
        ask: String,
        seq: u64,
        kind: &'static str,
        from: u64,
        to: u64,
    }

    fn raise_push_whose_step_cannot_be_undone(replica: &mut Replica) -> String {
        let mut push = stamped(live("push"), replica);
        push["data"]["deadline"] = json!(replica.now() + DAY);
        let handle = format!("ask:{}", push["id"].as_str().unwrap());
        replica.append(S2, push);
        let mut plan = stamped(live("plan.proposed"), replica);
        plan["data"]["ask"] = json!(handle);
        plan["data"]["steps"][0]["undo"] = json!("can't undo");
        replica.append(S2, plan);
        handle
    }

    fn hardware_click_stamped_before_its_delivery(replica: &mut Replica, on: On) -> (u64, u64) {
        let down = replica.now();
        replica.press(0, Input { at: down - STAMPED_BEFORE_DELIVERY, source: Source::Hid, on: on.clone(), phase: Phase::Down });
        replica.advance(ms(30));
        let up = replica.now();
        replica.press(0, Input { at: up - STAMPED_BEFORE_DELIVERY, source: Source::Hid, on, phase: Phase::Up });
        (down, up)
    }

    fn presented_now(replica: &Replica, ask: &str, seq: u64, kind: &'static str) -> Wanted {
        let now = replica.now();
        Wanted { row: "presented", ask: ask.to_owned(), seq, kind, from: now, to: now }
    }

    fn is_the_wanted_row(row: &Value, wanted: &Wanted) -> bool {
        row["row"] == wanted.row
            && row["ask"] == wanted.ask.as_str()
            && row["seq"] == wanted.seq
            && row["kind"] == wanted.kind
            && row["at"].as_u64().is_some_and(|at| (wanted.from..=wanted.to).contains(&at))
    }

    fn assert_exactly_these_usage_rows(rows: &[Value], wanted: &[Wanted]) {
        let mut unclaimed: Vec<&Value> = rows.iter().collect();
        let mut missing = Vec::new();
        for want in wanted {
            match unclaimed.iter().position(|row| is_the_wanted_row(row, want)) {
                Some(index) => {
                    unclaimed.remove(index);
                }
                None => missing.push(format!(
                    "usage row {:?} is missing: {} seq {} kind {} at host time {}..={}",
                    want.row, want.ask, want.seq, want.kind, want.from, want.to
                )),
            }
        }
        assert!(
            missing.is_empty() && unclaimed.is_empty(),
            "{}; rows no press or presentation made: {unclaimed:?}; every row: {rows:?}",
            missing.join("; ")
        );
    }

    fn three_cards_one_refused_click_one_answer_and_one_undo(mut replica: Replica) {
        let taste = raise_taste(&mut replica, S1, "Which header colour?");
        let push = raise_push_whose_step_cannot_be_undone(&mut replica);
        let badge = raise_taste(&mut replica, S3, "Which badge?");
        let mut wanted = Vec::new();

        let first = replica.present(0, &taste);
        wanted.push(presented_now(&replica, &taste, first.seq, "taste"));
        replica.advance(ms(200));
        let (from, to) = hardware_click_stamped_before_its_delivery(&mut replica, On::Option(option_index(&first, "Green header")));
        wanted.push(Wanted { row: "refused", ask: taste.clone(), seq: first.seq, kind: "taste", from, to });

        let second = replica.present(0, &push);
        wanted.push(presented_now(&replica, &push, second.seq, "authority"));
        replica.advance(ms(ARM_AFTER + 2 * STAMPED_BEFORE_DELIVERY));
        let (from, to) = hardware_click_stamped_before_its_delivery(&mut replica, On::Option(option_index(&second, "Allow")));
        wanted.push(Wanted { row: "answered", ask: push.clone(), seq: second.seq, kind: "authority", from, to });
        replica.advance(ms(INTO_THE_HOLD));
        let receipt = replica.card_seen(0).map(|card| card.text).unwrap_or_default();
        assert!(
            receipt.contains("Starts in") && receipt.contains("Undo"),
            "{push}: the yes to a push that can't be undone is held with Undo on its receipt, the undo the hub offers; the card reads {receipt:?}"
        );
        let (from, to) = hardware_click_stamped_before_its_delivery(&mut replica, On::Undo);
        wanted.push(Wanted { row: "undone", ask: push.clone(), seq: second.seq, kind: "authority", from, to });

        let third = replica.present(0, &badge);
        wanted.push(presented_now(&replica, &badge, third.seq, "taste"));

        assert_exactly_these_usage_rows(&replica.usage(), &wanted);
    }

    fn three_cards_presented_one_click_refused_before_arming_one_answer_and_one_undo_write_exactly_those_usage_rows_with_seq_kind_and_host_time() {
        three_cards_one_refused_click_one_answer_and_one_undo(Replica::open(&fixture("base.events.jsonl")));
    }

    fn planted_twin_an_app_that_records_only_answers_fails_naming_each_missing_row() {
        let failure = std::panic::catch_unwind(|| {
            three_cards_one_refused_click_one_answer_and_one_undo(Replica::planted(&fixture("base.events.jsonl"), Planted::RecordsOnlyAnswers))
        })
        .expect_err("the judge passed an app that records only answers");
        let message = failure
            .downcast_ref::<String>()
            .cloned()
            .or_else(|| failure.downcast_ref::<&str>().map(|s| s.to_string()))
            .unwrap_or_default();
        for row in ["presented", "refused", "undone"] {
            assert!(message.contains(&format!("usage row {row:?} is missing")), "the failure names the missing {row:?} row: {message}");
        }
        assert!(!message.contains("usage row \"answered\" is missing"), "the failure names only the rows the app left out: {message}");
    }

    pub fn run() -> i32 {
        super::common::run(&[
            (
                "three_cards_presented_one_click_refused_before_arming_one_answer_and_one_undo_write_exactly_those_usage_rows_with_seq_kind_and_host_time",
                three_cards_presented_one_click_refused_before_arming_one_answer_and_one_undo_write_exactly_those_usage_rows_with_seq_kind_and_host_time,
            ),
            (
                "planted_twin_an_app_that_records_only_answers_fails_naming_each_missing_row",
                planted_twin_an_app_that_records_only_answers_fails_naming_each_missing_row,
            ),
        ])
    }
}
