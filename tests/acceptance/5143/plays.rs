use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels};
use serde_json::{json, Value};

const ISSUE: &str = "#5143";
const ONE_SECOND: i64 = 705_600_000;
const FRAME_RATE: f64 = 24.0;
const START_SECONDS: f64 = 0.5;
const TOLERANCE: f64 = 1e-5;
const SHA: &str = "5143514351435143514351435143514351435143514351435143514351435143";

type V3 = [f64; 3];

struct Object {
    path: &'static str,
    base: [V3; 3],
    offsets: [V3; 4],
}

fn objects() -> Vec<Object> {
    vec![
        Object {
            path: "/cloth/clothShape",
            base: [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]],
            offsets: [[0.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 3.0, 0.0], [0.0, 7.0, 0.0]],
        },
        Object {
            path: "/flag/flagShape",
            base: [[5.0, 0.0, 0.0], [6.0, 0.0, 0.0], [5.0, 1.0, 0.0]],
            offsets: [[0.0, 0.0, 0.0], [0.0, 0.0, 2.0], [0.0, 0.0, 2.5], [0.0, 0.0, 6.0]],
        },
    ]
}

fn frame_positions(object: &Object, frame: usize) -> Vec<V3> {
    object.base.iter().map(|p| [0, 1, 2].map(|k| p[k] + object.offsets[frame][k])).collect()
}

fn mixed(a: &[V3], b: &[V3], mix: f64) -> Vec<V3> {
    a.iter().zip(b).map(|(p, q)| [0, 1, 2].map(|k| p[k] + (q[k] - p[k]) * mix)).collect()
}

fn padded(mut bytes: Vec<u8>, fill: u8) -> Vec<u8> {
    while !bytes.len().is_multiple_of(4) {
        bytes.push(fill);
    }
    bytes
}

fn floats(values: &[V3]) -> Vec<u8> {
    values.iter().flat_map(|p| p.iter().flat_map(|c| (*c as f32).to_le_bytes())).collect()
}

fn converts_sequence_glb() -> Vec<u8> {
    let objects = objects();
    let frames = objects[0].offsets.len();
    let mut bin: Vec<u8> = Vec::new();
    let mut views: Vec<Value> = Vec::new();
    let mut accessors: Vec<Value> = Vec::new();
    let mut push = |bytes: Vec<u8>, accessor: Value, bin: &mut Vec<u8>| -> usize {
        let at = bin.len();
        bin.extend_from_slice(&bytes);
        views.push(json!({"buffer": 0, "byteOffset": at, "byteLength": bytes.len()}));
        let mut accessor = accessor;
        accessor["bufferView"] = json!(views.len() - 1);
        accessors.push(accessor);
        accessors.len() - 1
    };
    let shared: Vec<(usize, usize)> = objects
        .iter()
        .map(|_| {
            let indices = push(
                [0u32, 1, 2].iter().flat_map(|i| i.to_le_bytes()).collect(),
                json!({"componentType": 5125, "count": 3, "type": "SCALAR"}),
                &mut bin,
            );
            let uvs = push(
                [[0.0f32, 0.0], [1.0, 0.0], [0.0, 1.0]].iter().flat_map(|p| p.iter().flat_map(|c| c.to_le_bytes())).collect(),
                json!({"componentType": 5126, "count": 3, "type": "VEC2"}),
                &mut bin,
            );
            (indices, uvs)
        })
        .collect();
    let mut meshes: Vec<Value> = Vec::new();
    let mut children: Vec<Value> = Vec::new();
    let mut frame_children: Vec<Vec<usize>> = Vec::new();
    for f in 0..frames {
        let mut kids = Vec::new();
        for (o, object) in objects.iter().enumerate() {
            let positions = frame_positions(object, f);
            let lo = [0, 1, 2].map(|k| positions.iter().map(|p| p[k]).fold(f64::INFINITY, f64::min));
            let hi = [0, 1, 2].map(|k| positions.iter().map(|p| p[k]).fold(f64::NEG_INFINITY, f64::max));
            let accessor = push(
                floats(&positions),
                json!({"componentType": 5126, "count": 3, "type": "VEC3", "min": lo, "max": hi}),
                &mut bin,
            );
            meshes.push(json!({"primitives": [{"attributes": {"POSITION": accessor, "TEXCOORD_0": shared[o].1}, "indices": shared[o].0}]}));
            children.push(json!({"name": object.path, "mesh": meshes.len() - 1}));
            kids.push(children.len() - 1);
        }
        frame_children.push(kids);
    }
    let mut nodes = children;
    let first_root = nodes.len();
    for f in (0..frames).rev() {
        nodes.push(json!({"name": format!("frame {f}"), "children": frame_children[f]}));
    }
    let roots: Vec<usize> = (0..frames).map(|f| first_root + (frames - 1 - f)).collect();
    let bin = padded(bin, 0);
    let doc = json!({
        "asset": {"version": "2.0", "generator": "acceptance 5143"},
        "scene": 0,
        "scenes": [{"nodes": roots}],
        "nodes": nodes,
        "meshes": meshes,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": bin.len()}],
        "extras": {"sequence": {"frame_rate": FRAME_RATE, "start": START_SECONDS, "frames": frames}},
    });
    let text = padded(doc.to_string().into_bytes(), b' ');
    let mut glb = Vec::new();
    glb.extend_from_slice(b"glTF");
    glb.extend_from_slice(&2u32.to_le_bytes());
    glb.extend_from_slice(&((12 + 8 + text.len() + 8 + bin.len()) as u32).to_le_bytes());
    glb.extend_from_slice(&(text.len() as u32).to_le_bytes());
    glb.extend_from_slice(b"JSON");
    glb.extend_from_slice(&text);
    glb.extend_from_slice(&(bin.len() as u32).to_le_bytes());
    glb.extend_from_slice(b"BIN\0");
    glb.extend_from_slice(&bin);
    glb
}

fn seconds(t: i64) -> f64 {
    t as f64 / ONE_SECOND as f64
}

fn frame_and_mix(t: i64, start: f64) -> (usize, f64) {
    let at = (seconds(t) - start) * FRAME_RATE;
    let last = objects()[0].offsets.len() - 1;
    let f = (at + 1e-9).floor().clamp(0.0, last as f64) as usize;
    let mix = if f < last { (at - f as f64).max(0.0) } else { 0.0 };
    (f, mix)
}

fn as_the_check_plays(t: i64) -> Vec<V3> {
    let (f, mix) = frame_and_mix(t, START_SECONDS);
    objects()
        .iter()
        .flat_map(|o| {
            let next = if mix > 1e-9 { f + 1 } else { f };
            mixed(&frame_positions(o, f), &frame_positions(o, next), mix)
        })
        .collect()
}

fn plays_from_time_zero_ignoring_start(t: i64) -> Vec<V3> {
    let (f, mix) = frame_and_mix(t, 0.0);
    objects()
        .iter()
        .flat_map(|o| mixed(&frame_positions(o, f), &frame_positions(o, (f + 1).min(3)), mix))
        .collect()
}

fn plays_the_frame_without_mixing(t: i64) -> Vec<V3> {
    let (f, _) = frame_and_mix(t, START_SECONDS);
    objects().iter().flat_map(|o| frame_positions(o, f)).collect()
}

fn plays_only_the_first_child(t: i64) -> Vec<V3> {
    let (f, mix) = frame_and_mix(t, START_SECONDS);
    let all = objects();
    let first = &all[0];
    mixed(&frame_positions(first, f), &frame_positions(first, (f + 1).min(3)), mix)
}

fn plays_root_nodes_in_node_array_order(t: i64) -> Vec<V3> {
    let (f, mix) = frame_and_mix(t, START_SECONDS);
    let stored = |k: usize| 3 - k;
    objects()
        .iter()
        .flat_map(|o| mixed(&frame_positions(o, stored(f)), &frame_positions(o, stored((f + 1).min(3))), mix))
        .collect()
}

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8"}})).expect("the look reads")
}

fn scene_playing_the_asset() -> Value {
    json!({"size": [400, 300], "camera": "cam", "items": {
        "cam": {"kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 4, 20], "target": [2, 2, 0], "fov": 40}},
        "seq": {"kind": "mesh.sequence@1", "params": {"asset": SHA, "source": "job",
            "interpolate": "linear", "paint": {"fill": {"role": "accent"}}}},
    }})
}

fn drawn_world_positions(t: i64) -> Result<Vec<V3>, String> {
    let glb = converts_sequence_glb();
    let read = |sha: &str| (sha == SHA).then(|| glb.clone());
    let scene = evaluate_with(&scene_playing_the_asset(), t, &look(), &mut Labels::new(), &read)
        .map_err(|r| format!("the scene playing the convert's .glb is refused: {} at {}", r.code, r.path))?;
    Ok(scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter_map(|s| s.mesh.as_ref().map(|m| (s.model, m.clone())))
        .flat_map(|(m, mesh)| {
            mesh.positions
                .iter()
                .map(|p| [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3]))
                .collect::<Vec<_>>()
        })
        .collect())
}

fn misplayed(drawn: &[V3], want: &[V3], t: i64) -> Vec<String> {
    let mut found = Vec::new();
    for w in want {
        let nearest = drawn
            .iter()
            .map(|d| ((d[0] - w[0]).powi(2) + (d[1] - w[1]).powi(2) + (d[2] - w[2]).powi(2)).sqrt())
            .fold(f64::INFINITY, f64::min);
        if nearest > TOLERANCE {
            found.push(format!("at t = {} s no drawn vertex is within {TOLERANCE} m of {w:?} (nearest {nearest} m)", seconds(t)));
        }
    }
    found
}

fn at_frames_after_start(frames: f64) -> i64 {
    ((START_SECONDS + frames / FRAME_RATE) * ONE_SECOND as f64).round() as i64
}

fn times() -> Vec<i64> {
    vec![at_frames_after_start(1.25), at_frames_after_start(2.0), at_frames_after_start(0.5)]
}

fn real_failures() -> Vec<String> {
    times()
        .into_iter()
        .flat_map(|t| match drawn_world_positions(t) {
            Ok(drawn) => misplayed(&drawn, &as_the_check_plays(t), t),
            Err(e) => vec![e],
        })
        .collect()
}

fn twin_failures(twin: fn(i64) -> Vec<V3>) -> Vec<String> {
    times().into_iter().flat_map(|t| misplayed(&twin(t), &as_the_check_plays(t), t)).collect()
}

#[test]
fn a_converts_one_file_glb_plays_frame_floor_of_t_minus_start_times_rate_mixed_linearly_with_the_next() {
    assert!(!twin_failures(plays_from_time_zero_ignoring_start).is_empty(), "{ISSUE}: the planted player that ignores extras.sequence.start passes");
    assert!(!twin_failures(plays_the_frame_without_mixing).is_empty(), "{ISSUE}: the planted player that never mixes passes");
    let failures = real_failures();
    assert!(failures.is_empty(), "{ISSUE}: mesh.sequence@1 with the convert's asset plays wrong:\n{}", failures.join("\n"));
}

#[test]
fn every_mesh_object_plays_from_its_frames_root_node_in_scene_node_order() {
    assert!(!twin_failures(plays_only_the_first_child).is_empty(), "{ISSUE}: the planted player that draws only the first child passes");
    assert!(!twin_failures(plays_root_nodes_in_node_array_order).is_empty(), "{ISSUE}: the planted player that takes frames in node array order passes");
    let failures = real_failures();
    assert!(failures.is_empty(), "{ISSUE}: mesh.sequence@1 with the convert's asset plays wrong:\n{}", failures.join("\n"));
}
