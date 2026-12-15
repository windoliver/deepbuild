use serde_json::{json, Map, Value};

use super::ImportedMaterial;
use crate::light::{map_slot, MapSlot, Wrap};

const UNMOVED: [[f64; 3]; 2] = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]];
const NS_PER_LOBE: f64 = 0.05;
const LEAST_Z2: f64 = 1e-4;
const UV_REACH: f64 = 65536.0;

struct Steps(Map<String, Value>);

impl Steps {
    fn add(&mut self, id: String, op: &str, args: Value) -> String {
        self.0.insert(id.clone(), json!({"op": op, "args": args}));
        id
    }

    fn lane(&mut self, o: &str, of: &str, pick: &str) -> String {
        self.add(
            format!("{o}_{pick}_of_{of}"),
            "split@1",
            json!({"x": of, "pick": pick}),
        )
    }
}

pub fn lobe_operator(m: &ImportedMaterial) -> Option<Value> {
    let mut steps = Steps(Map::new());
    let mut inputs = Map::new();
    let mut outputs = Map::new();
    for lobe in &m.lobes {
        let Ok(slot) = map_slot(&lobe.map, lobe.output) else {
            continue;
        };
        let o = lobe.output;
        inputs.insert(
            o.into(),
            json!({"type": "texture", "from": {"texture": slot.sha}}),
        );
        let texel = sampled(&mut steps, o, &slot);
        let value = written(&mut steps, o, &texel, &m.params, &lobe.map);
        outputs.insert(o.into(), json!(value));
    }
    (!outputs.is_empty()).then(|| {
        let cost = NS_PER_LOBE * outputs.len() as f64;
        json!({"kind": "gpu.material@1", "params": {
            "about": "An imported glTF material's lobe textures, each sampled as its map reads it and written to its lobe output.",
            "inputs": inputs, "steps": steps.0, "outputs": outputs, "cost": {"ns_per_px": cost}}})
    })
}

fn sampled(s: &mut Steps, o: &str, slot: &MapSlot) -> String {
    let raw = s.add("uv0".into(), "uv0@1", json!({}));
    let uv = s.add(
        "uv".into(),
        "clamp@1",
        json!({"x": raw, "lo": -UV_REACH, "hi": UV_REACH}),
    );
    let t = slot.transform;
    let at = match t == UNMOVED {
        true => uv,
        false => {
            let column = |k: usize| json!({"value": [t[0][k], t[1][k]], "type": "vec2"});
            let along_u = s.add(format!("{o}_along_u"), "const@1", column(0));
            let along_v = s.add(format!("{o}_along_v"), "const@1", column(1));
            let offset = s.add(format!("{o}_offset"), "const@1", column(2));
            let u = s.add("u".into(), "split@1", json!({"x": uv, "pick": "x"}));
            let v = s.add("v".into(), "split@1", json!({"x": uv, "pick": "y"}));
            let su = s.add(format!("{o}_su"), "mul@1", json!({"a": along_u, "b": u}));
            let sv = s.add(format!("{o}_sv"), "mul@1", json!({"a": along_v, "b": v}));
            let both = s.add(format!("{o}_suv"), "add@1", json!({"a": su, "b": sv}));
            s.add(format!("{o}_uv"), "add@1", json!({"a": both, "b": offset}))
        }
    };
    let wrapped = wrapped(s, o, &at, slot.wrap);
    let dx = s.add(format!("{o}_dx"), "ddx@1", json!({"x": at}));
    let dy = s.add(format!("{o}_dy"), "ddy@1", json!({"x": at}));
    s.add(
        format!("{o}_texel"),
        "sample_grad@1",
        json!({"tex": o, "uv": wrapped, "dx": dx, "dy": dy}),
    )
}

fn wrapped(s: &mut Steps, o: &str, at: &str, wrap: [Wrap; 2]) -> String {
    if wrap == [Wrap::Clamp; 2] {
        return at.into();
    }
    let mut axis = |k: usize, lane: &str| -> String {
        let x = s.lane(o, at, lane);
        let id = |step: &str| format!("{o}_{lane}_{step}");
        match wrap[k] {
            Wrap::Clamp => x,
            Wrap::Repeat => s.add(id("repeated"), "fract@1", json!({"x": x})),
            Wrap::Mirror => {
                let half = s.add(id("half"), "mul@1", json!({"a": x, "b": 0.5}));
                let cycle = s.add(id("cycle"), "fract@1", json!({"x": half}));
                let span = s.add(id("span"), "mul@1", json!({"a": cycle, "b": 2.0}));
                let centred = s.add(id("centred"), "sub@1", json!({"a": span, "b": 1.0}));
                let folded = s.add(id("folded"), "abs@1", json!({"x": centred}));
                s.add(id("mirrored"), "sub@1", json!({"a": 1.0, "b": folded}))
            }
        }
    };
    let u = axis(0, "x");
    let v = axis(1, "y");
    s.add(format!("{o}_wrapped"), "compose@1", json!({"x": u, "y": v}))
}

fn written(s: &mut Steps, o: &str, texel: &str, p: &Value, map: &Value) -> String {
    let num = |at: &str, d: f64| p.pointer(at).and_then(Value::as_f64).unwrap_or(d);
    let id = |step: &str| format!("{o}_{step}");
    match o {
        "sheen_color" | "specular_color" => {
            let at = if o == "sheen_color" {
                "/sheen/color"
            } else {
                "/specular_color"
            };
            let factor = p.pointer(at).cloned().unwrap_or(json!([1.0, 1.0, 1.0]));
            let rgb = s.lane(o, texel, "xyz");
            let f = s.add(
                id("factor"),
                "const@1",
                json!({"value": factor, "type": "vec3"}),
            );
            s.add(id("value"), "mul@1", json!({"a": rgb, "b": f}))
        }
        "coat_normal" => {
            let scale = map.get("scale").and_then(Value::as_f64).unwrap_or(1.0);
            let xy = s.lane(o, texel, "xy");
            let twice = s.add(id("twice"), "mul@1", json!({"a": xy, "b": 2.0}));
            let n = s.add(id("signed"), "sub@1", json!({"a": twice, "b": 1.0}));
            let d = s.add(id("length2"), "dot@1", json!({"a": n, "b": n}));
            let rest = s.add(id("rest"), "sub@1", json!({"a": 1.0, "b": d}));
            let kept = s.add(id("kept"), "max@1", json!({"a": rest, "b": LEAST_Z2}));
            let z = s.add(id("z"), "sqrt@1", json!({"x": kept}));
            let scaled = s.add(id("scaled"), "mul@1", json!({"a": n, "b": scale}));
            let x = s.lane(o, &scaled, "x");
            let y = s.lane(o, &scaled, "y");
            let c = s.add(id("bent"), "compose@1", json!({"x": x, "y": y, "z": z}));
            s.add(id("value"), "normalize@1", json!({"x": c}))
        }
        "anisotropy" => {
            let lane = |s: &mut Steps, pick: &str| {
                let c = s.lane(o, texel, pick);
                let twice = s.add(
                    id(&format!("{pick}_twice")),
                    "mul@1",
                    json!({"a": c, "b": 2.0}),
                );
                s.add(
                    id(&format!("{pick}_signed")),
                    "sub@1",
                    json!({"a": twice, "b": 1.0}),
                )
            };
            let dx = lane(s, "x");
            let dy = lane(s, "y");
            let b = s.lane(o, texel, "z");
            let turn = s.add(id("turn"), "atan2@1", json!({"y": dy, "x": dx}));
            let deg = s.add(
                id("deg"),
                "mul@1",
                json!({"a": turn, "b": 180.0 / std::f64::consts::PI}),
            );
            let rotation = s.add(
                id("rotation"),
                "add@1",
                json!({"a": deg, "b": num("/anisotropy/rotation", 0.0)}),
            );
            let strength = s.add(
                id("strength"),
                "mul@1",
                json!({"a": b, "b": num("/anisotropy/strength", 0.0)}),
            );
            s.add(
                id("value"),
                "compose@1",
                json!({"x": strength, "y": rotation}),
            )
        }
        "iridescence_thickness" => {
            let least = map.get("minimum").and_then(Value::as_f64).unwrap_or(100.0);
            let most = num("/iridescence/thickness", 400.0);
            let r = s.lane(o, texel, "x");
            let part = s.add(id("part"), "mul@1", json!({"a": r, "b": most - least}));
            s.add(id("value"), "add@1", json!({"a": part, "b": least}))
        }
        _ => {
            let r = s.lane(o, texel, "x");
            s.add(
                id("value"),
                "mul@1",
                json!({"a": r, "b": num(factor(o), 0.0)}),
            )
        }
    }
}

fn factor(output: &str) -> &'static str {
    match output {
        "coat" => "/coat",
        "coat_roughness" => "/coat_roughness",
        "sheen_roughness" => "/sheen/roughness",
        "transmission" => "/transmission",
        "thickness" => "/absorption/thickness",
        "iridescence" => "/iridescence/weight",
        "specular_level" => "/specular_level",
        "diffuse_roughness" => "/diffuse_roughness",
        _ => "/translucency/amount",
    }
}
