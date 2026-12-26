use deep_canvas::document::Issue;
use deep_canvas_geo::{furniture, Atlas};
use deep_canvas_marks::check::density;
use deep_canvas_marks::data::geo::furniture as placed;
use deep_canvas_marks::data::geo::Wrong;
use deep_canvas_marks::places::View;
use deep_canvas_marks::scene::{self, Frame, Palette, Planted, Record, Refused, Type};
use serde_json::{json, Map, Value};

use crate::formulas;

pub fn wrong(input: &Map<String, Value>) -> Option<Planted> {
    Wrong::named(input.get("planted")?.as_str()?).map(Planted::Geo)
}

pub fn miscounts(planted: Option<Planted>) -> bool {
    matches!(planted, Some(Planted::Geo(Wrong::Grouped(_))))
}

pub fn counted(checked: &mut Value, doc: &Map<String, Value>, zoom: f64, planted: Option<Planted>) {
    let wrong = match planted {
        Some(Planted::Geo(Wrong::Grouped(wrong))) => Some(wrong),
        _ => None,
    };
    let items = scene::object_or_empty(doc.get("items"));
    let (counts, mut issues) = density::numbers(doc, zoom, wrong);
    issues.extend(density::conserved(items, zoom, wrong));
    if let Some(numbers) = checked["numbers"].as_array_mut() {
        numbers.extend(counts);
    }
    if let (false, Some(list)) = (issues.is_empty(), checked["issues"].as_array_mut()) {
        list.extend(issues.iter().map(Issue::to_json));
        checked["ok"] = json!(false);
    }
}

pub fn frame(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    palette: &Palette,
    view: View,
    planted: Planted,
) -> Result<Frame, Refused> {
    let look = (palette, &Type::default());
    scene::frame_planted(doc, items, look, &Record::default(), view, planted)
}

pub fn carried(
    mut answer: Value,
    (doc, item, t): (&Map<String, Value>, &str, i64),
    (vectors, ctx): (&crate::Vectors, &formulas::Ctx),
    input: &Map<String, Value>,
) -> Value {
    let points = |name: &str| input.get(name).and_then(Value::as_array);
    let (forward, inverse) = (points("forward"), points("inverse"));
    let furnished = doc
        .get("items")
        .and_then(|items| items.get(item))
        .is_some_and(furniture::is_furniture);
    if answer["ok"] != true || (forward.is_none() && inverse.is_none() && !furnished) {
        return answer;
    }
    let Ok((items, _, _)) = formulas::evaluated(doc, t, vectors, ctx) else {
        return answer;
    };
    if furnished {
        return furnished_answer(answer, (doc, &items, item), input);
    }
    let Some(map) = Atlas::find(&items, item) else {
        return answer;
    };
    let through = |list: &Vec<Value>, f: &dyn Fn([f64; 2]) -> Option<[f64; 2]>| -> Value {
        let pair = |v: &Value| Some([v.get(0)?.as_f64()?, v.get(1)?.as_f64()?]);
        list.iter().map(|v| json!(pair(v).and_then(f))).collect()
    };
    if let Some(list) = forward {
        answer["forward"] = through(list, &|p| map.place(p[0], p[1]));
    }
    if let Some(list) = inverse {
        answer["inverse"] = through(list, &|p| map.back(p));
    }
    answer
}

fn furnished_answer(
    mut answer: Value,
    (doc, items, item): (&Map<String, Value>, &Map<String, Value>, &str),
    input: &Map<String, Value>,
) -> Value {
    let size = deep_canvas::document::frame_of(&Value::Object(doc.clone()))
        .map_or([0.0; 2], |(w, h)| [f64::from(w), f64::from(h)]);
    let zoom = input
        .get("view")
        .and_then(|view| view.get("zoom"))
        .and_then(Value::as_f64)
        .unwrap_or(1.0);
    let wrong = input
        .get("planted")
        .and_then(Value::as_str)
        .and_then(furniture::Wrong::named);
    let Some(own) = items.get(item) else {
        return answer;
    };
    let frame = placed::frame(own, size);
    match placed::placed(
        (item, own, items),
        frame,
        (deep_canvas_geo::bucket(zoom * frame.k), wrong),
    ) {
        Ok((_, placed)) => {
            if let (Some(out), Value::Object(fields)) =
                (answer.as_object_mut(), furniture::answer(item, &placed))
            {
                out.extend(fields);
            }
            answer
        }
        Err(r) => json!({"ok": false, "code": r.code, "path": r.path}),
    }
}
