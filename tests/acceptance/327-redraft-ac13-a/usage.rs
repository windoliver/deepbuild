#[path = "../327/common.rs"]
mod common;

fn main() {
    #[cfg(target_os = "macos")]
    std::process::exit(common::run(&[
        (
            "three_cards_presented_a_click_refused_before_arming_a_held_yes_and_its_undo_write_exactly_those_usage_rows",
            suite::three_cards_presented_a_click_refused_before_arming_a_held_yes_and_its_undo_write_exactly_those_usage_rows,
        ),
        (
            "an_app_that_records_only_answers_fails_naming_each_missing_row",
            suite::an_app_that_records_only_answers_fails_naming_each_missing_row,
        ),
    ]));
    #[cfg(not(target_os = "macos"))]
    {
        println!("acceptance_327_redraft_ac13_a: INCONCLUSIVE; the replica runs on macOS only, so nothing ran");
        std::process::exit(1);
    }
}

#[cfg(target_os = "macos")]
mod suite {
    use deep_replica::{On, Phase, Planted, Replica};
    use serde_json::{json, Value};

    use super::common::*;

    const HOLD: u64 = 10_000;

    fn raise_push_that_cant_be_undone(replica: &mut Replica, session: &str) -> (String, Value) {
        let mut ask = stamped(live("push"), replica);
        ask["data"]["deadline"] = json!(replica.now() + DAY);
        let handle = format!("ask:{}", ask["id"].as_str().unwrap());
        let pinned = ask["data"]["pinned_to"].clone();
        replica.append(session, ask);
        let mut plan = stamped(live("plan.proposed"), replica);
        plan["data"]["ask"] = json!(handle);
        plan["data"]["steps"][0]["undo"] = json!("can't be undone");
        let data = plan["data"].clone();
        replica.append(session, plan);
        (handle, json!({ "plan": data, "pinned_to": pinned }))
    }

    fn core_writes(replica: &mut Replica, session: &str, kind: &str, v: u64, ask: &str, data: Value) {
        let event = json!({
            "v": v, "id": next_id(), "kind": kind, "writer": "core", "actor": "you", "scope": "you",
            "ts": replica.now(), "subject": ask, "data": data,
        });
        replica.append(session, event);
    }

    fn steps_of(push: &Value) -> Value {
        Value::Array(push["plan"]["steps"].as_array().unwrap().iter().map(|step| step["does"].clone()).collect())
    }

    fn hub_takes_the_yes_and_holds_its_step(replica: &mut Replica, session: &str, ask: &str, push: &Value) {
        let token = answers_for(replica, ask).last().map_or(Value::Null, |sent| sent["token"].clone());
        core_writes(replica, session, "ask.answered", 6, ask, json!({
            "answer": "approve", "option": "approve", "plan_hash": push["plan"]["hash"], "decision": "allow", "via": "card",
            "verified": true, "on": push["pinned_to"], "token": token, "words": null, "image": null,
        }));
        let until = replica.now() + HOLD;
        core_writes(replica, session, "approval.held", 1, ask, json!({ "until": until, "steps": steps_of(push) }));
    }

    fn hub_withdraws_the_yes(replica: &mut Replica, session: &str, ask: &str, push: &Value) {
        core_writes(replica, session, "approval.withdrawn", 1, ask, json!({ "steps": steps_of(push), "restarted": false }));
    }

    fn click_now(replica: &mut Replica, on: On) {
        let at = replica.now();
        replica.press(0, hid(at, on.clone(), Phase::Down));
        replica.press(0, hid(at, on, Phase::Up));
    }

    fn usage_row(row: &str, ask: &str, kind: &str, seq: u64, at: u64) -> Value {
        json!({ "row": row, "ask": ask, "kind": kind, "seq": seq, "at": at })
    }

    fn fields(row: &Value) -> [Value; 5] {
        ["row", "ask", "kind", "seq", "at"].map(|field| row[field].clone())
    }

    fn described(row: &Value) -> String {
        let text = |field: &str| row[field].as_str().map_or_else(|| row[field].to_string(), str::to_owned);
        format!("{} of {} ({}, seq {}, at {})", text("row"), text("ask"), text("kind"), row["seq"], row["at"])
    }

    fn the_session(replica: &mut Replica) -> Vec<Value> {
        let header = raise_taste(replica, S2, "Which header colour?");
        let (push_ask, push) = raise_push_that_cant_be_undone(replica, S1);
        let footer = raise_taste(replica, S3, "Which footer colour?");
        let mut want = Vec::new();

        let first = replica.present(0, &header);
        want.push(usage_row("presented", &header, "taste", first.seq, replica.now()));
        replica.advance(ms(100));

        let card = replica.present(0, &push_ask);
        want.push(usage_row("presented", &push_ask, "authority", card.seq, replica.now()));
        let allow = On::Option(option_index(&card, "Allow"));
        replica.advance(ms(100));
        click_now(replica, allow.clone());
        want.push(usage_row("refused", &push_ask, "authority", card.seq, replica.now()));
        replica.advance(ms(ARM_AFTER));
        click_now(replica, allow);
        want.push(usage_row("answered", &push_ask, "authority", card.seq, replica.now()));
        hub_takes_the_yes_and_holds_its_step(replica, S1, &push_ask, &push);
        replica.advance(ms(6_000));
        click_now(replica, On::Undo);
        want.push(usage_row("undone", &push_ask, "authority", card.seq, replica.now()));
        hub_withdraws_the_yes(replica, S1, &push_ask, &push);
        replica.advance(ms(100));

        let last = replica.present(0, &footer);
        want.push(usage_row("presented", &footer, "taste", last.seq, replica.now()));

        let seqs = [first.seq, card.seq, last.seq];
        assert!(seqs[0] != seqs[1] && seqs[1] != seqs[2] && seqs[0] != seqs[2], "each card presented has its own seq: {seqs:?}");
        want
    }

    fn judge(got: &[Value], want: &[Value]) {
        let got: Vec<&Value> = got.iter().filter(|row| row["row"] != "armed").collect();
        let mut failures = Vec::new();
        for row in want {
            match got.iter().filter(|written| fields(written) == fields(row)).count() {
                0 => failures.push(format!("missing usage row: {}", described(row))),
                1 => {}
                n => failures.push(format!("usage row written {n} times: {}", described(row))),
            }
        }
        for written in &got {
            if !want.iter().any(|row| fields(row) == fields(written)) {
                failures.push(format!("unexpected usage row: {}", described(written)));
            }
        }
        assert!(failures.is_empty(), "{}\nwanted: {want:?}\nwritten: {got:?}", failures.join("\n"));
    }

    pub fn three_cards_presented_a_click_refused_before_arming_a_held_yes_and_its_undo_write_exactly_those_usage_rows() {
        let mut replica = Replica::open(&fixture("base.events.jsonl"));
        let want = the_session(&mut replica);
        judge(&replica.usage(), &want);
    }

    pub fn an_app_that_records_only_answers_fails_naming_each_missing_row() {
        let failed = std::panic::catch_unwind(|| {
            let mut replica = Replica::planted(&fixture("base.events.jsonl"), Planted::RecordsOnlyAnswers);
            let want = the_session(&mut replica);
            judge(&replica.usage(), &want);
        });
        let payload = failed.expect_err("the judge passed an app that records only answers");
        let message = payload
            .downcast_ref::<String>()
            .cloned()
            .or_else(|| payload.downcast_ref::<&str>().map(|text| text.to_string()))
            .unwrap_or_default();
        for row in ["presented", "refused", "undone"] {
            assert!(message.contains(&format!("missing usage row: {row} of ")), "the failure names the missing {row} row: {message}");
        }
    }
}
