use deep_canvas::document::{elements_in, entries_in};
use deep_canvas::expr::{Expr, Nothing};
use serde_json::{json, Map, Value};

use crate::doc::{Influence, Placement, Refused};
use crate::program::DRIVER_OPS;

mod weights;

use weights::Samples;

pub const RECIPE: &str = "blend2";

pub fn listed() -> [Value; 3] {
    let read = "<logic>.<name>, read at t one step late with interpolate linear";
    [
        json!({"name": "placement.phase", "reads": read, "unit": "cycles", "in_place_of": ["start", "rate"], "local_time": "fract(phase) × the clip's span"}),
        json!({"name": "placement.influence", "reads": read, "range": [0, 1]}),
        json!({"name": format!("placement.recipe.{RECIPE}"), "form": {RECIPE: {"by": ["<logic>.<x>", "<logic>.<y>"], "clips": [{"clip": "<clip ID>", "at": ["<x>", "<y>"]}]}},
               "beside": ["slots", "phase"], "expands_into": ["placements", "drivers"], "weights": "barycentric over a triangulation of the clips' points", "outside": "the point clamps to the hull"}),
    ]
}

#[derive(Clone, Debug, PartialEq)]
pub struct Driven {
    pub driver: String,
    pub expr: Expr,
    pub vars: Vec<String>,
}

fn refused(code: &'static str, path: String, why: Option<String>) -> Refused {
    Refused {
        code,
        path,
        detail: why.map(|why| Box::new(json!({ "why": why }))),
    }
}

pub fn reads_arrays(doc: &Value) -> bool {
    entries_in(doc.get("placements")).any(|(_, p)| {
        let influence = p.get("influence").and_then(Value::as_str);
        let switched = p.pointer("/switch/on").is_some();
        p.get("phase").is_some()
            || p.get("recipe").is_some()
            || switched
            || influence.is_some_and(array_path)
    })
}

pub fn array_path(s: &str) -> bool {
    !s.contains('/')
        && !s.contains('#')
        && s.contains('.')
        && deep_canvas::columns::element_path(s).is_some()
}

pub(crate) fn phase_of(p: &Map<String, Value>, path: &str) -> Result<Option<String>, Refused> {
    let Some(phase) = p.get("phase") else {
        return Ok(None);
    };
    let form = phase.as_str().filter(|s| array_path(s));
    let form = form.ok_or_else(|| refused("bad_path", format!("{path}/phase"), None))?;
    if let Some(k) = ["start", "after", "rate"]
        .iter()
        .find(|k| p.contains_key(**k))
    {
        let why = format!("a placement that takes `phase` takes no `{k}`: the phase is its time");
        return Err(refused("bad_doc", format!("{path}/{k}"), Some(why)));
    }
    Ok(Some(form.to_string()))
}

pub fn read(arrays: &Map<String, Value>, path: &str, t: i64) -> f64 {
    let read = || {
        let (form, index) = deep_canvas::columns::element_path(path)?;
        deep_canvas::columns::element_read(arrays.get(form)?, index, t)?.0
    };
    read().unwrap_or(f64::NAN)
}

impl Driven {
    pub fn at(&self, arrays: &Map<String, Value>, t: i64) -> f64 {
        let values: Vec<f64> = (self.vars.iter())
            .map(|path| read(arrays, path, t))
            .collect();
        match values.iter().all(|v| v.is_finite()) {
            true => self.expr.eval_num(&values),
            false => f64::NAN,
        }
    }
}

impl Influence {
    pub fn read_at(&self, arrays: &Map<String, Value>, t: i64) -> f64 {
        match self {
            Influence::Array(path) => read(arrays, path, t),
            Influence::Driven(d) => d.at(arrays, t),
            _ => 1.0,
        }
    }
}

pub(crate) fn array_changes(arrays: &Map<String, Value>, path: &str) -> (Value, Vec<(i64, Value)>) {
    let as_value = |v: f64| match v.fract() == 0.0 && v.abs() < 9.0e15 {
        true => json!(v as i64),
        false => json!(v),
    };
    let Some((array, index)) = deep_canvas::columns::element_path(path)
        .and_then(|(form, index)| Some((arrays.get(form)?, index)))
    else {
        return (Value::Null, Vec::new());
    };
    let every = array["every"].as_i64().unwrap_or(1).max(1);
    let mut steps = deep_canvas::columns::element_steps(array, index).into_iter();
    let first = steps.next().map_or(0.0, |(_, v)| v);
    let (mut held, mut changes) = (first, Vec::new());
    for (step, v) in steps {
        if v != held {
            held = v;
            changes.push((step * every, as_value(v)));
        }
    }
    (as_value(first), changes)
}

pub(crate) fn arrays_read(
    doc: &Map<String, Value>,
    placements: &[Placement],
) -> Map<String, Value> {
    let paths = placements.iter().flat_map(|p| {
        let mut read: Vec<&String> = match &p.blending.influence {
            Influence::Array(path) => vec![path],
            Influence::Driven(d) => d.vars.iter().collect(),
            _ => Vec::new(),
        };
        read.extend(
            p.blending
                .switch
                .iter()
                .filter(|s| s.array)
                .map(|s| &s.control),
        );
        p.phase.iter().chain(read)
    });
    let baked = doc.get("arrays").and_then(Value::as_object);
    let mut out = Map::new();
    for path in paths {
        let Some((form, _)) = deep_canvas::columns::element_path(path) else {
            continue;
        };
        if let Some(array) = baked.and_then(|a| a.get(form)) {
            out.insert(form.to_string(), array.clone());
        }
    }
    out
}

fn influenced(target: &str) -> Option<&str> {
    let pid = target
        .strip_prefix("placements/")?
        .strip_suffix("/influence")?;
    (!pid.is_empty() && !pid.contains('/')).then_some(pid)
}

pub(crate) fn driven_of(
    id: &str,
    d: &Map<String, Value>,
) -> Result<Option<(String, Driven)>, Refused> {
    let Some(pid) = d.get("target").and_then(Value::as_str).and_then(influenced) else {
        return Ok(None);
    };
    let path = format!("drivers/{id}");
    let text = d.get("expr").and_then(Value::as_str);
    let text = text.ok_or_else(|| refused("bad_doc", format!("{path}/expr"), None))?;
    let expr = Expr::compile(text, &Nothing, DRIVER_OPS).map_err(|r| {
        refused(
            "bad_doc",
            format!("{path}/expr"),
            Some(format!("{}: {}", r.call, r.why)),
        )
    })?;
    let named = d.get("vars").and_then(Value::as_object);
    let mut vars = Vec::new();
    for name in &expr.vars {
        let form = named.and_then(|v| v.get(name)).and_then(Value::as_str);
        let form = form.filter(|f| array_path(f)).ok_or_else(|| {
            let why = "a placement's influence driver reads only logic arrays, `<logic>.<name>`";
            refused(
                "ref_unresolved",
                format!("{path}/vars/{name}"),
                Some(why.into()),
            )
        })?;
        vars.push(form.to_string());
    }
    let driven = Driven {
        driver: id.to_string(),
        expr,
        vars,
    };
    Ok(Some((pid.to_string(), driven)))
}

pub(crate) fn drive(
    placements: &mut [Placement],
    id: &str,
    (pid, driven): (String, Driven),
) -> Result<(), Refused> {
    let target = format!("drivers/{id}/target");
    let p = placements.iter_mut().find(|p| p.id == pid);
    let p = p.ok_or_else(|| refused("ref_unresolved", target.clone(), None))?;
    if !matches!(p.blending.influence, Influence::Value(v) if v == 1.0) {
        let why = format!("placements/{pid}/influence has a writer already");
        return Err(refused("bad_doc", target, Some(why)));
    }
    p.blending.influence = Influence::Driven(Box::new(driven));
    Ok(())
}

pub struct Expansion {
    pub placement: String,
    pub placements: Vec<String>,
    pub drivers: Vec<String>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Weighting {
    #[default]
    Barycentric,
    InverseDistance,
    Extrapolates,
}

pub type Expanded = (Expansion, Map<String, Value>, Map<String, Value>);

pub fn expansions(doc: &Map<String, Value>) -> Result<Vec<Expanded>, Refused> {
    expansions_with(doc, Weighting::Barycentric)
}

pub fn expansions_with(
    doc: &Map<String, Value>,
    weighting: Weighting,
) -> Result<Vec<Expanded>, Refused> {
    let placements = doc.get("placements").and_then(Value::as_object);
    let mut out = Vec::new();
    for (pid, p) in placements.into_iter().flatten() {
        let Some(recipe) = p.get("recipe") else {
            continue;
        };
        let body = recipe
            .as_object()
            .filter(|r| r.len() == 1)
            .and_then(|r| r.get(RECIPE));
        let body = body.and_then(Value::as_object).ok_or_else(|| {
            let why = format!("a placement's recipe is `{{{RECIPE}: {{by, clips}}}}`");
            refused("bad_doc", format!("placements/{pid}/recipe"), Some(why))
        })?;
        let placement = p.as_object().cloned().unwrap_or_default();
        out.push(expand(pid, placement, body, weighting)?);
    }
    Ok(out)
}

fn expand(
    pid: &str,
    mut p: Map<String, Value>,
    body: &Map<String, Value>,
    weighting: Weighting,
) -> Result<Expanded, Refused> {
    let path = format!("placements/{pid}");
    let at = format!("{path}/recipe/{RECIPE}");
    let path_of = |v: &Value| v.as_str().filter(|s| array_path(s)).map(str::to_string);
    let by = match body.get("by").and_then(Value::as_array).map(Vec::as_slice) {
        Some([x, y]) => path_of(x).zip(path_of(y)),
        _ => None,
    };
    let (x, y) = by.ok_or_else(|| {
        let why = "by names two logic arrays, `[<logic>.<x>, <logic>.<y>]`";
        refused("bad_doc", format!("{at}/by"), Some(why.into()))
    })?;
    if p.get("phase").is_none() {
        let why = "every clip of a blend2 reads one phase";
        return Err(refused(
            "bad_doc",
            format!("{path}/phase"),
            Some(why.into()),
        ));
    }
    if let Some(k) = ["clip", "influence", "blend"]
        .iter()
        .find(|k| p.contains_key(**k))
    {
        let why = format!("a blend2 writes each clip's `{k}` itself");
        return Err(refused("bad_doc", format!("{path}/{k}"), Some(why)));
    }
    let mut clips: Vec<(String, [f64; 2])> = Vec::new();
    for (k, c) in elements_in(body.get("clips")).enumerate() {
        let point = |i: usize| c.get("at").and_then(|a| a.get(i)).and_then(Value::as_f64);
        let clip = c.get("clip").and_then(Value::as_str);
        let one = clip.zip(point(0).zip(point(1)));
        let one = one.filter(|(clip, (a, b))| {
            a.is_finite() && b.is_finite() && !clips.iter().any(|(c, _)| c == clip)
        });
        let (clip, (a, b)) =
            one.ok_or_else(|| refused("bad_doc", format!("{at}/clips/{k}"), None))?;
        clips.push((clip.to_string(), [a, b]));
    }
    let points: Vec<[f64; 2]> = clips.iter().map(|c| c.1).collect();
    let samples =
        Samples::of(&points).map_err(|why| refused("bad_doc", format!("{at}/clips"), Some(why)))?;
    let exprs = samples
        .expressions(weighting)
        .map_err(|(k, why)| refused("bad_doc", format!("{at}/clips/{k}"), Some(why)))?;
    p.remove("recipe");
    let (mut placements, mut drivers) = (Map::new(), Map::new());
    let mut expansion = Expansion {
        placement: pid.to_string(),
        placements: Vec::new(),
        drivers: Vec::new(),
    };
    for ((clip, _), expr) in clips.iter().zip(exprs) {
        let id = format!("{pid}.{clip}");
        let mut one = p.clone();
        one.insert("clip".into(), json!(clip));
        one.insert("blend".into(), json!("mix"));
        placements.insert(id.clone(), Value::Object(one));
        let driver = json!({"target": format!("placements/{id}/influence"), "expr": expr, "vars": {"x": x, "y": y}});
        drivers.insert(id.clone(), driver);
        expansion.placements.push(id.clone());
        expansion.drivers.push(id);
    }
    Ok((expansion, placements, drivers))
}

pub fn expanded(doc: &Map<String, Value>) -> Result<Option<Map<String, Value>>, Refused> {
    expanded_with(doc, Weighting::Barycentric)
}

pub fn expanded_with(
    doc: &Map<String, Value>,
    weighting: Weighting,
) -> Result<Option<Map<String, Value>>, Refused> {
    let all = expansions_with(doc, weighting)?;
    if all.is_empty() {
        return Ok(None);
    }
    let mut out = doc.clone();
    for (e, placements, drivers) in all {
        let section = |out: &mut Map<String, Value>, name: &str| {
            let s = out.entry(name).or_insert_with(|| json!({}));
            if !s.is_object() {
                *s = json!({});
            }
            s.as_object_mut().map(std::mem::take).unwrap_or_default()
        };
        let mut ps = section(&mut out, "placements");
        ps.remove(&e.placement);
        for (id, p) in placements {
            if ps.insert(id.clone(), p).is_some() {
                return Err(refused(
                    "bad_doc",
                    format!("placements/{id}"),
                    Some("a blend2's placement ID is taken".into()),
                ));
            }
        }
        out.insert("placements".into(), Value::Object(ps));
        let mut ds = section(&mut out, "drivers");
        for (id, d) in drivers {
            if ds.insert(id.clone(), d).is_some() {
                return Err(refused(
                    "bad_doc",
                    format!("drivers/{id}"),
                    Some("a blend2's driver ID is taken".into()),
                ));
            }
        }
        out.insert("drivers".into(), Value::Object(ds));
    }
    Ok(Some(out))
}
