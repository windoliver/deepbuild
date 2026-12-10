use deep_canvas_physics::backend::Query;
use deep_canvas_physics::doc::Refusal;
use serde_json::Value;

pub(super) fn spatial(kind: &str, p: &Value) -> Result<Query, Vec<Refusal>> {
    use deep_canvas_physics::doc::{probe_pose, probe_shape};
    let path = format!("probe/{kind}");
    let pose = |k: &str| probe_pose(&p[k], &format!("{path}/{k}"));
    let v3 = |k: &str| -> Option<[f64; 3]> {
        let a: Vec<f64> = p
            .get(k)?
            .as_array()?
            .iter()
            .map(Value::as_f64)
            .collect::<Option<_>>()?;
        <[f64; 3]>::try_from(a).ok()
    };
    let bad = |what: &str| {
        vec![Refusal {
            code: "out_of_range",
            path: path.clone(),
            actual: p.clone(),
            what: what.into(),
        }]
    };
    Ok(match kind {
        "ray" => Query::Ray {
            from: v3("from").ok_or_else(|| bad("a ray needs from: vec3"))?,
            dir: v3("dir")
                .filter(|d| d.iter().any(|x| *x != 0.0))
                .ok_or_else(|| bad("a ray needs a dir: vec3 other than 0"))?,
            max: p
                .get("max")
                .map_or(Some(100.0), Value::as_f64)
                .ok_or_else(|| bad("max is m"))?,
        },
        "sweep" => Query::Sweep {
            shape: probe_shape(&p["shape"], &format!("{path}/shape"))?,
            from: pose("from")?,
            to: pose("to")?,
        },
        "overlap" => Query::Overlap {
            shape: probe_shape(&p["shape"], &format!("{path}/shape"))?,
            at: pose("at")?,
        },
        _ => return Err(bad("a probe is output, occurrences, ray, sweep or overlap")),
    })
}
