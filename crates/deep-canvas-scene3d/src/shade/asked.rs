use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::{
    casters, footprint, lit, unit_box, Caster, Footprint, Lit, Plane, Planted, Refusal,
    MOST_OUTLINES, MOST_VERTICES,
};
use crate::geom::{scale, sub, unit, V3};
use crate::light::LightKind;
use crate::look::Look3;
use crate::scene::Scene;

pub const NAME: &str = "light.shade@1";
pub const REQUEST: usize = 64;
pub const RESULT: usize = 64 + 24 * MOST_VERTICES;
pub const MAX_PER_STEP: u32 = 1024;
pub const FUEL_LIT: i64 = 4_000;
pub const FUEL_FOOTPRINT: i64 = 200_000;
pub const MOST_FOOTPRINTS: u32 = 8;
pub const NONE: u32 = u32::MAX;
const LIT: u32 = 0;
const FOOTPRINT: u32 = 1;
const REFUSED: [&str; 5] = [
    "none",
    "crosses_light",
    "area_light",
    "not_a_caster",
    "too_large",
];

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Handles {
    pub items: Vec<String>,
    pub collections: Vec<String>,
}

impl Handles {
    pub fn of(doc: &Value) -> Handles {
        let ids = |key: &str| {
            let mut ids: Vec<String> = (doc.get(key).and_then(Value::as_object))
                .map(|m| m.keys().cloned().collect())
                .unwrap_or_default();
            ids.sort();
            ids
        };
        Handles {
            items: ids("items"),
            collections: ids("collections"),
        }
    }

    fn of_in(list: &[String], id: &str) -> u32 {
        list.binary_search_by(|x| x.as_str().cmp(id))
            .map_or(NONE, |i| i as u32)
    }

    pub fn item(&self, id: &str) -> u32 {
        Self::of_in(&self.items, id)
    }

    pub fn collection(&self, id: &str) -> u32 {
        Self::of_in(&self.collections, id)
    }

    pub fn to_json(&self) -> Value {
        let map = |list: &[String]| -> Value {
            let m: Map<String, Value> = (list.iter().enumerate())
                .map(|(i, id)| (id.clone(), json!(i)))
                .collect();
            Value::Object(m)
        };
        json!({"items": map(&self.items), "collections": map(&self.collections)})
    }
}

struct Asked {
    kind: u32,
    light: u32,
    caster: u32,
    point: V3,
    normal: V3,
}

fn u32_at(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes(b[at..at + 4].try_into().expect("4 bytes"))
}

fn v3_at(b: &[u8], at: usize) -> V3 {
    [0, 1, 2]
        .map(|i| f64::from_le_bytes(b[at + 8 * i..at + 8 * i + 8].try_into().expect("8 bytes")))
}

fn asked(r: &[u8]) -> Asked {
    Asked {
        kind: u32_at(r, 0),
        light: u32_at(r, 4),
        caster: u32_at(r, 8),
        point: v3_at(r, 16),
        normal: v3_at(r, 40),
    }
}

fn code(r: Refusal) -> u32 {
    match r {
        Refusal::CrossesLight => 1,
        Refusal::AreaLight => 2,
        Refusal::NotACaster => 3,
        Refusal::TooLarge(_) => 4,
    }
}

fn result(lit: bool, by: u32, refused: Option<(Refusal, u32)>, f: Option<&Footprint>) -> Vec<u8> {
    let mut out = vec![0u8; RESULT];
    let mut put = |at: usize, b: &[u8]| out[at..at + b.len()].copy_from_slice(b);
    put(0, &u32::from(lit).to_le_bytes());
    put(4, &by.to_le_bytes());
    if let Some((r, names)) = refused {
        put(8, &code(r).to_le_bytes());
        put(12, &names.to_le_bytes());
    }
    if let Some(f) = f {
        put(16, &f.area.to_le_bytes());
        let vertices: usize = f.outlines.iter().map(Vec::len).sum();
        put(24, &(vertices as u16).to_le_bytes());
        put(26, &(f.outlines.len() as u16).to_le_bytes());
        for (i, o) in f.outlines.iter().enumerate() {
            put(32 + 2 * i, &(o.len() as u16).to_le_bytes());
        }
        for (j, p) in f.outlines.iter().flatten().enumerate() {
            for (c, x) in p.iter().enumerate() {
                put(64 + 24 * j + 8 * c, &x.to_le_bytes());
            }
        }
    }
    out
}

fn answered(
    scene: &Scene,
    handles: &Handles,
    held: &mut Vec<(usize, Vec<Caster>)>,
    i: usize,
    a: &Asked,
    planted: Planted,
) -> Result<Vec<u8>, String> {
    let named = |h: u32| {
        (handles.items.get(h as usize))
            .ok_or_else(|| format!("request {i}: handle {h} names no item"))
    };
    let light_id = named(a.light)?;
    let li = (scene.lights.iter().position(|l| &l.id == light_id))
        .ok_or_else(|| format!("request {i}: {light_id} is not a light the scene draws"))?;
    let light = &scene.lights[li];
    let j = match held.iter().position(|(l, _)| *l == li) {
        Some(j) => j,
        None => {
            held.push((li, casters(scene, light)));
            held.len() - 1
        }
    };
    let list = &held[j].1;
    let names = |r: Refusal| match r {
        Refusal::AreaLight => a.light,
        Refusal::TooLarge(n) => n as u32,
        Refusal::CrossesLight => a.caster,
        Refusal::NotACaster => (light.casters.first()).map_or(NONE, |c| handles.collection(c)),
    };
    let refused = |r: Refusal| result(false, NONE, Some((r, names(r))), None);
    Ok(match a.kind {
        LIT => match lit(light, a.point, list, planted) {
            Ok(Lit::Lit) => result(true, NONE, None, None),
            Ok(Lit::Unreached) => result(false, NONE, None, None),
            Ok(Lit::By(c)) => result(false, handles.item(&list[c].id), None, None),
            Err(r) => refused(r),
        },
        FOOTPRINT => {
            let caster_id = named(a.caster)?;
            let plane = Plane {
                point: a.point,
                normal: a.normal,
            };
            match (light.kind, list.iter().find(|c| &c.id == caster_id)) {
                (LightKind::Area, _) => refused(Refusal::AreaLight),
                (_, None) => refused(Refusal::NotACaster),
                (_, Some(c)) => match footprint(light, c, &plane, planted) {
                    Ok(f) => result(false, NONE, None, Some(&f)),
                    Err(r) => refused(r),
                },
            }
        }
        k => {
            return Err(format!(
                "request {i}: kind {k} is neither lit (0) nor footprint (1)"
            ))
        }
    })
}

pub fn answer(
    scene: &Scene,
    handles: &Handles,
    requests: &[u8],
    planted: Planted,
) -> Result<Vec<u8>, String> {
    let mut held = Vec::new();
    let mut out = Vec::with_capacity(requests.len() / REQUEST * RESULT);
    for (i, r) in requests.as_chunks::<REQUEST>().0.iter().enumerate() {
        out.extend(answered(scene, handles, &mut held, i, &asked(r), planted)?);
    }
    Ok(out)
}

const LONGEST_NAME: usize = 64;

pub fn colorless(doc: &Value) -> Look3 {
    fn names(v: &Value, out: &mut BTreeMap<String, [u8; 3]>) {
        match v {
            Value::String(s) if s.len() <= LONGEST_NAME => {
                out.insert(s.clone(), [128; 3]);
            }
            Value::Array(a) => a.iter().for_each(|v| names(v, out)),
            Value::Object(o) => o.values().for_each(|v| names(v, out)),
            _ => {}
        }
    }
    let mut out: BTreeMap<String, [u8; 3]> = ["ground", "ink", "muted", "accent", "health"]
        .map(|r| (r.to_string(), [128; 3]))
        .into();
    names(&doc["items"], &mut out);
    Look3::from_roles(out)
}

fn rounded(x: f64) -> f64 {
    (x * 1e9).round() / 1e9
}

fn hull(mut points: Vec<[f64; 2]>) -> Vec<[f64; 2]> {
    points.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
    points.dedup();
    let turn = |o: [f64; 2], a: [f64; 2], b: [f64; 2]| {
        (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    };
    let mut chain: Vec<[f64; 2]> = Vec::new();
    for pass in [points.clone(), points.iter().rev().copied().collect()] {
        let start = chain.len();
        for p in pass {
            while chain.len() >= start + 2
                && turn(chain[chain.len() - 2], chain[chain.len() - 1], p) <= 0.0
            {
                chain.pop();
            }
            chain.push(p);
        }
        chain.pop();
    }
    chain
}

fn shoelace(ring: &[[f64; 2]]) -> f64 {
    let n = ring.len();
    (0..n)
        .map(|i| ring[i][0] * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * ring[i][1])
        .sum::<f64>()
        / 2.0
}

fn slab(from: V3, toward: V3, lo: V3, hi: V3) -> bool {
    let (mut near, mut far) = (f64::MIN, f64::MAX);
    for k in 0..3 {
        if toward[k] == 0.0 {
            if from[k] < lo[k] || from[k] > hi[k] {
                return false;
            }
            continue;
        }
        let (a, b) = ((lo[k] - from[k]) / toward[k], (hi[k] - from[k]) / toward[k]);
        near = near.max(a.min(b));
        far = far.min(a.max(b));
    }
    near <= far && far > 0.0
}

fn fixture() -> Value {
    let rays = unit([1.0, -1.0, 0.0]);
    let axes = [[0.0, 0.0, 1.0], [1.0, 1.0, 0.0]].map(unit);
    let Some(sun) = crate::light::light(
        "sun45",
        "light.sun@1",
        &json!({}),
        [0.0; 3],
        rays,
        axes,
        1.0,
    ) else {
        return json!([]);
    };
    let (lo, hi) = ([0.0, 1.0, 0.0], [1.0, 2.0, 1.0]);
    let model = [
        [1.0, 0.0, 0.0, 0.5],
        [0.0, 1.0, 0.0, 1.5],
        [0.0, 0.0, 1.0, 0.5],
    ];
    let cube = Caster {
        id: "cube".into(),
        triangles: (unit_box().into_iter())
            .map(|t| t.map(|p| super::moved(&model, p)))
            .collect(),
    };
    let floor = Plane {
        point: [0.0; 3],
        normal: [0.0, 1.0, 0.0],
    };
    let shape = |outline: &[[f64; 2]]| {
        let (xs, zs) = (outline.iter().map(|p| p[0]), outline.iter().map(|p| p[1]));
        let span = |v: Vec<f64>| {
            json!([
                rounded(v.iter().copied().fold(f64::MAX, f64::min)),
                rounded(v.iter().copied().fold(f64::MIN, f64::max))
            ])
        };
        json!({"x": span(xs.collect()), "z": span(zs.collect()), "area": rounded(shoelace(outline).abs())})
    };
    let answer = footprint(&sun, &cube, &floor, Planted::default())
        .ok()
        .map_or(Value::Null, |f| {
            let flat: Vec<[f64; 2]> = f.outlines.iter().flatten().map(|p| [p[0], p[2]]).collect();
            let mut s = shape(&flat);
            s["area"] = json!(rounded(f.area));
            s
        });
    let corners = (0..8).map(|c| [0, 1, 2].map(|k| if c >> k & 1 == 1 { hi[k] } else { lo[k] }));
    let projected = corners.map(|p| {
        let s = p[1] / -rays[1];
        let q = sub(p, scale(rays, -s));
        [q[0], q[2]]
    });
    let check = shape(&hull(projected.collect()));
    let mut cases = vec![
        json!({"request": {"footprint": {"light": "sun45", "caster": "cube", "receiver": {"point": [0, 0, 0], "normal": [0, 1, 0]}}},
                                "step": 0, "answer": answer, "check": check}),
    ];
    for point in [[2.0, 0.0, 0.5], [3.2, 0.0, 0.5], [0.5, 0.0, 0.5]] {
        let answer = match lit(&sun, point, std::slice::from_ref(&cube), Planted::default()) {
            Ok(Lit::By(_)) => json!({"lit": false, "by": "cube"}),
            Ok(_) => json!({"lit": true, "by": null}),
            Err(r) => json!({"refused": r.code()}),
        };
        let check = match slab(point, scale(rays, -1.0), lo, hi) {
            true => json!({"lit": false, "by": "cube"}),
            false => json!({"lit": true, "by": null}),
        };
        cases.push(json!({"request": {"lit": {"light": "sun45", "point": point}}, "step": 0, "answer": answer, "check": check}));
    }
    json!(cases)
}

pub fn entry() -> Value {
    json!({"request": {"bytes": REQUEST, "kinds": {"lit": {"fuel_per_request": FUEL_LIT},
                                                   "footprint": {"fuel_per_request": FUEL_FOOTPRINT, "max_per_step": MOST_FOOTPRINTS}}},
           "result": {"bytes": RESULT, "outlines": MOST_OUTLINES, "vertices": MOST_VERTICES, "refused": REFUSED},
           "max_per_step": MAX_PER_STEP, "fuel_per_request": FUEL_LIT, "fixture": fixture()})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_entrys_fixture_answers_as_its_check() {
        let cases = entry()["fixture"].as_array().cloned().unwrap_or_default();
        assert_eq!(cases.len(), 4);
        for c in &cases {
            assert_eq!(c["answer"], c["check"], "{c}");
        }
        assert_eq!(
            cases[0]["answer"],
            json!({"x": [1.0, 3.0], "z": [0.0, 1.0], "area": 2.0})
        );
        assert_eq!(cases[1]["answer"], json!({"lit": false, "by": "cube"}));
    }

    #[test]
    fn a_result_lays_its_fields_where_the_layout_says() {
        let f = Footprint {
            outlines: vec![vec![
                [1.0, 0.0, 0.0],
                [3.0, 0.0, 0.0],
                [3.0, 0.0, 1.0],
                [1.0, 0.0, 1.0],
            ]],
            area: 2.0,
        };
        let b = result(false, NONE, None, Some(&f));
        assert_eq!(b.len(), 6208);
        assert_eq!(u32_at(&b, 4), NONE);
        assert_eq!(f64::from_le_bytes(b[16..24].try_into().unwrap()), 2.0);
        assert_eq!(u16::from_le_bytes([b[24], b[25]]), 4);
        assert_eq!(u16::from_le_bytes([b[26], b[27]]), 1);
        assert_eq!(u16::from_le_bytes([b[32], b[33]]), 4);
        assert_eq!(v3_at(&b, 64 + 24), [3.0, 0.0, 0.0]);
        let r = result(false, NONE, Some((Refusal::TooLarge(1025), 1025)), None);
        assert_eq!((u32_at(&r, 8), u32_at(&r, 12)), (4, 1025));
    }
}
