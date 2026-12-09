use serde_json::Value;

use deep_canvas_motion::program::Program;

use crate::scene::world_at;

pub(crate) fn unaimed(doc: &Value, id: &str, item: &Value) -> Vec<deep_canvas::registry::Raised> {
    let casts = item.pointer("/params/shadow") == Some(&Value::Bool(true));
    let Some(map) = doc.as_object().filter(|_| casts) else {
        return Vec::new();
    };
    let Ok(program) = Program::compile(map) else {
        return Vec::new();
    };
    let mut times: Vec<i64> = (program.motion.channels.iter())
        .flat_map(|c| c.curve.keys.iter().map(|k| k.t))
        .chain([0])
        .collect();
    times.sort_unstable();
    times.dedup();
    let Some(t) = times.into_iter().find(|&t| {
        let m = world_at(map, &program, id, t);
        [m[0][2], m[1][2], m[2][2]] == [0.0; 3]
    }) else {
        return Vec::new();
    };
    let seconds = t as f64 / deep_canvas::camera::FLICKS_PER_SECOND as f64;
    vec![deep_canvas::registry::Raised {
        actual: None,
        code: "out_of_range",
        severity: "error",
        path: format!("items/{id}/at"),
        what: format!("{id} casts a shadow, but its direction has zero length at {seconds}s"),
        fix_ops: None,
    }]
}
