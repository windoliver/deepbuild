use deep_canvas_physics::backend::Query;
use deep_canvas_physics::doc::Refusal;
use deep_canvas_physics::query::{self, Reading};
use serde_json::{json, Value};

pub(super) enum Miss {
    Never(String),
    Refused(Value),
}

pub(super) fn refused(path: &str, what: String) -> Value {
    json!({"ok": false, "code": "bad_probe", "path": path, "what": what})
}

pub(super) struct Columns<'a> {
    positions: &'a Value,
    rows: &'a [Value],
    h: i64,
    steps: u64,
}

impl<'a> Columns<'a> {
    pub(super) fn of(bake: &'a Value, h: i64, steps: u64) -> Self {
        let rows = bake["occurrences"].as_array();
        Self {
            positions: &bake["positions"],
            rows: rows.map_or(&[][..], Vec::as_slice),
            h,
            steps,
        }
    }

    pub(super) fn anchor(&self, a: &Value) -> Result<u64, String> {
        let kept = query::kept(self.rows, &a["filter"]);
        let row = query::nth(&kept, a.get("nth"));
        row.and_then(|r| r["step"].as_u64()).ok_or_else(|| {
            format!(
                "no occurrence of {} matching {} ({}) comes within the bake's {} steps",
                a["list"],
                a["filter"],
                a.get("nth").unwrap_or(&json!("first")),
                self.steps
            )
        })
    }

    pub(super) fn read(&self, kind: &str, p: &Value) -> Option<Result<Reading, Miss>> {
        if kind == "occurrences" {
            let kept = query::kept(self.rows, &p["filter"]);
            return query::measure(&kept, p.get("measure"), self.h).map(Ok);
        }
        let path = p["path"].as_str()?;
        let (id, i) = path.strip_prefix("outputs/")?.split_once('/')?;
        let i = i.parse::<usize>().ok().filter(|i| *i < 3)?;
        let series = &self.positions[id];
        if !series.is_array() {
            let what = format!("{path} reads no position output of this world");
            return Some(Err(Miss::Refused(refused("probe/output/path", what))));
        }
        let x = |k: u64| series[k as usize][i].as_f64().map(|v| f64::from(v as f32));
        let (step, value) = match &p["at"] {
            a if a.is_object() => match self.anchor(a) {
                Ok(k) => (k, x(k)),
                Err(what) => return Some(Err(Miss::Never(what))),
            },
            t => {
                let (t, h) = (t.as_u64()?, self.h as u64);
                let k = t / h;
                let alpha = (t % h) as f32 / self.h as f32;
                let next = x(k + 1).filter(|_| k < self.steps);
                let mix = |a: f64, b: f64| f64::from(a as f32 + alpha * (b as f32 - a as f32));
                (k, x(k).map(|a| next.map_or(a, |b| mix(a, b))))
            }
        };
        Some(Ok(Reading {
            value,
            step,
            ..Reading::default()
        }))
    }
}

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
