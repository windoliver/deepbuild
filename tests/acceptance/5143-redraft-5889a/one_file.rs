use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels};
use serde_json::{json, Value};

const SHA: &str = "5143c0ffee5143c0ffee5143c0ffee5143c0ffee5143c0ffee5143c0ffee5143";
const RATE: f64 = 30.0;
const START_SECONDS: f64 = 0.5;
const START: i64 = 352_800_000;
const FRAME: i64 = 23_520_000;
const QUARTER: i64 = 5_880_000;
const FRAMES: usize = 5;
const PARTS: [(&str, f64); 2] = [("/cloth/clothShape", 0.0), ("/flag/flagShape", 10.0)];
const TOLERANCE_SQUARED: f64 = 1e-12;

fn frame_x(f: usize) -> f64 {
    (f * f) as f64
}

fn part_points(x: f64, y: f64) -> [[f64; 3]; 3] {
    [[x, y, 0.0], [x + 1.0, y, 0.0], [x, y + 1.0, 0.0]]
}

fn expected(x: f64) -> Vec<[f64; 3]> {
    PARTS
        .iter()
        .flat_map(|(_, y)| part_points(x, *y))
        .collect()
}

fn glb(doc: &Value, bin: &[u8]) -> Vec<u8> {
    let mut text = match serde_json::to_vec(doc) {
        Ok(text) => text,
        Err(e) => panic!("#5143: the test's glTF JSON could not be written: {e}"),
    };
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
    for f in 0..FRAMES {
        let mut children = Vec::new();
        for (name, y) in PARTS {
            let x = frame_x(f);
            let points = part_points(x, y);
            views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": 36}));
            for p in points {
                for c in p {
                    bin.extend((c as f32).to_le_bytes());
                }
            }
            accessors.push(json!({
                "bufferView": views.len() - 1, "componentType": 5126, "count": 3, "type": "VEC3",
                "min": [x, y, 0.0], "max": [x + 1.0, y + 1.0, 0.0],
            }));
            meshes.push(json!({"primitives": [{"attributes": {"POSITION": accessors.len() - 1}, "indices": 0}]}));
            nodes.push(json!({"name": name, "mesh": meshes.len() - 1}));
            children.push(nodes.len() - 1);
        }
        nodes.push(json!({"name": format!("frame {f}"), "children": children}));
        roots.push(nodes.len() - 1);
    }
    let doc = json!({
        "asset": {"version": "2.0"},
        "extras": {"sequence": {"frame_rate": RATE, "start": START_SECONDS, "frames": FRAMES}},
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

fn document() -> Value {
    json!({
        "size": [64, 64],
        "camera": "cam",
        "seed": 7,
        "items": {
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 2, 40], "target": [0, 0, 0], "fov": 40}},
            "cloth": {"kind": "mesh.sequence@1", "params": {"asset": SHA, "interpolate": "linear",
                "paint": {"fill": {"role": "accent"}}}},
        },
    })
}

fn drawn_at(t: i64) -> Vec<[f64; 3]> {
    let look = match Look3::read(&json!({"roles": {"accent": "#808080"}})) {
        Ok(look) => look,
        Err(e) => panic!("BLOCKED: #5143: the test's look could not be read: {e}; this is not a pass"),
    };
    let file = convert_output();
    let read = move |sha: &str| (sha == SHA).then(|| file.clone());
    let scene = match evaluate_with(&document(), t, &look, &mut Labels::new(), &read) {
        Ok(scene) => scene,
        Err(refused) => panic!(
            "#5143: mesh.sequence@1 naming a convert's one-file sequence by its asset was refused at t = {t} flicks as {} at {}",
            refused.code, refused.path
        ),
    };
    let positions: Vec<[f64; 3]> = scene
        .layers
        .iter()
        .flat_map(|layer| &layer.solids)
        .filter(|solid| solid.id == "cloth")
        .filter_map(|solid| solid.mesh.as_ref())
        .flat_map(|mesh| mesh.positions.iter().copied())
        .collect();
    assert!(
        !positions.is_empty(),
        "#5143: mesh.sequence@1 naming a convert's one-file sequence by its asset drew no mesh for item cloth at t = {t} flicks"
    );
    positions
}

fn near(a: [f64; 3], b: [f64; 3]) -> bool {
    let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    d[0] * d[0] + d[1] * d[1] + d[2] * d[2] <= TOLERANCE_SQUARED
}

fn assert_plays(t: i64, x: f64, what: &str) {
    let drawn = drawn_at(t);
    let want = expected(x);
    for w in &want {
        assert!(
            drawn.iter().any(|d| near(*d, *w)),
            "#5143: at t = {t} flicks ({what}) the sequence should draw the vertex {w:?} of convert's check, frame x {x}; it drew {drawn:?}"
        );
    }
    for d in &drawn {
        assert!(
            want.iter().any(|w| near(*d, *w)),
            "#5143: at t = {t} flicks ({what}) the sequence drew the vertex {d:?}, which convert's check doesn't place there (frame x {x}, want {want:?})"
        );
    }
}

#[test]
fn a_converts_one_file_sequence_plays_the_floor_frame_by_the_files_own_rate_and_start() {
    for k in 0..FRAMES {
        let t = START + k as i64 * FRAME;
        assert_plays(
            t,
            frame_x(k),
            &format!("#5143: sample time of frame {k}, start 0.5 s, 30 fps"),
        );
    }
}

#[test]
fn a_converts_one_file_sequence_mixes_linearly_between_the_floor_frame_and_the_next() {
    for k in 0..FRAMES - 1 {
        for q in 1..4 {
            let t = START + (4 * k as i64 + q) * QUARTER;
            let w = q as f64 / 4.0;
            let x = frame_x(k) + (frame_x(k + 1) - frame_x(k)) * w;
            assert_plays(
                t,
                x,
                &format!("#5143: frame {k} mixed {w} of the way to frame {}", k + 1),
            );
        }
    }
}
