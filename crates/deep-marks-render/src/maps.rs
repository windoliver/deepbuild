use deep_canvas_geo::Atlas;
use deep_canvas_marks::data::geo::Wrong;
use deep_canvas_marks::scene::{self, Frame, Palette, Planted, Record, Refused, Type};
use serde_json::{json, Map, Value};

use crate::formulas;

pub fn wrong(input: &Map<String, Value>) -> Option<Planted> {
    Wrong::named(input.get("planted")?.as_str()?).map(Planted::Geo)
}

pub fn frame(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    palette: &Palette,
    zoom: f64,
    planted: Planted,
) -> Result<Frame, Refused> {
    let look = (palette, &Type::default());
    scene::frame_planted(doc, items, look, &Record::default(), zoom, planted)
}

pub fn carried(
    mut answer: Value,
    (doc, item, t): (&Map<String, Value>, &str, i64),
    (vectors, ctx): (&crate::Vectors, &formulas::Ctx),
    input: &Map<String, Value>,
) -> Value {
    let points = |name: &str| input.get(name).and_then(Value::as_array);
    let (forward, inverse) = (points("forward"), points("inverse"));
    if answer["ok"] != true || (forward.is_none() && inverse.is_none()) {
        return answer;
    }
    let Ok((items, _, _)) = formulas::evaluated(doc, t, vectors, ctx) else {
        return answer;
    };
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
