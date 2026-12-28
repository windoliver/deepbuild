#![allow(dead_code)]

use deep_effects_render::docops::item_seed;
use deep_effects_render::frame::SPARKS;
use deep_effects_render::strokes::{Dab, STROKES};
use serde_json::{json, Map, Value};

pub const SIZE: [u32; 2] = [128, 96];
pub const TICKS: [u32; 10] = [0, 1, 2, 3, 4, 4, 5, 6, 7, 8];
pub const TICKS_A_SECOND: u32 = 10;
pub const GROUND: [f64; 4] = [0.25, 0.5, 0.75, 1.0];
pub const TILE: u32 = 16;
const COLUMNS: u32 = SIZE[0] / TILE;
const ROWS: u32 = SIZE[1] / TILE;
const STEPS_A_TICK: u32 = 2;
const DOC_SEED: u64 = 2656;
const START: [f64; 3] = [0.1, 0.0, 0.5];
const DART: [f64; 3] = [2.0, 0.8, 0.0];
const FALL: [f64; 3] = [3.0, 1.2, 0.0];

pub struct Chain {
    pub name: &'static str,
    pub items: Vec<(&'static str, Value)>,
    pub strokes: bool,
    pub jobs: &'static [&'static str],
    pub declares: Declares,
}

#[derive(Clone, Copy)]
pub enum Declares {
    Color(fn(u32, [u32; 2]) -> [f64; 4]),
    Dabs,
    Dot(fn(f64) -> [f64; 3]),
    Hash,
}

pub fn seconds(tick: u32) -> f64 {
    f64::from(tick) / f64::from(TICKS_A_SECOND)
}

pub fn dabs(tick: u32) -> Vec<Dab> {
    (0..3 + tick % 4)
        .map(|i| {
            let (i, n) = (f64::from(i), f64::from(tick));
            Dab {
                at: [14.0 + 18.0 * i + n, 20.0 + 9.0 * i + 2.0 * n],
                near: [0.02 * i, 0.0, 0.02],
                angle: 0.3 * i + 0.1 * n,
                length: 12.0 + n,
                width: 7.0,
                color: [0.9, 0.1 * i, 0.05 * n],
                seed: 0.1 * i,
            }
        })
        .collect()
}

fn moved(by: [f64; 3], k: f64) -> [f64; 3] {
    [0, 1, 2].map(|a| START[a] + by[a] * k)
}

fn oldest_falling(t: f64) -> [f64; 3] {
    moved(FALL, 0.5 * t * t)
}

fn thrown(t: f64) -> [f64; 3] {
    moved(DART, t)
}

fn particles(params: Value) -> Value {
    let mut params = params;
    params["color"] = json!([{"at": 0, "role": "accent"}]);
    json!({"kind": "particles@1", "at": {"pos": START}, "params": params})
}

fn shipped_sparks() -> Vec<(&'static str, Value)> {
    let fall = particles(json!({
        "count": 8, "emit": {"shape": "point", "rate": 5, "span": 9}, "life": [9, 9],
        "motion": {"ballistic": {"v0": [0, 0], "gravity": FALL, "drag": 0}},
        "draw": "dot", "size": 5, "opacity": 1
    }));
    let mist = particles(json!({
        "count": 24, "emit": {"shape": "sphere", "radius": 0.4, "rate": 30, "span": 9}, "life": [1, 1],
        "motion": {"ballistic": {"v0": [0.5, 1], "gravity": [0, -1, 0], "drag": 0}},
        "draw": "puff", "size": [8, 20], "opacity": [0.5, 0.1]
    }));
    vec![("fall", fall), ("mist", mist)]
}

fn closed_form() -> Vec<(&'static str, Value)> {
    let dart = particles(json!({
        "count": 1, "emit": {"shape": "point", "bursts": [{"t": 0, "count": 1}]}, "life": [9, 9],
        "motion": {"ballistic": {"velocity": DART, "gravity": [0, 0, 0], "drag": 0}},
        "draw": "dot", "size": 5, "opacity": 1
    }));
    let tail = particles(json!({
        "count": 6, "emit": {"shape": "point", "rate": 8, "span": 9}, "life": [9, 9],
        "motion": {"ballistic": {"velocity": [-1, 1, 0], "gravity": [0, -3, 0], "drag": 0}},
        "draw": {"ribbon": {"segments": 4, "length": 0.3, "width": 4}}, "opacity": 1
    }));
    vec![("dart", dart), ("tail", tail)]
}

fn step(op: &str, args: Value) -> Value {
    json!({"op": op, "args": args})
}

fn joined(parts: &[Value]) -> Value {
    let all = parts.iter().filter_map(Value::as_object).flatten();
    Value::Object(all.map(|(k, v)| (k.clone(), v.clone())).collect())
}

fn tick_steps() -> Value {
    json!({
        "ticks": step("mul@1", json!({"a": "t", "b": TICKS_A_SECOND})),
        "over": step("add@1", json!({"a": "ticks", "b": 0.5})),
        "n": step("floor@1", json!({"x": "over"})),
    })
}

fn tile_steps() -> Value {
    json!({
        "px": step("pixel@1", json!({})),
        "x": step("split@1", json!({"x": "px", "pick": "x"})),
        "y": step("split@1", json!({"x": "px", "pick": "y"})),
        "gx": step("div@1", json!({"a": "x", "b": TILE})),
        "gy": step("div@1", json!({"a": "y", "b": TILE})),
        "c": step("load@1", json!({"tex": "src", "ixy": "px"})),
    })
}

fn frame_color() -> Value {
    json!({"type": "texture", "from": {"texture": {"target": {"op": "core", "output": "color"}}}})
}

fn storage_of(op: &str, output: &str, count: u32) -> Value {
    json!({"type": "f32", "count": count, "range": [0, 16], "from": {"storage": {"op": op, "output": output}}})
}

fn compute(about: &str, inputs: Value, steps: Value, outputs: Value, elements: u32) -> Value {
    json!({"kind": "gpu.compute@1", "params": {
        "origin": "composed", "about": about, "inputs": inputs, "steps": steps, "outputs": outputs,
        "elements": elements, "workgroup": 64, "cost": {"ns_per_element": 1}}})
}

fn pass(about: &str, order: &str, inputs: Value, steps: Value) -> Value {
    json!({"kind": "gpu.pass@1", "params": {
        "origin": "composed", "about": about, "inputs": inputs, "steps": steps,
        "outputs": {"color": "out", "blend": "replace"}, "chain": "effects", "order": order,
        "resolution": "full", "cost": {"ns_per_px": 1}, "fallback": "look"}})
}

fn tally() -> Value {
    let steps = json!({
        "e": step("element@1", json!({})),
        "ef": step("convert@1", json!({"x": "e", "to": "f32"})),
        "mask": step("const@1", json!({"value": 15, "type": "u32"})),
        "low": step("and@1", json!({"a": "s", "b": "mask"})),
        "lf": step("convert@1", json!({"x": "low", "to": "f32"})),
        "l4": step("mul@1", json!({"a": "lf", "b": 4})),
        "en": step("add@1", json!({"a": "ef", "b": "n"})),
        "whole": step("add@1", json!({"a": "en", "b": "l4"})),
        "v": step("div@1", json!({"a": "whole", "b": 64})),
        "w": step("write@1", json!({"buf": "out", "i": "e", "v": "v"})),
    });
    compute(
        "Writes each tile's number, the tick and four of the item's seed bits, in 64ths.",
        json!({"t": {"type": "f32", "from": "time"}, "s": {"type": "u32", "from": "seed"}}),
        joined(&[tick_steps(), steps]),
        json!({"out": {"storage": {"type": "f32", "count": COLUMNS * ROWS}}}),
        COLUMNS * ROWS,
    )
}

fn lay() -> Value {
    let steps = json!({
        "row": step("mul@1", json!({"a": "gy", "b": COLUMNS})),
        "i": step("add@1", json!({"a": "row", "b": "gx"})),
        "va": step("read@1", json!({"buf": "a", "i": "i"})),
        "vb": step("read@1", json!({"buf": "b", "i": "i"})),
        "more": step("compose@1", json!({"x": "va", "y": "vb", "z": 0, "w": 0})),
        "out": step("add@1", json!({"a": "c", "b": "more"})),
    });
    let count = COLUMNS * ROWS;
    pass(
        "Adds the two tallies to the frame's red and green, a tile a number.",
        "a1",
        json!({"src": frame_color(), "a": storage_of("tally_a", "out", count), "b": storage_of("tally_b", "out", count)}),
        joined(&[tile_steps(), steps]),
    )
}

fn laid(tick: u32, [x, y]: [u32; 2]) -> [f64; 4] {
    let tile = y / TILE * COLUMNS + x / TILE;
    let of = |item: &str| f64::from(tile + tick + 4 * (item_seed(DOC_SEED, item) & 15)) / 64.0;
    [of("tally_a"), of("tally_b"), 0.0, 0.0]
}

fn march() -> Value {
    let steps = json!({
        "e": step("element@1", json!({})),
        "ef": step("convert@1", json!({"x": "e", "to": "f32"})),
        "kf": step("convert@1", json!({"x": "k", "to": "f32"})),
        "r": step("rem@1", json!({"a": "k", "b": ROWS})),
        "at": step("compose@1", json!({"x": "e", "y": "r"})),
        "both": step("add@1", json!({"a": "ef", "b": "kf"})),
        "one": step("add@1", json!({"a": "both", "b": 1})),
        "v": step("div@1", json!({"a": "one", "b": 64})),
        "v4": step("compose@1", json!({"x": "v", "y": 0, "z": 0, "w": 1})),
        "s": step("store@1", json!({"tex": "row", "ixy": "at", "v": "v4"})),
        "was": step("read@1", json!({"buf": "before", "i": "e"})),
        "more": step("div@1", json!({"a": "kf", "b": 64})),
        "now": step("add@1", json!({"a": "was", "b": "more"})),
        "w": step("write@1", json!({"buf": "sum", "i": "e", "v": "now"})),
    });
    let mut item = compute(
        "Each step stores one row of a cleared texture and adds its number to a carried sum.",
        json!({
            "k": {"type": "u32", "from": {"time": "step"}},
            "before": {"type": "f32", "count": COLUMNS, "range": [0, 16], "from": {"storage": {"op": "march", "output": "sum", "step": "previous"}}},
        }),
        steps,
        json!({
            "row": {"texture": {"format": "rgba16float", "size": [COLUMNS, ROWS]}},
            "sum": {"storage": {"type": "f32", "count": COLUMNS}, "carry": {"every": 60, "budget": 65536}},
        }),
        COLUMNS,
    );
    item["params"]["stepped"] = json!({"rate": TICKS_A_SECOND * STEPS_A_TICK});
    item
}

fn show() -> Value {
    let steps = json!({
        "tile": step("compose@1", json!({"x": "gx", "y": "gy"})),
        "texel": step("load@1", json!({"tex": "row", "ixy": "tile"})),
        "held": step("clamp@1", json!({"x": "texel", "lo": 0, "hi": 16})),
        "stored": step("split@1", json!({"x": "held", "pick": "x"})),
        "carried": step("read@1", json!({"buf": "sum", "i": "gx"})),
        "more": step("compose@1", json!({"x": "stored", "y": "carried", "z": 0, "w": 0})),
        "out": step("add@1", json!({"a": "c", "b": "more"})),
    });
    pass(
        "Adds the stepped row to the frame's red and the carried sum to its green.",
        "a2",
        json!({
            "src": frame_color(), "sum": storage_of("march", "sum", COLUMNS),
            "row": {"type": "texture", "from": {"texture": {"op": "march", "output": "row"}}},
        }),
        joined(&[tile_steps(), steps]),
    )
}

fn shown(tick: u32, [x, y]: [u32; 2]) -> [f64; 4] {
    let (k, column, row) = (tick * STEPS_A_TICK, x / TILE, y / TILE);
    let stored = if row == k % ROWS { column + k + 1 } else { 0 };
    [
        f64::from(stored) / 64.0,
        f64::from(k * (k + 1) / 2) / 64.0,
        0.0,
        0.0,
    ]
}

fn ring() -> Value {
    let body = json!({
        "bpx": step("pixel@1", json!({})),
        "bt": step("mul@1", json!({"a": "t", "b": TICKS_A_SECOND})),
        "bo": step("add@1", json!({"a": "bt", "b": 0.5})),
        "bn": step("floor@1", json!({"x": "bo"})),
        "bk": step("convert@1", json!({"x": "k", "to": "f32"})),
        "b1": step("add@1", json!({"a": "bk", "b": 1})),
        "bs": step("add@1", json!({"a": "b1", "b": "bn"})),
        "bv": step("div@1", json!({"a": "bs", "b": 64})),
        "bv4": step("compose@1", json!({"x": "bv", "y": "bv", "z": "bv", "w": 0})),
        "bp": step("load@1", json!({"tex": "prev", "ixy": "bpx"})),
        "bc": step("clamp@1", json!({"x": "bp", "lo": 0, "hi": 16})),
        "bd": step("mul@1", json!({"a": "bc", "b": 2})),
        "res": step("add@1", json!({"a": "bd", "b": "bv4"})),
    });
    let steps = json!({
        "px": step("pixel@1", json!({})),
        "c": step("load@1", json!({"tex": "src", "ixy": "px"})),
        "runs": step("iterate@1", json!({
            "count": 4, "index": "k", "ping_pong": {"format": "rgba16float", "resolution": "full"},
            "body": {"steps": body, "outputs": {"color": "res"}}})),
        "texel": step("load@1", json!({"tex": "runs", "ixy": "px"})),
        "held": step("clamp@1", json!({"x": "texel", "lo": 0, "hi": 16})),
        "out": step("add@1", json!({"a": "c", "b": "held"})),
    });
    pass(
        "Adds four runs, each twice the last one plus its own number and the tick.",
        "a3",
        json!({"src": frame_color(), "t": {"type": "f32", "from": "time"}}),
        steps,
    )
}

fn rung(tick: u32, _: [u32; 2]) -> [f64; 4] {
    let v = (0..4).fold(0.0, |v, k| 2.0 * v + f64::from(k + 1 + tick) / 64.0);
    [v, v, v, 0.0]
}

fn wash() -> Value {
    let steps = json!({
        "uv": step("screen_uv@1", json!({})),
        "c": step("sample@1", json!({"tex": "src", "uv": "uv", "lod": 0})),
        "n1": step("add@1", json!({"a": "n", "b": 1})),
        "v": step("div@1", json!({"a": "n1", "b": 64})),
        "more": step("compose@1", json!({"x": "v", "y": "v", "z": "v", "w": 0})),
        "out": step("add@1", json!({"a": "c", "b": "more"})),
    });
    pass(
        "Adds the tick to the frame's color, drawn at half its size and returned to it.",
        "a0",
        json!({"src": frame_color(), "t": {"type": "f32", "from": "time"}}),
        joined(&[tick_steps(), steps]),
    )
}

fn washed(tick: u32, _: [u32; 2]) -> [f64; 4] {
    let v = f64::from(tick + 1) / 64.0;
    [v, v, v, 0.0]
}

pub const HALF_SIZE: &str = "wash";

pub fn chains() -> Vec<Chain> {
    let one = |name, items, jobs, declares| Chain {
        name,
        items,
        strokes: false,
        jobs,
        declares,
    };
    let tallies = || vec![("tally_a", tally()), ("tally_b", tally()), ("lay", lay())];
    let stepped = || vec![("march", march()), ("show", show())];
    let mut chains = vec![
        Chain {
            strokes: true,
            ..one("strokes", Vec::new(), &[STROKES], Declares::Dabs)
        },
        one(
            "sparks",
            shipped_sparks(),
            &[SPARKS],
            Declares::Dot(oldest_falling),
        ),
        one(
            "closed-form kernel",
            closed_form(),
            &[SPARKS],
            Declares::Dot(thrown),
        ),
        one(
            "document compute operators",
            tallies(),
            &["op.tally_a", "op.tally_b", "op.lay"],
            Declares::Color(laid),
        ),
        one(
            "document stepped operator",
            stepped(),
            &["op.march", "op.show"],
            Declares::Color(shown),
        ),
        one(
            "document iterated operator",
            vec![("ring", ring())],
            &["op.ring"],
            Declares::Color(rung),
        ),
        one(
            "document half-size operator",
            vec![(HALF_SIZE, wash())],
            &["op.wash"],
            Declares::Color(washed),
        ),
    ];
    let every = chains.iter().flat_map(|c| c.items.clone()).collect();
    chains.push(Chain {
        strokes: true,
        ..one("every pass together", every, &[], Declares::Hash)
    });
    chains
}

pub fn document(chain: &Chain) -> Value {
    let camera = json!({"kind": "camera@1", "params": {"projection": "perspective",
        "position": [0, 3, 8], "target": [0, 0, 0], "fov": 60, "near": 0.1, "far": 500}});
    let items: Map<String, Value> = std::iter::once(("cam", camera))
        .chain(chain.items.iter().cloned())
        .enumerate()
        .map(|(k, (id, mut item))| {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["order"] = json!(format!("a{k:03}"));
            item["layer"] = json!("main");
            (id.to_string(), item)
        })
        .collect();
    json!({"format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam", "seed": DOC_SEED,
        "transport": {"span": "2s"},
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}}, "items": items})
}
