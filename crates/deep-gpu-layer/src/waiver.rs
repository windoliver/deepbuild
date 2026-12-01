use deep_gpu::degradations::{self, Capture, Row};
use serde_json::{json, Value};

use crate::App;

pub fn listed(app: &mut App) -> Vec<Row> {
    let derived = app.worker.call(|state| degradations::of(&state.gpu));
    Capture::default().finish(derived).degradations
}

pub fn rows(listed: &[Row]) -> Value {
    listed.iter().map(Row::json).collect()
}

fn day(date: &Value) -> Option<&str> {
    let text = date.as_str().filter(|t| t.len() == 10)?;
    let shaped = text.bytes().enumerate().all(|(i, b)| match i {
        4 | 7 => b == b'-',
        _ => b.is_ascii_digit(),
    });
    shaped.then_some(text)
}

pub fn lasts(waiver: &Value, today: &Value) -> bool {
    matches!((day(&waiver["ends"]), day(today)), (Some(ends), Some(today)) if today <= ends)
}

pub fn refusal(listed: &[Row], waiver: &Value, today: &Value) -> Option<Value> {
    let first = listed.first().filter(|_| !lasts(waiver, today))?;
    let why = match (waiver.is_object(), day(&waiver["ends"])) {
        (false, _) => "no waiver covers it".to_string(),
        (true, None) => "its waiver has no end date".to_string(),
        (true, Some(ends)) => format!("its waiver ended {ends}"),
    };
    Some(
        json!({"outcome": "refused", "code": "fallback_unwaived", "degradations": rows(listed),
        "reason": format!("the render fell back ({} {}: {}) and {why}; a golden is blessed from an empty list, or under a waiver with an end date",
            first.kind.name(), first.name, first.consequence)}),
    )
}

pub fn ended(record: &Value, today: &Value) -> Option<Value> {
    let waiver = record.get("waiver").filter(|w| !lasts(w, today))?;
    Some(
        json!({"verdict": "FAIL", "reason": "waiver_ended", "waiver": waiver, "degradations": record["degradations"],
        "today": today}),
    )
}

#[cfg(test)]
mod tests {
    use super::{ended, lasts, refusal};
    use deep_gpu::degradations::{Kind, Row};
    use serde_json::json;

    fn pancaked() -> Vec<Row> {
        vec![Row::new(Kind::FeatureAbsent, "pancaked_near_plane", "x")]
    }

    #[test]
    fn a_waiver_lasts_through_its_end_date_and_not_the_day_after() {
        let waiver = json!({"reason": "r", "ends": "2031-06-30"});
        assert!(lasts(&waiver, &json!("2031-03-10")));
        assert!(lasts(&waiver, &json!("2031-06-30")));
        assert!(!lasts(&waiver, &json!("2031-07-01")));
        assert!(!lasts(&json!({"reason": "r"}), &json!("2031-03-10")));
        assert!(!lasts(&waiver, &json!(null)));
        assert!(!lasts(&json!({"ends": "2031-6-30"}), &json!("2031-03-10")));
    }

    #[test]
    fn a_blessing_is_refused_naming_the_row_unless_the_list_is_empty_or_waived() {
        let today = json!("2031-03-10");
        let refused = refusal(&pancaked(), &json!(null), &today).unwrap();
        assert_eq!(refused["outcome"], "refused");
        assert_eq!(refused["degradations"][0]["name"], "pancaked_near_plane");
        assert!(refused["reason"]
            .as_str()
            .unwrap()
            .contains("feature_absent pancaked_near_plane"));
        assert!(refusal(&pancaked(), &json!({"reason": "r"}), &today).is_some());
        assert!(refusal(
            &pancaked(),
            &json!({"reason": "r", "ends": "2031-01-31"}),
            &today
        )
        .is_some());
        assert!(refusal(
            &pancaked(),
            &json!({"reason": "r", "ends": "2031-06-30"}),
            &today
        )
        .is_none());
        assert!(refusal(&[], &json!(null), &today).is_none());
    }

    #[test]
    fn a_golden_blessed_under_a_waiver_fails_once_the_waiver_has_ended() {
        let record = json!({"waiver": {"reason": "r", "ends": "2031-06-30"}});
        assert!(ended(&record, &json!("2031-06-30")).is_none());
        assert_eq!(
            ended(&record, &json!("2031-07-01")).unwrap()["verdict"],
            "FAIL"
        );
        assert!(ended(&json!({"digest": "d"}), &json!("2031-07-01")).is_none());
    }
}
