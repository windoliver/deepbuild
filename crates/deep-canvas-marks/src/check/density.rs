use deep_canvas::document::Issue;
use deep_canvas::registry::{Raised, Registrar};
use serde_json::{json, Map, Value};

use crate::data::grouped::{self, counts, Broken, Wrong, LOST};
use crate::scene::{object_or_empty, Marks};

const FIX: &str = "Every row inside the view's filter is drawn once: in one cluster or cell, or on its own. Give the set the rows it drew twice or left out under their own keys, then check again.";

fn what(broken: &Broken) -> String {
    let actual = &broken.actual;
    let set = actual["set"].as_str().unwrap_or_default();
    if broken.code == LOST {
        return format!(
            "{set} was given {} at bucket {} and draws {}",
            actual["expected"], actual["bucket"], actual["drawn"]
        );
    }
    format!("{set} draws row {} twice", actual["row"])
}

fn broken(
    (id, item, items): (&str, &Value, &Map<String, Value>),
    zoom: f64,
    wrong: Option<Wrong>,
) -> Vec<Broken> {
    let held = grouped::told((id, item, items), wrong);
    let bucket = deep_canvas_geo::bucket(zoom);
    held.ok()
        .flatten()
        .map_or(Vec::new(), |h| h.conserved(bucket))
}

pub fn conserved(items: &Map<String, Value>, zoom: f64, wrong: Option<Wrong>) -> Vec<Issue> {
    let sets = items.iter().filter(|(_, item)| grouped::is_grouped(item));
    sets.flat_map(|(id, item)| {
        broken((id, item, items), zoom, wrong)
            .into_iter()
            .map(|b| Issue {
                fix: FIX.into(),
                ..Issue::error(
                    b.code,
                    id,
                    format!("items/{id}/params/transforms"),
                    b.actual.clone(),
                    &what(&b),
                )
            })
    })
    .collect()
}

pub(crate) fn register(r: &mut Registrar) {
    r.rule("marks", rule);
    r.code(
        LOST,
        "A set of clusters, cells or heat draws fewer rows than its view's filter holds at a bucket.",
        "Draw every row the set was given: look for a row left out by its key or its place at the bucket the issue names.",
        false,
    );
    r.code(
        grouped::TWICE,
        "A set of clusters or cells draws one row twice.",
        "Draw each row in one cluster or cell, or on its own, and never both.",
        false,
    );
}

fn rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    if !grouped::is_grouped(item) {
        return Vec::new();
    }
    let items = object_or_empty(doc.get("items"));
    broken((id, item, items), 1.0, None)
        .into_iter()
        .map(|b| Raised {
            code: b.code,
            severity: "error",
            path: format!("items/{id}/params/transforms"),
            what: what(&b),
            fix_ops: None,
            actual: Some(b.actual),
        })
        .collect()
}

pub fn target(item: &Value) -> Option<&str> {
    let label = item.get("kind").and_then(Value::as_str) == Some("label@1");
    let target = item.pointer("/params/target").and_then(Value::as_str);
    target.filter(|_| label)?.strip_suffix("#*")
}

pub fn marks_of(doc: &Map<String, Value>) -> Marks {
    Marks::of(doc.get("locale").and_then(Value::as_str).unwrap_or("en"))
}

pub fn numbers(
    doc: &Map<String, Value>,
    zoom: f64,
    wrong: Option<Wrong>,
) -> (Vec<Value>, Vec<Issue>) {
    let items = object_or_empty(doc.get("items"));
    let marks = marks_of(doc);
    let (mut listed, mut issues) = (Vec::new(), Vec::new());
    for (id, item) in items {
        let Some(set) = target(item) else { continue };
        let template = item.pointer("/params/text").and_then(Value::as_str);
        let template = template.unwrap_or_default();
        let held = items.get(set).filter(|s| grouped::is_grouped(s));
        let held = held.and_then(|s| grouped::told((set, s, items), wrong).ok().flatten());
        let said = held.as_ref().and_then(|h| {
            let view = crate::places::View::from(zoom);
            h.said(template, h.bucket(&view), marks)
        });
        let Some(said) = said else {
            issues.push(Issue {
                fix: "Point the label at a set of clusters or cells, and name `{count}`, `{sum}` or `{value}` in its text.".into(),
                ..Issue::error(
                    "ref_unresolved",
                    id,
                    format!("items/{id}/params"),
                    json!({"target": format!("{set}#*"), "text": template}),
                    "a label over every cluster or cell names a set that has none, or a column it doesn't derive",
                )
            });
            continue;
        };
        if counts::types_a_number(template) {
            issues.push(unsourced(
                id,
                id,
                json!(template),
                "types a number beside a count",
            ));
        }
        for group in said {
            let name = format!("{id}#{}", group.key);
            for shown in &group.shown {
                if shown.text != counts::whole(shown.value, marks) {
                    let told = json!({"text": group.text, "count": shown.value});
                    issues.push(unsourced(
                        id,
                        &name,
                        told,
                        "shows a count its rows don't have",
                    ));
                }
                listed.push(json!({
                    "item": id, "row": group.key, "text": shown.text,
                    "source": {"set": set, "column": shown.column, "rows": group.members},
                }));
            }
        }
    }
    (listed, issues)
}

fn unsourced(id: &str, name: &str, actual: Value, what: &str) -> Issue {
    Issue {
        fix: "Write the label's text from the set's derived columns alone, as `{count} fires`."
            .into(),
        ..Issue::error(
            "number_unsourced",
            name,
            format!("items/{id}/params/text"),
            actual,
            what,
        )
    }
}
