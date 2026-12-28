use std::collections::BTreeSet;

use deep_canvas::registry::Frame;
use serde_json::{json, Value};

pub const SEED: u64 = 3227;
pub const HIT_MIN: f64 = 0.8;
pub const FALSE_MAX: f64 = 0.1;
pub const AGREE_MIN: f64 = 0.9;
pub const TONE: [&str; 4] = [
    "exposure_tone",
    "color_cast",
    "crushed_shadows",
    "clipped_highlights",
];
pub const PLANTED_ON: [&str; 8] = [
    "exposure_tone",
    "color_cast",
    "crushed_shadows",
    "clipped_highlights",
    "missing_item",
    "extra_item",
    "wrong_material",
    "framing",
];

const SLOTS: [[f64; 2]; 8] = [
    [-1.8, -0.8],
    [-0.6, -0.8],
    [0.6, -0.8],
    [1.8, -0.8],
    [-1.8, 0.6],
    [-0.6, 0.6],
    [0.6, 0.6],
    [1.8, 0.6],
];
const SPOT_LM: f64 = 160.0;
const MATERIALS: [(&str, [f64; 3]); 8] = [
    ("red", [0.6, 0.1, 0.08]),
    ("green", [0.12, 0.45, 0.15]),
    ("blue", [0.1, 0.2, 0.6]),
    ("yellow", [0.7, 0.55, 0.1]),
    ("grey", [0.3, 0.3, 0.3]),
    ("white", [0.75, 0.75, 0.72]),
    ("wood", [0.35, 0.2, 0.1]),
    ("slate", [0.08, 0.09, 0.1]),
];
const SHAPES: [(&str, [f64; 3]); 3] = [
    ("mark.box@1", [0.6, 0.6, 0.6]),
    ("mark.sphere@1", [0.6, 0.6, 0.6]),
    ("mark.cylinder@1", [0.5, 0.8, 0.5]),
];

#[derive(Clone, Debug, PartialEq)]
pub struct Pair {
    pub id: String,
    pub category: &'static str,
    pub frame: usize,
    pub item: String,
    pub patch: Value,
}

struct Placed {
    slot: usize,
    shape: usize,
    material: usize,
}

fn placed(slot: usize, shape: usize, material: usize) -> Placed {
    Placed {
        slot,
        shape,
        material,
    }
}

fn scene_items(k: usize) -> Vec<Placed> {
    if k >= 6 {
        let twin = (k % 3, [4, 0, 6, 1][k - 6]);
        let mut row: Vec<Placed> = (0..4).map(|s| placed(s, twin.0, twin.1)).collect();
        row.push(placed(4 + (k % 2), (k + 1) % 3, (k + 2) % 8));
        row.push(placed(7 - (k % 2), (k + 2) % 3, (k + 5) % 8));
        return row;
    }
    let count = 4 + k % 3;
    (0..count)
        .map(|j| {
            let slot = (j * 3 + k) % 8;
            placed(slot, (j + k) % 3, (j * 5 + k * 3) % 8)
        })
        .collect()
}

pub fn frame_id(k: usize) -> String {
    format!("01JKREV1EWK1T0000000000F{k:02}")
}

fn solid(id: &str, p: &Placed, order: usize) -> Value {
    let (kind, size) = SHAPES[p.shape];
    let [x, z] = SLOTS[p.slot];
    json!({"id": id, "kind": kind, "name": id, "layer": "kit", "order": format!("c{order:02}"),
        "material": MATERIALS[p.material].0, "params": {"size": size}, "at": {"pos": [x, size[1] / 2.0, z]}})
}

pub fn spot_of(slot: usize) -> String {
    format!("spot{slot}")
}

pub fn frame(k: usize) -> Value {
    let mut items = serde_json::Map::new();
    let mut put = |v: Value| {
        items.insert(v["id"].as_str().unwrap_or_default().to_string(), v);
    };
    put(
        json!({"id": "cam", "kind": "camera@1", "name": "cam", "layer": "kit", "order": "a0",
        "params": {"projection": "perspective", "position": [0, 3.2, 5.2], "target": [0, 0.3, 0], "fov": 50}}),
    );
    put(
        json!({"id": "sun", "kind": "light.sun@1", "name": "sun", "layer": "kit", "order": "a1",
        "params": {"illuminance": 0.1 * std::f64::consts::PI, "shadow": false}, "at": {"rot": [-60, 20, 0]}}),
    );
    for (m, (name, color)) in MATERIALS.iter().enumerate() {
        put(
            json!({"id": name, "kind": "material@1", "name": name, "layer": "kit", "order": format!("b{m}"),
            "params": {"base_color": color, "roughness": 0.6, "metallic": 0}}),
        );
    }
    put(
        json!({"id": "floor", "kind": "mark.box@1", "name": "floor", "layer": "kit", "order": "c00",
        "material": "grey", "params": {"size": [7, 0.05, 5]}, "at": {"pos": [0, -0.025, 0]}}),
    );
    for (slot, [x, z]) in SLOTS.iter().enumerate() {
        let id = spot_of(slot);
        put(
            json!({"id": id, "kind": "light.spot@1", "name": id, "layer": "kit", "order": format!("d{slot}"),
            "params": {"power": SPOT_LM, "inner": 10, "outer": 18, "range": 5, "shadow": false},
            "at": {"pos": [x, 2.6, z], "rot": [-90, 0, 0]}}),
        );
    }
    for (j, p) in scene_items(k).iter().enumerate() {
        put(solid(&item_id(k, j), p, j + 1));
    }
    json!({"format": 1, "id": frame_id(k), "profile": "figure", "title": format!("Kit frame {k}"),
        "description": "A floor of solids, each under its own spot", "size": [320, 240], "camera": "cam",
        "requires": {"modules": {"scene3d": "^1", "loop": "^1"}},
        "layers": {"kit": {"writer": "kit", "title": "Kit", "order": "a0"}}, "items": items})
}

fn item_id(k: usize, j: usize) -> String {
    format!("f{k}i{j}")
}

pub const FRAMES: usize = 10;

fn patch_of(k: usize, n: usize, reason: &str, ops: Value) -> Value {
    json!({"patch": format!("01JKREV1EWK1T0000000000P{n:02}"), "doc": frame_id(k), "base": 0,
        "reason": reason, "ops": ops})
}

fn spot_power(slot: usize, power: f64) -> Value {
    let id = spot_of(slot);
    json!([{"op": "set", "id": id, "path": format!("items/{id}/params/power"), "value": power}])
}

fn planted(category: &'static str, j: usize, n: usize) -> Pair {
    let k = match category {
        "missing_item" | "extra_item" | "wrong_material" if j >= 4 => 6 + (j - 4) * 2 + n % 2,
        _ => (j + n) % FRAMES,
    };
    let items = scene_items(k);
    let pick = match category {
        "missing_item" | "wrong_material" if k >= 6 => j % 4,
        _ => (j + n) % items.len(),
    };
    let p = &items[pick];
    let mut item = item_id(k, pick);
    let ops = match category {
        "exposure_tone" => spot_power(p.slot, SPOT_LM * 6.0),
        "clipped_highlights" => spot_power(p.slot, SPOT_LM * 40.0),
        "crushed_shadows" => spot_power(p.slot, SPOT_LM * 0.01),
        "color_cast" => {
            let id = spot_of(p.slot);
            json!([{"op": "set", "id": id, "path": format!("items/{id}/params/color"), "value": [1.0, 0.3, 0.05]}])
        }
        "missing_item" => json!([{"op": "delete", "id": item}]),
        "wrong_material" => {
            let other = MATERIALS[(p.material + 3 + j % 5) % 8].0;
            json!([{"op": "set", "id": item, "path": format!("items/{item}/material"), "value": other}])
        }
        "framing" => {
            let [x, z] = SLOTS[p.slot];
            let edge = x.signum() * if z > 0.0 { 3.4 } else { 4.1 };
            let y = SHAPES[p.shape].1[1] / 2.0;
            json!([{"op": "set", "id": item, "path": format!("items/{item}/at/pos"), "value": [edge, y, z]}])
        }
        _ => {
            let used: BTreeSet<usize> = items.iter().map(|p| p.slot).collect();
            let slot = (0..8).find(|s| !used.contains(s)).unwrap_or(7);
            let added = if k >= 6 {
                placed(slot, items[0].shape, items[0].material)
            } else {
                placed(slot, (j + 1) % 3, (j * 3 + 2) % 8)
            };
            item = format!("f{k}x{j}");
            json!([{"op": "create", "item": solid(&item, &added, 20)}])
        }
    };
    Pair {
        id: format!("{category}.{j}"),
        category,
        frame: k,
        item,
        patch: patch_of(k, n * 6 + j, &format!("plant {category} on one item"), ops),
    }
}

pub fn pairs() -> Vec<Pair> {
    PLANTED_ON
        .iter()
        .enumerate()
        .flat_map(|(n, c)| (0..6).map(move |j| planted(c, j, n)))
        .collect()
}

pub fn pair_json(p: &Pair) -> Value {
    json!({"id": p.id, "category": p.category, "frame": p.frame, "item": p.item, "patch": p.patch})
}

pub fn kit() -> Value {
    json!({"seed": SEED, "frames": (0..FRAMES).map(frame).collect::<Vec<_>>(),
        "pairs": pairs().iter().map(pair_json).collect::<Vec<_>>()})
}

pub fn hash(kit: &Value) -> String {
    deep_canvas::canon::sha256_hex(kit.to_string().as_bytes())
}

pub fn strays(pair: &Value, frame: &Value) -> Vec<String> {
    let item = pair["item"].as_str().unwrap_or_default();
    let tone = TONE.contains(&pair["category"].as_str().unwrap_or_default());
    let is_light = |id: &str| {
        frame["items"][id]["kind"]
            .as_str()
            .is_some_and(|k| k.starts_with("light."))
    };
    let mut light_taken = false;
    let mut out = Vec::new();
    for id in deep_canvas::document::touched_in(&pair["patch"], frame, false) {
        if id == item {
            continue;
        }
        if tone && !light_taken && is_light(&id) {
            light_taken = true;
            continue;
        }
        out.push(id);
    }
    out
}

pub fn region(frame: &Frame, id: &str) -> Vec<bool> {
    let of: BTreeSet<u32> = frame
        .picks
        .iter()
        .filter(|(_, p)| crate::scene::is_of(p, id))
        .map(|(k, _)| *k)
        .collect();
    frame.ids.iter().map(|k| of.contains(k)).collect()
}

pub fn order(n: usize, seed: u64) -> Vec<usize> {
    let mut state = seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1;
    let mut next = || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        state
    };
    let mut out: Vec<usize> = (0..n).collect();
    for i in (1..n).rev() {
        out.swap(i, (next() % (i as u64 + 1)) as usize);
    }
    out
}

pub type Seen = BTreeSet<(String, String)>;

fn share(count: usize, of: usize) -> f64 {
    if of == 0 {
        0.0
    } else {
        count as f64 / of as f64
    }
}

pub fn table(plants: &[Option<(String, String)>], first: &[Seen], second: &[Seen]) -> Value {
    let mut out = serde_json::Map::new();
    for c in PLANTED_ON {
        let under = |s: &Seen| -> Seen { s.iter().filter(|(k, _)| k == c).cloned().collect() };
        let showings = [first, second];
        let mut planted = 0;
        let mut hits = 0;
        let mut clean = 0;
        let mut falses = 0;
        for (f, plant) in plants.iter().enumerate() {
            for shown in showings {
                let seen = under(&shown[f]);
                match plant {
                    Some((pc, item)) if pc == c => {
                        planted += 1;
                        hits += usize::from(seen.iter().any(|(_, i)| i == item));
                    }
                    None => {
                        clean += 1;
                        falses += usize::from(!seen.is_empty());
                    }
                    Some(_) => {}
                }
            }
        }
        let agreed = (0..plants.len())
            .filter(|&f| under(&first[f]) == under(&second[f]))
            .count();
        let (hit, wrong, agree) = (
            share(hits, planted),
            share(falses, clean),
            share(agreed, plants.len()),
        );
        let failed: Vec<&str> = [
            ("hit", hit < HIT_MIN),
            ("false", wrong > FALSE_MAX),
            ("agree", agree < AGREE_MIN),
        ]
        .into_iter()
        .filter_map(|(name, low)| low.then_some(name))
        .collect();
        out.insert(
            c.to_string(),
            json!({"hit": hit, "false": wrong, "agree": agree, "read": failed.is_empty(), "failed": failed}),
        );
    }
    Value::Object(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_category_but_other_has_six_pairs_over_ten_clean_frames() {
        let all = pairs();
        for c in PLANTED_ON {
            assert_eq!(all.iter().filter(|p| p.category == c).count(), 6, "{c}");
        }
        let used: BTreeSet<usize> = all.iter().map(|p| p.frame).collect();
        assert_eq!(used, (0..FRAMES).collect());
    }

    #[test]
    fn each_patch_touches_its_planted_item_or_its_light_alone() {
        for p in pairs() {
            assert_eq!(
                strays(&pair_json(&p), &frame(p.frame)),
                Vec::<String>::new(),
                "{}",
                p.id
            );
        }
    }

    #[test]
    fn a_patch_that_touches_another_item_is_named_a_stray() {
        let p = pairs()[0].clone();
        let mut pair = pair_json(&p);
        pair["patch"]["ops"]
            .as_array_mut()
            .expect("ops")
            .push(json!({"op": "delete", "id": "floor"}));
        assert_eq!(strays(&pair, &frame(p.frame)), ["floor"]);
    }

    #[test]
    fn hard_pairs_plant_on_one_of_four_alike_for_items_and_materials() {
        for c in ["missing_item", "extra_item", "wrong_material"] {
            let hard = pairs()
                .into_iter()
                .filter(|p| p.category == c && p.frame >= 6)
                .count();
            assert!(hard >= 2, "{c}: {hard}");
        }
    }

    #[test]
    fn the_order_is_a_permutation_drawn_from_the_seed() {
        let a = order(58, SEED);
        let mut sorted = a.clone();
        sorted.sort_unstable();
        assert_eq!(sorted, (0..58).collect::<Vec<_>>());
        assert_eq!(a, order(58, SEED));
        assert_ne!(a, order(58, SEED + 1));
    }

    fn seen(list: &[(&str, &str)]) -> Seen {
        list.iter()
            .map(|(c, i)| (c.to_string(), i.to_string()))
            .collect()
    }

    #[test]
    fn the_table_reads_hits_false_reports_and_agreement_per_category() {
        let mut plants: Vec<Option<(String, String)>> = vec![None; 10];
        plants.push(Some(("extra_item".into(), "x".into())));
        let mut first = vec![Seen::new(); 11];
        first[0] = seen(&[("extra_item", "a")]);
        first[1] = seen(&[("extra_item", "b")]);
        first[10] = seen(&[("extra_item", "x")]);
        let second = first.clone();
        let t = table(&plants, &first, &second);
        assert_eq!(t["extra_item"]["hit"], 1.0);
        assert_eq!(t["extra_item"]["false"], 0.2);
        assert_eq!(t["extra_item"]["agree"], 1.0);
        assert_eq!(t["extra_item"]["read"], false);
        assert_eq!(t["extra_item"]["failed"], json!(["false"]));
        let mut moved = second.clone();
        moved[3] = seen(&[("framing", "c")]);
        assert_eq!(
            table(&plants, &first, &moved)["framing"]["agree"],
            10.0 / 11.0
        );
    }
}
