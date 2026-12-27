use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::ops;
use deep_canvas::registry::Registrar;
use serde_json::{json, Value};

use crate::animation::{AGREE, CONTACTS, LOOP};
use crate::fixtures::named;
use crate::limits::KIND as LIMITS;

const HIPS: [f32; 3] = [0.0, 0.9, 0.0];
const FOOT_HEIGHT: f32 = 0.01;

struct Glb {
    bin: Vec<u8>,
    views: Vec<Value>,
    accessors: Vec<Value>,
}

impl Glb {
    fn accessor(&mut self, bytes: Vec<u8>, kind: &str, component: u32, count: usize) -> usize {
        self.views
            .push(json!({"buffer": 0, "byteOffset": self.bin.len(), "byteLength": bytes.len()}));
        self.bin.extend(bytes);
        self.accessors.push(
            json!({"bufferView": self.views.len() - 1, "componentType": component,
            "count": count, "type": kind}),
        );
        self.accessors.len() - 1
    }

    fn floats(&mut self, rows: &[&[f32]], kind: &str) -> usize {
        let bytes = rows
            .iter()
            .flat_map(|r| r.iter())
            .flat_map(|f| f.to_le_bytes())
            .collect();
        self.accessor(bytes, kind, 5126, rows.len())
    }

    fn bounded(&mut self, rows: &[&[f32]], kind: &str) -> usize {
        let a = self.floats(rows, kind);
        let width = rows[0].len();
        let fold = |pick: fn(f32, f32) -> f32| -> Vec<f32> {
            (0..width)
                .map(|k| rows.iter().map(|r| r[k]).reduce(pick).unwrap_or(0.0))
                .collect()
        };
        self.accessors[a]["min"] = json!(fold(f32::min));
        self.accessors[a]["max"] = json!(fold(f32::max));
        a
    }
}

fn translate(t: [f32; 3]) -> [f32; 16] {
    let mut m = [0.0; 16];
    for k in [0, 5, 10, 15] {
        m[k] = 1.0;
    }
    m[12..15].copy_from_slice(&t);
    m
}

pub(crate) fn rig(end: [f32; 4]) -> Vec<u8> {
    let mut g = Glb {
        bin: Vec::new(),
        views: Vec::new(),
        accessors: Vec::new(),
    };
    let position = g.bounded(
        &[&[-0.1, 0.0, 0.0], &[0.1, 0.0, 0.0], &[0.0, 0.5, 0.0]],
        "VEC3",
    );
    let up: &[f32] = &[0.0, 0.0, 1.0];
    let normal = g.floats(&[up; 3], "VEC3");
    let joints = g.accessor(vec![0; 12], "VEC4", 5121, 3);
    let whole: &[f32] = &[1.0, 0.0, 0.0, 0.0];
    let weights = g.floats(&[whole; 3], "VEC4");
    let indices = g.accessor(
        [0u32, 1, 2].iter().flat_map(|i| i.to_le_bytes()).collect(),
        "SCALAR",
        5125,
        3,
    );
    let inverse_hips = translate([0.0, -HIPS[1], 0.0]);
    let inverse_foot = translate([0.0, -FOOT_HEIGHT, 0.0]);
    let ibm = g.floats(&[&inverse_hips, &inverse_foot], "MAT4");
    let times = g.bounded(&[&[0.0], &[1.0]], "SCALAR");
    let turns = g.floats(&[&[0.0, 0.0, 0.0, 1.0], &end], "VEC4");
    let doc = json!({
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0, 2]}],
        "nodes": [
            {"name": "hips", "translation": HIPS, "children": [1]},
            {"name": "foot", "translation": [0.0, FOOT_HEIGHT - HIPS[1], 0.0]},
            {"name": "body", "mesh": 0, "skin": 0},
        ],
        "meshes": [{"name": "body", "primitives": [{"attributes": {"POSITION": position, "NORMAL": normal,
            "JOINTS_0": joints, "WEIGHTS_0": weights}, "indices": indices, "mode": 4}]}],
        "skins": [{"name": "body", "joints": [0, 1], "inverseBindMatrices": ibm}],
        "animations": [{"name": "stride", "samplers": [{"input": times, "output": turns, "interpolation": "LINEAR"}],
            "channels": [{"sampler": 0, "target": {"node": 0, "path": "rotation"}}]}],
        "accessors": g.accessors,
        "bufferViews": g.views,
        "buffers": [{"byteLength": g.bin.len(),
            "uri": format!("data:application/octet-stream;base64,{}", deep_canvas::base64::encode(&g.bin))}],
    });
    serde_json::to_vec(&doc).expect("a glTF")
}

pub(crate) fn walker(title: &str, sha: &str, travels: bool) -> Value {
    let cam = json!({"kind": "camera@1", "params": {"projection": "perspective", "position": [3, 1.5, 3],
        "target": [0, 0.5, 0], "fov": 40, "near": 0.05, "far": 200}});
    let walker = json!({"kind": "mesh.asset@1", "params": {"sha256": sha, "node": {"scene": 0}},
        "at": {"pos": [0, 0, 0]}});
    let items = named(json!({"cam": cam, "walker": walker}));
    let license = json!({"id": "CC0-1.0", "terms": "https://creativecommons.org/publicdomain/zero/1.0/legalcode",
        "shareable": true, "credit": "Made by the loop module's kit"});
    let mut doc = json!({
        "format": 1, "profile": "figure", "title": title, "description": title, "size": [320, 240],
        "camera": "cam",
        "transport": {"span": "1s", "frame_rate": [30, 1]},
        "requires": {"modules": {"scene3d": "^1", "loop": "^1"}},
        "assets": {"rig": {"sha256": sha, "kind": "mesh", "license": license}},
        "clips": {"stride": {"from_asset": {"asset": "rig", "animation": "stride"}}},
        "placements": {"walker-stride": {"clip": "stride", "slots": {"item": "walker"}, "start": "0s", "order": "a0"}},
        "items": items,
    });
    if travels {
        doc["channels"] = json!({"walker-travel": {"target": "items/walker/at/pos/2", "type": "f32",
            "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"},
                     "k1": {"t": "1s", "value": 0.5, "interp": "linear"}}}});
    }
    doc
}

fn planted(
    r: &mut Registrar,
    name: &str,
    check: Value,
    codes: &[&str],
    end: [f32; 4],
    travels: bool,
) {
    let bytes = rig(end);
    let sha = deep_canvas::canon::sha256_hex(&bytes);
    let sidecar = json!({"checks": [check], "oracles": ["analytic"], "codes": codes});
    r.parity(
        "scene3d",
        &format!("loop-{name}"),
        walker(name, &sha, travels),
        sidecar,
    )
    .fixture_assets(vec![bytes]);
}

pub(crate) fn register(r: &mut Registrar) {
    let still = [0.0, 0.0, 0.0, 1.0];
    let half = ops::rad(15.0);
    let turned = [0.0, ops::sin(half) as f32, 0.0, ops::cos(half) as f32];
    let looped = json!({"kind": LOOP, "item": "walker"});
    planted(r, "stride-turns", looped.clone(), &[LOOP], turned, false);
    planted(r, "stride-loops", looped, &[], still, false);
    let contacts = json!({"kind": CONTACTS, "item": "walker", "bones": ["foot"]});
    planted(
        r,
        "stride-slides",
        contacts.clone(),
        &[CONTACTS],
        still,
        true,
    );
    planted(r, "stride-stands", contacts, &[], still, false);
    limited(r, "stride-past-limits", turned, 10.0, &[LIMITS]);
    limited(r, "stride-within-limits", turned, 45.0, &[]);
    marked(r, "stride-marked", 0, &[]);
    marked(r, "stride-mismarked", FLICKS_PER_SECOND / 2, &[AGREE]);
}

fn marked(r: &mut Registrar, name: &str, t: i64, codes: &[&str]) {
    let bytes = rig([0.0, 0.0, 0.0, 1.0]);
    let sha = deep_canvas::canon::sha256_hex(&bytes);
    let facts = json!({"layout": "clip.facts@1",
        "markers": [{"name": "step", "bone": "foot", "t": t}]});
    let facts = serde_json::to_vec(&facts).expect("clip facts");
    let check = json!({"kind": AGREE, "item": "walker",
        "facts": deep_canvas::canon::sha256_hex(&facts)});
    let mut doc = walker(name, &sha, false);
    doc["placements"]["walker-stride"]["plants"] = json!({"bones": ["foot"]});
    let sidecar = json!({"checks": [check], "oracles": ["analytic"], "codes": codes});
    r.parity("scene3d", &format!("loop-{name}"), doc, sidecar)
        .fixture_assets(vec![bytes, facts]);
}

fn limited(r: &mut Registrar, name: &str, end: [f32; 4], twist: f64, codes: &[&str]) {
    let bytes = rig(end);
    let sha = deep_canvas::canon::sha256_hex(&bytes);
    let map = json!({"profile": "humanoid", "profile_key": "walk-fixture", "asset": sha,
        "bones": {"hips": {"node": 0}},
        "limits": {"hips": {"swing": [0.0, 150.0], "twist": [-twist, twist]}}});
    let map = serde_json::to_vec(&map).expect("a bone map");
    let from = deep_canvas::canon::sha256_hex(&map);
    let check = json!({"kind": LIMITS, "item": "walker", "from": from});
    let sidecar = json!({"checks": [check], "oracles": ["analytic"], "codes": codes});
    r.parity(
        "scene3d",
        &format!("loop-{name}"),
        walker(name, &sha, false),
        sidecar,
    )
    .fixture_assets(vec![bytes, map]);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_contacts_check_naming_a_bone_the_rig_lacks_is_blocked_not_passed() {
        let bytes = rig([0.0, 0.0, 0.0, 1.0]);
        let sha = deep_canvas::canon::sha256_hex(&bytes);
        let mut input = json!({"kind": CONTACTS, "item": "walker", "bones": ["toe"], "assets": {}});
        input["assets"][&sha] = json!(deep_canvas::base64::encode(&bytes));
        let report = crate::animation::contacts_report(&walker("toe", &sha, true), &input);
        let unread = json!({"code": "not_found", "kind": CONTACTS, "ids": ["walker"],
            "path": "items/walker#toe"});
        assert_eq!(report.blocked, vec![unread]);
        assert!(report.raised.is_empty());
    }

    #[test]
    fn a_contacts_check_naming_the_rigs_foot_reads_its_slide() {
        let bytes = rig([0.0, 0.0, 0.0, 1.0]);
        let sha = deep_canvas::canon::sha256_hex(&bytes);
        let mut input =
            json!({"kind": CONTACTS, "item": "walker", "bones": ["foot"], "assets": {}});
        input["assets"][&sha] = json!(deep_canvas::base64::encode(&bytes));
        let report = crate::animation::contacts_report(&walker("foot", &sha, true), &input);
        assert!(report.blocked.is_empty(), "{:?}", report.blocked);
        assert_eq!(report.raised.len(), 1);
    }

    #[test]
    fn a_contacts_check_reads_a_foot_at_every_frame_of_the_rate_the_document_plays_at() {
        let bytes = rig([0.0, 0.0, 0.0, 1.0]);
        let sha = deep_canvas::canon::sha256_hex(&bytes);
        let mut input =
            json!({"kind": CONTACTS, "item": "walker", "bones": ["foot"], "assets": {}});
        input["assets"][&sha] = json!(deep_canvas::base64::encode(&bytes));
        let frames = |transport: Value| {
            let mut doc = walker("foot", &sha, true);
            doc["transport"] = transport;
            let report = crate::animation::contacts_report(&doc, &input);
            report.results[0]["frames"].clone()
        };
        let read = [
            json!({"span": "1s", "frame_rate": [24, 1]}),
            json!({"span": "1s", "frame_rate": "24/1"}),
            json!({"span": "1s", "frame_rate": 24}),
            json!({"span": "1s"}),
        ]
        .map(frames);
        assert_eq!(read, [json!(24), json!(24), json!(24), json!(60)]);
    }
}
