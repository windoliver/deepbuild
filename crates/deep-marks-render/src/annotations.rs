use std::cell::RefCell;
use std::collections::BTreeMap;

use deep_canvas::document::Issue;
use deep_canvas_marks::annotate::{self, Kept};
use serde_json::{json, Map, Value};

thread_local! {
    // cache: entries one per annotation of the document lowered last, bytes their drawn marks
    static KEPT: RefCell<Kept> = RefCell::default();
    // cache: entries 1, bytes one lowering of rebuilt ids
    static LAST: RefCell<(Vec<String>, f64)> = RefCell::default();
}

pub(crate) fn rebuilt_ms(item: &str) -> Option<f64> {
    LAST.with_borrow(|(ids, ms)| ids.iter().any(|id| id == item).then_some(*ms))
}

pub(crate) fn holds(doc: &Map<String, Value>) -> bool {
    doc.get("items")
        .and_then(Value::as_object)
        .is_some_and(annotate::any)
}

pub(crate) fn lower(
    doc: &Map<String, Value>,
    items: &mut Map<String, Value>,
    vectors: &crate::Vectors,
) -> Result<(), Value> {
    LAST.take();
    if !annotate::any(items) {
        return Ok(());
    }
    let started = std::time::Instant::now();
    let mut measured = crate::place::measured(doc, items, vectors);
    let out = KEPT.with_borrow_mut(|kept| annotate::lower(items, &mut measured, kept));
    let ms = started.elapsed().as_secs_f64() * 1000.0;
    match out.issues.first() {
        Some(i) => {
            Err(json!({"ok": false, "code": i.code, "path": i.path, "ids": i.ids, "what": i.what}))
        }
        None => {
            LAST.set((out.rebuilt, ms));
            Ok(())
        }
    }
}

pub(crate) fn check(
    doc: &Map<String, Value>,
    vectors: &crate::Vectors,
    ctx: &crate::formulas::Ctx,
    issues: &mut Vec<Issue>,
    lowered: &mut Option<Map<String, Value>>,
) {
    if !holds(doc) || issues.iter().any(|i| i.severity == "error") {
        return;
    }
    let (marks, found) = checked(doc, vectors, ctx);
    issues.extend(found);
    let written = || doc.get("items").and_then(Value::as_object).cloned();
    let items = lowered.get_or_insert_with(|| written().unwrap_or_default());
    for (id, d) in marks {
        if let Some(Value::Object(params)) = items.get_mut(&id).and_then(|i| i.get_mut("params")) {
            params.remove("around");
            params.remove("angle");
            params.insert("d".into(), d);
        }
    }
}

fn checked(
    doc: &Map<String, Value>,
    vectors: &crate::Vectors,
    ctx: &crate::formulas::Ctx,
) -> (BTreeMap<String, Value>, Vec<Issue>) {
    let Ok((mut items, ..)) = crate::formulas::formulas_at(doc, 0, vectors, ctx) else {
        return Default::default();
    };
    let marks: Vec<String> = items
        .iter()
        .filter(|(_, i)| annotate::annotates(i))
        .map(|(id, _)| id.clone())
        .collect();
    let mut measured = crate::place::measured(doc, &items, vectors);
    let out = annotate::lower(&mut items, &mut measured, &mut Kept::default());
    let drawn = marks
        .into_iter()
        .map(|id| {
            let d = items[&id]["params"]["d"].clone();
            (id, d)
        })
        .collect();
    (drawn, out.issues)
}
