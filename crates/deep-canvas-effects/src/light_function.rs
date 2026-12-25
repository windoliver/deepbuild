use std::collections::BTreeMap;
use std::f64::consts::{PI, TAU};

use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas::ops;
use deep_canvas::registry::{Raised, Registrar};
use deep_canvas_scene3d::ies::{HEIGHT, WIDTH};
use deep_canvas_scene3d::light::{self, Light, LightKind, KINDS};
use serde_json::{json, Value};

use crate::check::{self, Checked};
use crate::graph::{self, From, Input, Operator, Sc, Ty};
use crate::interp::{self, Env, Image, Val};
use crate::module;

pub type Sample = ([f64; 3], [f64; 2]);
pub type Read<'a> = &'a (dyn Fn(&[Sample]) -> Result<Vec<[f64; 3]>, String> + Sync);

pub const GRID: usize = 64;
pub const STABLE: f64 = 0.01;

pub const INVALID: &str = "light_function.invalid";
pub const UNSTABLE: &str = "light_function.unstable";

const LONGEST_SECONDS: f64 = 86_400.0;
const SAMPLES_PER_SECOND: f64 = 30.0;
const MOST_SAMPLES: usize = 128;
const ROUGH_GRID: usize = 16;
const FINE_GRID: usize = 128;
const READ_FINELY: usize = 2;
const GOLDEN: f64 = 0.618_033_988_749_894_9;
const BRIGHTEST: f64 = 65_504.0;
const WITHIN: [f64; 2] = [0.0, 1.0];
const PAST_THE_FACE: [f64; 2] = [-81.0, 82.0];

const PORTS: [(&str, Ty, Option<[f64; 2]>); 4] = [
    ("dir", Ty::V(Sc::F32, 3), Some([-1.0, 1.0])),
    ("uv", Ty::V(Sc::F32, 2), Some(WITHIN)),
    ("t", Ty::F32, Some([0.0, LONGEST_SECONDS])),
    ("seed", Ty::U32, None),
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shape {
    pub kind: LightKind,
    pub cone: [f64; 2],
}

impl Shape {
    pub fn of(l: &Light) -> Shape {
        Shape {
            kind: l.kind,
            cone: l.cone,
        }
    }

    pub fn top(&self) -> f64 {
        match self.kind {
            LightKind::Spot => ops::acos(self.cone[0].clamp(-1.0, 1.0)),
            LightKind::Area => PI / 2.0,
            _ => PI,
        }
    }

    fn weight(&self, theta: f64) -> f64 {
        let c = ops::cos(theta);
        let s = ops::sin(theta);
        match self.kind {
            LightKind::Spot => {
                let t =
                    ((c - self.cone[0]) / (self.cone[1] - self.cone[0]).max(1e-4)).clamp(0.0, 1.0);
                s * t * t
            }
            LightKind::Area => s * c.max(0.0),
            _ => s,
        }
    }

    fn sample(&self, theta: f64, phi: f64) -> Sample {
        let s = ops::sin(theta);
        let dir = [s * ops::cos(phi), s * ops::sin(phi), -ops::cos(theta)];
        let uv = match self.kind {
            LightKind::Point | LightKind::Sun => [phi / TAU, theta / PI],
            _ => {
                let k = match self.kind {
                    LightKind::Spot => ops::tan(self.top()).max(1e-9),
                    _ => 1.0,
                };
                let z = (-dir[2]).max(1e-9) * k;
                [0.5 + 0.5 * dir[0] / z, 0.5 - 0.5 * dir[1] / z]
            }
        };
        (dir, uv)
    }

    fn grid(&self, rows: usize, cols: usize) -> (Vec<Sample>, Vec<f64>) {
        let top = self.top();
        let mut samples = Vec::with_capacity(rows * cols);
        let mut weights = Vec::with_capacity(rows * cols);
        for j in 0..rows {
            let theta = (j as f64 + 0.5) / rows as f64 * top;
            let w = self.weight(theta);
            for i in 0..cols {
                let phi = (i as f64 + 0.5) / cols as f64 * TAU;
                samples.push(self.sample(theta, phi));
                weights.push(w);
            }
        }
        (samples, weights)
    }
}

pub fn luminance(c: [f64; 3]) -> f64 {
    0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

fn filters_light(o: &Operator) -> bool {
    o.kind == graph::Kind::Material && o.outputs.keys().eq(["filter"])
}

fn reads_port(o: &Operator, name: &str) -> bool {
    let own = o.inputs.get(name).is_some_and(|i| i.from != From::Port);
    !own && check::hit::reads_input(o, name) && !check::hit::defines(o, name)
}

fn handed(mut o: Operator, across: [f64; 2]) -> Operator {
    if filters_light(&o) {
        for (name, ty, range) in PORTS {
            if reads_port(&o, name) {
                o.inputs.entry(name.into()).or_insert(Input {
                    ty,
                    from: From::Port,
                    range: if name == "uv" { Some(across) } else { range },
                    default: None,
                });
            }
        }
    }
    o
}

pub fn given(o: Operator) -> Operator {
    handed(o, WITHIN)
}

pub fn moves(o: &Operator) -> bool {
    filters_light(o) && reads_port(o, "t")
}

fn fed(i: &Input) -> bool {
    use From::*;
    matches!(
        i.from,
        Port | Time | Phase(_) | Seed | Param(_) | Spline(_) | Asset(_)
    )
}

pub fn path(light: &str) -> String {
    format!("items/{light}/params/function")
}

pub fn operator(doc: &Value, light: &str, id: &str) -> Result<Checked, Value> {
    let refused =
        |what: String| json!({"code": INVALID, "light": light, "path": path(light), "what": what});
    let item = &doc["items"][id];
    let v = module::group::operator_in(doc, id, item)
        .ok_or_else(|| refused(format!("{id} is not a gpu.material@1 item")))?;
    let across = match doc["items"][light]["kind"] == "light.area@1" {
        true => PAST_THE_FACE,
        false => WITHIN,
    };
    let o = handed(graph::read(&v).map_err(|e| refused(first(&e)))?, across);
    if !filters_light(&o) {
        return Err(refused(format!(
            "{id} isn't a material-kind graph whose one output is filter"
        )));
    }
    if let Some((name, _)) = o.inputs.iter().find(|(_, i)| !fed(i)) {
        return Err(refused(format!(
            "{id} reads {name}, and a lamp's function is given only dir, uv, t, seed, a phase, and its own params, images and splines"
        )));
    }
    let lacks = match (check::reads_view(&o), check::hit::reads_surface(&o)) {
        (true, _) => Some("the camera's view"),
        (_, true) => Some("a surface"),
        _ => None,
    };
    if let Some(lacks) = lacks {
        return Err(refused(format!(
            "{id} reads {lacks}, and a lamp's function has none"
        )));
    }
    let c = check::check(&o).map_err(|e| refused(first(&e)))?;
    let white = Image {
        w: 1,
        h: 1,
        px: vec![[1.0; 4]],
    };
    let images = o.inputs.keys().map(|name| (name.clone(), &white)).collect();
    filters(&c, light, 0.0, &images, &[([0.0, 0.0, -1.0], [0.5; 2])]).map_err(refused)?;
    Ok(c)
}

pub fn at_rest(id: &str, item: &Value) -> Option<Light> {
    let kind = item["kind"].as_str().filter(|k| KINDS.contains(k))?;
    let axes = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]];
    let ahead = [0.0, 0.0, -1.0];
    light::light(id, kind, &item["params"], [0.0; 3], ahead, axes, 1.0)
}

pub fn sampled(doc: &Value, c: &Checked, most: usize) -> Vec<f64> {
    if !reads_time(c) {
        return vec![0.0];
    }
    let span = deep_canvas::document::duration(doc, &doc["transport"]["span"])
        .map_or(1.0, |f| f as f64 / FLICKS_PER_SECOND as f64);
    let n = (span * SAMPLES_PER_SECOND).round().max(1.0) as usize;
    let apart = |k: usize| ((k as f64 * GOLDEN).fract() * n as f64) as usize;
    let frames: Vec<usize> = match n < most {
        true => (0..=n).collect(),
        false => (0..most).map(apart).collect(),
    };
    frames
        .iter()
        .map(|k| *k as f64 / SAMPLES_PER_SECOND)
        .collect()
}

pub fn steady(light: &str, spread: f64) -> Result<(), Value> {
    if spread > STABLE {
        return Err(
            json!({"code": UNSTABLE, "light": light, "spread": spread, "path": path(light)}),
        );
    }
    Ok(())
}

fn spread_over(times: &[f64], c: &Checked, light: &str, shape: Shape) -> Result<f64, String> {
    let none = BTreeMap::new();
    let read = |across: usize, times: &[f64]| {
        let grid = shape.grid(across, across);
        let at = |t: &f64| read_on(&grid, c, light, (1.0, true, false), *t, &none);
        times.iter().map(at).collect::<Result<Vec<_>, _>>()
    };
    let mut roughly = read(ROUGH_GRID, times)?;
    roughly.sort_by(|a, b| luminance(a.mean).total_cmp(&luminance(b.mean)));
    let brightest = roughly.iter().rev().take(READ_FINELY);
    let ends = roughly.iter().take(READ_FINELY).chain(brightest);
    let ends: Vec<f64> = ends.map(|r| r.t).collect();
    Ok(spread(&read(FINE_GRID, &ends)?))
}

fn read_for_another(doc: &Value, l: &Light, op: &str, c: &Checked) -> bool {
    let of_its_shape = |(id, item): (&String, &Value)| {
        *id < l.id
            && item["params"]["function"] == op
            && at_rest(id, item).is_some_and(|other| Shape::of(&other) == Shape::of(l))
    };
    let mut items = doc["items"].as_object().into_iter().flatten();
    seeded(c, &l.id).is_empty() && items.any(of_its_shape)
}

fn refusal(doc: &Value, id: &str, item: &Value) -> Result<(), Value> {
    let (Some(l), Some(op)) = (at_rest(id, item), item["params"]["function"].as_str()) else {
        return Ok(());
    };
    let c = operator(doc, id, op)?;
    if !reads_time(&c) || !c.textures.is_empty() || read_for_another(doc, &l, op, &c) {
        return Ok(());
    }
    let spread = spread_over(&sampled(doc, &c, MOST_SAMPLES), &c, id, Shape::of(&l))
        .map_err(|e| json!({"code": INVALID, "light": id, "path": path(id), "what": e}))?;
    steady(id, spread)
}

fn rule(doc: &Value, id: &str, item: &Value) -> Vec<Raised> {
    let Err(r) = refusal(doc, id, item) else {
        return Vec::new();
    };
    let unstable = r["code"] == UNSTABLE;
    let spread = 100.0 * r["spread"].as_f64().unwrap_or_default();
    vec![Raised {
        actual: unstable.then(|| r["spread"].clone()),
        code: if unstable { UNSTABLE } else { INVALID },
        severity: "error",
        path: path(id),
        what: match unstable {
            true => format!("the light {id}'s function changes its mean by {spread:.0}% over time"),
            false => format!("{id}: {}", r["what"].as_str().unwrap_or_default()),
        },
        fix_ops: None,
    }]
}

pub(crate) fn register(r: &mut Registrar) {
    for lamp in ["light.point", "light.spot", "light.area"] {
        r.rule(lamp, rule);
    }
    r.reads_whole(&["gpu.material", "op.group"]);
    r.code(
        INVALID,
        "A light's function names no gpu.material@1 item whose one output is filter, or one whose steps don't fit.",
        "Name a material-kind graph in this document that returns filter: vec3.",
        false,
    )
    .code(
        UNSTABLE,
        "A light's function changes its mean over time by more than 1%, which would change the light's brightness.",
        "Keep the filter's mean steady, and put a change of brightness in the light's flicker.",
        false,
    );
    for (name, code, doc) in planted() {
        r.fixture(name, doc, None)
            .planted()
            .sidecar(json!({"codes": [code], "covers": {"kinds": ["light.spot@1"]}}));
    }
}

fn planted() -> [(&'static str, &'static str, Value); 2] {
    let lit = |title: &str, function: &str| {
        module::box_figure(
            title,
            "figure",
            json!({
                "pulse": {"id": "pulse", "kind": "gpu.material@1", "name": "Pulse", "order": "b0", "params": {
                    "about": "Fades a lamp in and out.", "origin": "composed", "inputs": {},
                    "steps": {
                        "s": {"op": "sin@1", "args": {"x": "t"}},
                        "v": {"op": "abs@1", "args": {"x": "s"}},
                        "out": {"op": "compose@1", "args": {"x": "v", "y": "v", "z": "v"}}
                    },
                    "outputs": {"filter": "out"}, "cost": {"ns_per_px": 50}
                }},
                "lamp": {"id": "lamp", "kind": "light.spot@1", "name": "Lamp", "order": "b1",
                    "params": {"power": 800, "function": function}, "at": {"pos": [0, 1, 4]}}
            }),
        )
    };
    [
        (
            "lamp-through-nothing",
            INVALID,
            lit("A lamp whose function names no item", "nobody"),
        ),
        (
            "lamp-through-a-pulse",
            UNSTABLE,
            lit("A lamp whose function fades it in and out", "pulse"),
        ),
    ]
}

fn first(issues: &[graph::Issue]) -> String {
    issues
        .first()
        .map_or(String::new(), |i| format!("{}: {}", i.code, i.message))
}

pub fn reads_time(c: &Checked) -> bool {
    check::reads_time(&c.op)
        || c.op.inputs.iter().any(|(n, i)| {
            matches!(i.from, From::Channel(_) | From::Phase(_))
                || (n == "t" && i.from == From::Port)
        })
}

pub fn seeded<'a>(c: &Checked, light: &'a str) -> &'a str {
    let seed = c.op.inputs.get("seed");
    match seed.is_some_and(|i| i.from == From::Port) || check::hit::reads_seed(&c.op) {
        true => light,
        false => "",
    }
}

pub fn seed(light: &str) -> u32 {
    light
        .bytes()
        .fold(interp::hash1(0), |h, b| interp::hash1(h ^ u32::from(b)))
}

fn filters(
    c: &Checked,
    light: &str,
    t: f64,
    images: &BTreeMap<String, &Image>,
    samples: &[([f64; 3], [f64; 2])],
) -> Result<Vec<[f64; 3]>, String> {
    let mut inputs = interp::inputs(c, &BTreeMap::new(), &BTreeMap::new());
    let seed = seed(light);
    for (name, input) in &c.op.inputs {
        let (sc, value) = match (&input.from, name.as_str()) {
            (From::Phase(period), _) => (Sc::F32, phase(t, *period)),
            (From::Port, "t") => (Sc::F32, t),
            (From::Port, "seed") => (Sc::U32, f64::from(seed)),
            _ => continue,
        };
        inputs.insert(name.clone(), Val::N(sc, vec![value]));
    }
    let env = Env {
        t,
        seed,
        clip: [0.0; 16],
        inverse_clip: [0.0; 16],
        eye: [0.0; 4],
        inputs,
        textures: images.clone(),
        normals: [[0.0, 0.0, 1.0]; 3],
    };
    let lit = |x: f64| if x > 0.0 { x.min(BRIGHTEST) } else { 0.0 };
    let read = interp::filters::filters(c, &env, samples)?;
    Ok(read.into_iter().map(|v| v.map(lit)).collect())
}

fn phase(t: f64, period: u64) -> f64 {
    let period = period.max(1) as f64;
    let flicks = (t * FLICKS_PER_SECOND as f64).round();
    flicks.rem_euclid(period) / period
}

fn mean(values: &[[f64; 3]], weights: &[f64]) -> [f64; 3] {
    let total: f64 = weights.iter().sum::<f64>().max(1e-300);
    let mut m = [0.0; 3];
    for (v, w) in values.iter().zip(weights) {
        for k in 0..3 {
            m[k] += v[k] * w;
        }
    }
    m.map(|x| x / total)
}

fn divisor(values: &[[f64; 3]], weights: &[f64], flux: bool, by_max: bool) -> f64 {
    if !flux {
        return 1.0;
    }
    let d = match by_max {
        true => values.iter().map(|v| luminance(*v)).fold(0.0, f64::max),
        false => luminance(mean(values, weights)),
    };
    if d > 0.0 {
        d
    } else {
        1.0
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Reading {
    pub t: f64,
    pub mean: [f64; 3],
    pub lumens: f64,
}

pub fn reading(
    c: &Checked,
    light: &str,
    shape: Shape,
    how: (f64, bool, bool),
    t: f64,
    images: &BTreeMap<String, &Image>,
) -> Result<Reading, String> {
    read_on(&shape.grid(GRID, GRID), c, light, how, t, images)
}

fn read_on(
    (samples, weights): &(Vec<Sample>, Vec<f64>),
    c: &Checked,
    light: &str,
    (power, flux, by_max): (f64, bool, bool),
    t: f64,
    images: &BTreeMap<String, &Image>,
) -> Result<Reading, String> {
    let values = filters(c, light, t, images, samples)?;
    let m = mean(&values, weights);
    let d = divisor(&values, weights, flux, by_max);
    Ok(Reading {
        t,
        mean: m,
        lumens: power * luminance(m) / d,
    })
}

pub fn spread(readings: &[Reading]) -> f64 {
    let y: Vec<f64> = readings.iter().map(|r| luminance(r.mean)).collect();
    let hi = y.iter().copied().fold(f64::MIN, f64::max);
    let lo = y.iter().copied().fold(f64::MAX, f64::min);
    if hi > 0.0 {
        (hi - lo) / hi
    } else {
        0.0
    }
}

pub fn table(
    c: &Checked,
    light: &str,
    shape: Shape,
    (flux, by_max): (bool, bool),
    t: f64,
    images: &BTreeMap<String, &Image>,
    over: impl Fn(&[Sample], Read<'_>) -> Result<Vec<[f64; 3]>, String>,
) -> Result<Vec<[f32; 3]>, String> {
    let (samples, weights) = shape.grid(HEIGHT, WIDTH);
    let values = over(&samples, &|some| filters(c, light, t, images, some))?;
    let d = divisor(&values, &weights, flux, by_max);
    Ok(values.iter().map(|v| v.map(|x| (x / d) as f32)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn op(filter_steps: Value) -> Value {
        op_given(json!({}), filter_steps)
    }

    fn op_given(inputs: Value, steps: Value) -> Value {
        json!({"items": {
            "spot": {"id": "spot", "kind": "light.spot@1", "params": {"function": "f"}},
            "panel": {"id": "panel", "kind": "light.area@1", "params": {"function": "f"}},
            "f": {"id": "f", "kind": "gpu.material@1", "params": {
                "kind": "material", "origin": "composed", "about": "a test filter", "inputs": inputs,
                "steps": steps, "outputs": {"filter": "out"}, "cost": {"ns_per_px": 50}}}}})
    }

    fn gray(of: &str) -> Value {
        json!({"op": "compose@1", "args": {"x": of, "y": of, "z": of}})
    }

    fn across() -> Value {
        json!({"op": "split@1", "args": {"x": "uv", "pick": "x"}})
    }

    fn shone(doc: &Value, light: &str, shape: Shape, t: f64) -> Vec<[f64; 3]> {
        let c = operator(doc, light, "f").expect("a light function");
        let lit = table(
            &c,
            light,
            shape,
            (true, false),
            t,
            &BTreeMap::new(),
            |all, read| read(all),
        );
        let lit = lit.expect("a table").into_iter();
        lit.map(|v| v.map(f64::from)).collect()
    }

    fn spot() -> Shape {
        Shape {
            kind: LightKind::Spot,
            cone: [ops::cos(45f64.to_radians()), 1.0],
        }
    }

    #[test]
    fn a_half_cone_filter_normalized_by_flux_keeps_the_lumens_and_by_its_peak_loses_half() {
        let doc = op(json!({
            "u": {"op": "split@1", "args": {"x": "uv", "pick": "x"}},
            "past": {"op": "gt@1", "args": {"a": "u", "b": 0.5}},
            "on": {"op": "select@1", "args": {"cond": "past", "t": 1.0, "f": 0.0}},
            "out": {"op": "compose@1", "args": {"x": "on", "y": "on", "z": "on"}}
        }));
        let c = operator(&doc, "spot", "f").expect("a light function");
        let images = BTreeMap::new();
        let flux = reading(&c, "spot", spot(), (800.0, true, false), 0.0, &images).unwrap();
        assert!((flux.lumens - 800.0).abs() < 0.8, "{}", flux.lumens);
        let peak = reading(&c, "spot", spot(), (800.0, true, true), 0.0, &images).unwrap();
        assert!((peak.lumens - 400.0).abs() < 8.0, "{}", peak.lumens);
    }

    #[test]
    fn a_pattern_that_falls_below_zero_still_sends_the_lamps_lumens() {
        let signed = op(json!({
            "u": across(),
            "w": {"op": "mul@1", "args": {"a": "u", "b": 20.0}},
            "s": {"op": "sin@1", "args": {"x": "w"}},
            "out": gray("s")
        }));
        let panel = Shape {
            kind: LightKind::Area,
            cone: [0.0, 1.0],
        };
        for (light, shape) in [("spot", spot()), ("panel", panel)] {
            let sent = mean(&shone(&signed, light, shape, 0.0), &shape.grid(128, 256).1);
            assert!((luminance(sent) - 1.0).abs() < 1e-4, "{light}: {sent:?}");
        }
    }

    #[test]
    fn a_function_that_fails_past_an_area_lamps_face_is_refused_there_alone() {
        let root = op(json!({
            "u": across(), "r": {"op": "sqrt@1", "args": {"x": "u"}}, "out": gray("r")
        }));
        operator(&root, "spot", "f").expect("a spot's uv stays within 0 and 1");
        let refused = operator(&root, "panel", "f").expect_err("an area lamp's doesn't");
        assert_eq!(refused["code"], INVALID, "{refused}");
    }

    #[test]
    fn a_name_the_graph_defines_itself_is_its_own() {
        let steps = json!({
            "u": across(),
            "t": {"op": "gt@1", "args": {"a": "u", "b": 0.5}},
            "on": {"op": "select@1", "args": {"cond": "t", "t": 1.0, "f": 0.0}},
            "out": gray("on")
        });
        let step = op(steps.clone());
        let c = operator(&step, "spot", "f").expect("a step may be called t");
        assert!(!reads_time(&c));
        let own =
            json!({"uv": {"type": "vec2<f32>", "from": {"param": "uv"}, "default": [0.9, 0.1]}});
        let fixed = shone(&op_given(own, steps), "spot", spot(), 0.0);
        assert!(
            fixed.iter().all(|v| *v == fixed[0] && v[0] > 0.0),
            "{:?}",
            fixed[0]
        );
    }

    #[test]
    fn a_function_that_reads_what_no_lamp_has_is_refused_by_name() {
        let from = |source: Value| json!({"k": {"type": "vec3<f32>", "from": source}});
        let tinted = json!({"out": {"op": "abs@1", "args": {"x": "k"}}});
        let role = op_given(from(json!({"role": "accent"})), tinted);
        let shown = |read: &str, args: Value| {
            op(
                json!({"at": {"op": read, "args": args}, "out": {"op": "abs@1", "args": {"x": "at"}}}),
            )
        };
        let seen = shown("camera@1", json!({"of": "position"}));
        let placed = shown("position@1", json!({"space": "world"}));
        let blurred = op(json!({
            "u": across(), "w": {"op": "fwidth@1", "args": {"x": "u"}}, "out": gray("w")
        }));
        for (doc, named) in [
            (role, "reads k"),
            (seen, "camera's view"),
            (placed, "a surface"),
            (blurred, "step w"),
        ] {
            let refused = operator(&doc, "spot", "f").expect_err("refused");
            let what = refused["what"].as_str().unwrap_or_default();
            assert!(
                refused["code"] == INVALID && what.contains(named),
                "{refused}"
            );
        }
    }

    #[test]
    fn a_function_that_reads_a_phase_moves_and_comes_back_after_its_period() {
        let given = json!({"p": {"type": "f32", "from": {"phase": {"period": FLICKS_PER_SECOND}}}});
        let sweep = op_given(
            given,
            json!({
                "u": across(),
                "past": {"op": "gt@1", "args": {"a": "u", "b": "p"}},
                "on": {"op": "select@1", "args": {"cond": "past", "t": 1.0, "f": 0.0}},
                "out": gray("on")
            }),
        );
        assert!(reads_time(
            &operator(&sweep, "spot", "f").expect("a light function")
        ));
        let at = |t| shone(&sweep, "spot", spot(), t);
        assert!(at(0.25) != at(0.75));
        assert!(at(0.25) == at(1.25));
        assert_eq!(phase(21.0 / 30.0, 493_920_000), 0.0);
    }

    #[test]
    fn spots_that_turn_are_steady_and_ones_that_also_pulse_by_three_percent_are_not() {
        let mul = |a: &str, b: Value| json!({"op": "mul@1", "args": {"a": a, "b": b}});
        let add = |a: &str, b: Value| json!({"op": "add@1", "args": {"a": a, "b": b}});
        let of = |op: &str, x: &str| json!({"op": op, "args": {"x": x}});
        let along = |pick: &str| json!({"op": "split@1", "args": {"x": "dir", "pick": pick}});
        let spread = |pulse: f64| {
            let turning = op(json!({
                "a": mul("t", json!(0.7)), "c": of("cos@1", "a"), "s": of("sin@1", "a"),
                "x": along("x"), "y": along("y"), "xc": mul("x", json!("c")), "xs": mul("x", json!("s")),
                "yc": mul("y", json!("c")), "ys": mul("y", json!("s")), "back": mul("xs", json!(-1.0)),
                "p": add("xc", json!("ys")), "q": add("yc", json!("back")),
                "pn": mul("p", json!(8.0)), "qn": mul("q", json!(8.0)),
                "pw": of("sin@1", "pn"), "qw": of("sin@1", "qn"), "wave": mul("pw", json!("qw")),
                "spot": {"op": "gt@1", "args": {"a": "wave", "b": 0.3}},
                "beat": mul("s", json!(pulse / 2.0)), "lit": add("beat", json!(1.0)),
                "on": {"op": "select@1", "args": {"cond": "spot", "t": "lit", "f": 0.0}},
                "out": gray("on")
            }));
            let c = operator(&turning, "spot", "f").expect("a light function");
            let times = sampled(&json!({"transport": {"span": "60s"}}), &c, MOST_SAMPLES);
            spread_over(&times, &c, "spot", spot()).expect("a reading")
        };
        let [steady, pulsing] = [spread(0.0), spread(0.03)];
        assert!(steady < STABLE, "{steady}");
        assert!((0.02..0.04).contains(&pulsing), "{pulsing}");
    }

    fn pulsing(middle: Value) -> Value {
        op(json!({
            "w": {"op": "mul@1", "args": {"a": "t", "b": TAU}},
            "s": {"op": "sin@1", "args": {"x": "w"}},
            "h": {"op": "mul@1", "args": {"a": "s", "b": 0.5}},
            "m": middle,
            "v": {"op": "add@1", "args": {"a": "h", "b": "m"}},
            "out": gray("v")
        }))
    }

    fn half() -> Value {
        json!({"op": "const@1", "args": {"value": 0.5, "type": "f32"}})
    }

    #[test]
    fn lamps_of_one_shape_on_one_pattern_are_read_once_and_every_other_lamp_by_itself() {
        let refused = |middle: Value| {
            let mut doc = pulsing(middle);
            for (id, outer) in [("wide", 60.0), ("right", 40.0), ("left", 40.0)] {
                doc["items"][id] = json!({"id": id, "kind": "light.spot@1",
                    "params": {"function": "f", "outer": outer}});
            }
            let ids = ["left", "panel", "right", "spot", "wide"];
            let refuses = |id: &&str| !rule(&doc, id, &doc["items"][*id]).is_empty();
            ids.into_iter().filter(refuses).collect::<Vec<_>>()
        };
        assert_eq!(refused(half()), ["left", "panel", "spot", "wide"]);
        let own = json!({"op": "noise.value@1", "args": {"p": "uv", "seed": "seed"}});
        assert_eq!(refused(own), ["left", "panel", "right", "spot", "wide"]);
    }

    #[test]
    fn a_filter_pulsing_with_t_spreads_fully_and_a_steady_one_not_at_all() {
        let pulse = pulsing(half());
        let c = operator(&pulse, "spot", "f").expect("a light function");
        assert!(reads_time(&c));
        let images = BTreeMap::new();
        let at = |t| reading(&c, "spot", spot(), (800.0, true, false), t, &images).unwrap();
        let r: Vec<Reading> = [0.0, 0.25, 0.5, 0.75].into_iter().map(at).collect();
        assert!((spread(&r) - 1.0).abs() < 1e-6, "{}", spread(&r));
    }
}
