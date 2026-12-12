use deep_canvas_marks::path::Verb;
use serde_json::{json, Value};

pub(super) fn subpaths_of(verbs: &[Verb], by: [f64; 2]) -> Vec<Value> {
    let m = |p: [f64; 2]| json!([p[0] + by[0], p[1] + by[1]]);
    let mut paths: Vec<(Vec<&str>, Vec<Value>, bool)> = Vec::new();
    for v in verbs {
        if let Verb::Move(_) = v {
            paths.push((Vec::new(), Vec::new(), false));
        }
        let Some((names, points, closed)) = paths.last_mut() else {
            continue;
        };
        let (name, at): (&str, &[[f64; 2]]) = match v {
            Verb::Move(p) => ("M", std::slice::from_ref(p)),
            Verb::Line(p) => ("L", std::slice::from_ref(p)),
            Verb::Quad(a, b) => ("Q", &[*a, *b]),
            Verb::Cubic(a, b, c) => ("C", &[*a, *b, *c]),
            Verb::Close => ("Z", &[]),
        };
        names.push(name);
        points.extend(at.iter().map(|p| m(*p)));
        *closed |= name == "Z";
    }
    paths
        .into_iter()
        .map(|(names, points, closed)| json!({"closed": closed, "verbs": names, "points": points}))
        .collect()
}
