use deep_canvas::camera::FLICKS_PER_SECOND;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels};
use serde_json::{json, Value};

const SHA: &str = "5143514351435143514351435143514351435143514351435143514351435143";
const RATE: f64 = 4.0;
const START: f64 = 0.5;
const SHAPES: [&str; 2] = ["/cloth/clothShape", "/flag/flagShape"];
const OFFSETS: [[f64; 3]; 4] = [
    [0.0, 0.0, 0.0],
    [1.0, 0.0, 0.0],
    [1.0, 2.0, 0.0],
    [3.0, 2.0, 1.0],
];
const CORNERS: [[f64; 3]; 3] = [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]];
const SIXTEENTHS: [i64; 5] = [9, 12, 15, 17, 20];

fn frame(f: usize) -> Vec<[f64; 3]> {
    let o = OFFSETS[f];
    (0..SHAPES.len())
        .flat_map(|s| {
            CORNERS
                .iter()
                .map(move |c| [c[0] + o[0] + 10.0 * s as f64, c[1] + o[1], c[2] + o[2]])
        })
        .collect()
}

fn mixed(f: usize, mix: f64) -> Vec<[f64; 3]> {
    let a = frame(f);
    if mix <= 0.0 {
        return a;
    }
    let b = frame(f + 1);
    a.iter()
        .zip(&b)
        .map(|(p, q)| [0, 1, 2].map(|k| p[k] + (q[k] - p[k]) * mix))
        .collect()
}

fn checks_frame(sixteenths: i64) -> (usize, f64) {
    let at = (sixteenths as f64 / 16.0 - START) * RATE;
    let f = (at + 1e-9).floor();
    let mix = (at - f).max(0.0);
    let f = f as usize;
    if f + 1 < OFFSETS.len() && mix > 1e-9 {
        (f, mix)
    } else {
        (f, 0.0)
    }
}

fn glb(doc: &Value, bin: &[u8]) -> Vec<u8> {
    let mut text = serde_json::to_vec(doc).unwrap_or_default();
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut out = b"glTF".to_vec();
    out.extend(2u32.to_le_bytes());
    out.extend(((12 + 8 + text.len() + 8 + bin.len()) as u32).to_le_bytes());
    out.extend((text.len() as u32).to_le_bytes());
    out.extend(0x4E4F_534Au32.to_le_bytes());
    out.extend(text);
    out.extend((bin.len() as u32).to_le_bytes());
    out.extend(0x004E_4942u32.to_le_bytes());
    out.extend(bin);
    out
}

fn convert_output() -> Vec<u8> {
    let mut bin: Vec<u8> = [0u32, 1, 2].iter().flat_map(|i| i.to_le_bytes()).collect();
    let mut views = vec![json!({"buffer": 0, "byteOffset": 0, "byteLength": 12})];
    let mut accessors =
        vec![json!({"bufferView": 0, "componentType": 5125, "count": 3, "type": "SCALAR"})];
    let (mut nodes, mut meshes, mut roots) = (Vec::new(), Vec::new(), Vec::new());
    for f in 0..OFFSETS.len() {
        let points = frame(f);
        let mut children = Vec::new();
        for (s, name) in SHAPES.iter().enumerate() {
            let corners = &points[3 * s..3 * s + 3];
            let low = [0, 1, 2].map(|k| corners.iter().map(|c| c[k]).fold(f64::MAX, f64::min));
            let high = [0, 1, 2].map(|k| corners.iter().map(|c| c[k]).fold(f64::MIN, f64::max));
            views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": 36}));
            bin.extend(
                corners
                    .iter()
                    .flatten()
                    .flat_map(|v| (*v as f32).to_le_bytes()),
            );
            accessors.push(json!({"bufferView": views.len() - 1, "componentType": 5126,
                "count": 3, "type": "VEC3", "min": low, "max": high}));
            meshes.push(json!({"primitives": [{"attributes": {"POSITION": accessors.len() - 1},
                "indices": 0}]}));
            nodes.push(json!({"name": name, "mesh": meshes.len() - 1}));
            children.push(nodes.len() - 1);
        }
        nodes.push(json!({"name": format!("frame {f}"), "children": children}));
        roots.push(nodes.len() - 1);
    }
    let doc = json!({
        "asset": {"version": "2.0"},
        "extras": {"sequence": {"frame_rate": RATE, "start": START, "frames": OFFSETS.len()}},
        "scene": 0,
        "scenes": [{"nodes": roots}],
        "nodes": nodes,
        "meshes": meshes,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": bin.len()}],
    });
    glb(&doc, &bin)
}

fn document(interpolate: &str) -> Value {
    json!({
        "size": [64, 64],
        "camera": "cam",
        "seed": 7,
        "items": {
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [6, 2, 40], "target": [6, 1, 0], "fov": 40}},
            "seq": {"kind": "mesh.sequence@1", "params": {"asset": SHA,
                "interpolate": interpolate, "paint": {"fill": {"role": "block"}}}},
        },
    })
}

fn played(interpolate: &str, sixteenths: i64) -> Vec<[f64; 3]> {
    let file = convert_output();
    let read = move |key: &str| (key == SHA).then(|| file.clone());
    let look = Look3::read(&json!({"roles": {"block": "#808080"}}))
        .unwrap_or_else(|e| panic!("#5143: the look the test names was refused: {e}"));
    let t = FLICKS_PER_SECOND / 16 * sixteenths;
    let what = format!("mesh.sequence@1 {{asset, interpolate: {interpolate}}} at {sixteenths}/16 s");
    let scene = evaluate_with(&document(interpolate), t, &look, &mut Labels::new(), &read)
        .unwrap_or_else(|r| {
            panic!(
                "#5143: {what} over a convert's one-file sequence was refused as {} at {}",
                r.code, r.path
            )
        });
    let solid = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .find(|s| s.id == "seq")
        .unwrap_or_else(|| panic!("#5143: {what} drew no solid seq"));
    let mesh = solid
        .mesh
        .as_ref()
        .unwrap_or_else(|| panic!("#5143: {what} drew solid seq with no mesh"));
    mesh.positions.clone()
}

fn assert_plays(interpolate: &str, sixteenths: i64, f: usize, mix: f64) {
    let got = played(interpolate, sixteenths);
    let want = mixed(f, mix);
    assert_eq!(
        got.len(),
        want.len(),
        "#5143: interpolate {interpolate} at {sixteenths}/16 s drew {} vertices, not frame {f}'s {}",
        got.len(),
        want.len()
    );
    for (i, (g, w)) in got.iter().zip(&want).enumerate() {
        let d: f64 = (0..3).map(|k| (g[k] - w[k]) * (g[k] - w[k])).sum();
        assert!(
            d <= 1e-12,
            "#5143: interpolate {interpolate} at {sixteenths}/16 s put vertex {i} at {g:?}, not {w:?}, frame {f} mixed {mix} toward frame {}",
            f + 1
        );
    }
}

#[test]
fn a_converts_one_file_sequence_by_its_asset_plays_the_floor_frame_mixed_linearly_toward_the_next(
) {
    for sixteenths in SIXTEENTHS {
        let (f, mix) = checks_frame(sixteenths);
        assert_plays("linear", sixteenths, f, mix);
    }
    assert_eq!(
        SIXTEENTHS.map(checks_frame).map(|(f, _)| f),
        [0, 1, 1, 2, 3],
        "#5143: the test's own frame table is not floor((t - start) x rate)"
    );
}

#[test]
fn a_converts_one_file_sequence_without_linear_mixing_plays_the_floor_frame_whole() {
    for sixteenths in SIXTEENTHS {
        let (f, _) = checks_frame(sixteenths);
        assert_plays("none", sixteenths, f, 0.0);
    }
}
