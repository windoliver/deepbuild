use deep_skin_simplify::{replay, Bent, Level, Levels, Measure, Options, Posing, Skinned};
use serde_json::json;

const RINGS: usize = 50;
const SIDES: usize = 50;
const RADIUS: f64 = 0.06;
const ELBOW: f64 = 0.5;
const BLEND: f64 = 0.08;
const ERROR: f64 = 0.01;

fn arm() -> Skinned {
    let (mut place, mut facing) = (Vec::<f32>::new(), Vec::<f32>::new());
    let (mut joints, mut weights) = (Vec::<u8>::new(), Vec::<f32>::new());
    for r in 0..=RINGS {
        let y = r as f64 / RINGS as f64;
        let lower = ((y - ELBOW) / BLEND / 2.0 + 0.5).clamp(0.0, 1.0);
        for s in 0..SIDES {
            let turn = s as f64 / SIDES as f64 * std::f64::consts::TAU;
            place.extend([RADIUS * turn.cos(), y, RADIUS * turn.sin()].map(|x| x as f32));
            facing.extend([turn.cos(), 0.0, turn.sin()].map(|x| x as f32));
            joints.extend([0, 1, 0, 0]);
            weights.extend([1.0 - lower, lower, 0.0, 0.0].map(|x| x as f32));
        }
    }
    let at = |r: usize, s: usize| (r * SIDES + s % SIDES) as u32;
    let quads = (0..RINGS).flat_map(|r| (0..SIDES).map(move |s| (r, s)));
    let indices: Vec<u32> = quads
        .flat_map(|(r, s)| {
            let [a, b, c, d] = [at(r, s), at(r + 1, s), at(r + 1, s + 1), at(r, s + 1)];
            [a, b, c, a, c, d]
        })
        .collect();
    let bind = |y: f32| {
        let mut m = [0.0f32; 16];
        (m[0], m[5], m[10], m[15], m[13]) = (1.0, 1.0, 1.0, 1.0, -y);
        m
    };
    let binds = [bind(0.0), bind(ELBOW as f32)].concat();
    let floats = |v: &[f32]| v.iter().flat_map(|x| x.to_le_bytes()).collect::<Vec<u8>>();
    let count = place.len() / 3;
    let held = [
        (floats(&place), 5126, count, "VEC3"),
        (floats(&facing), 5126, count, "VEC3"),
        (joints, 5121, count, "VEC4"),
        (floats(&weights), 5126, count, "VEC4"),
        (
            indices.iter().flat_map(|i| i.to_le_bytes()).collect(),
            5125,
            indices.len(),
            "SCALAR",
        ),
        (floats(&binds), 5126, 2, "MAT4"),
    ];
    let (mut views, mut accessors, mut buffer) = (Vec::new(), Vec::new(), Vec::new());
    for (bytes, component, count, kind) in held {
        accessors.push(json!({"bufferView": views.len(), "componentType": component, "count": count, "type": kind}));
        views.push(json!({"buffer": 0, "byteOffset": buffer.len(), "byteLength": bytes.len()}));
        buffer.extend(bytes);
    }
    let uri = format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&buffer)
    );
    let file = json!({
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0, 1]}],
        "nodes": [
            {"name": "arm", "mesh": 0, "skin": 0},
            {"name": "shoulder", "children": [2]},
            {"name": "elbow", "translation": [0, ELBOW, 0]},
        ],
        "skins": [{"joints": [1, 2], "inverseBindMatrices": 5}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "JOINTS_0": 2, "WEIGHTS_0": 3}, "indices": 4}]}],
        "buffers": [{"byteLength": buffer.len(), "uri": uri}], "bufferViews": views, "accessors": accessors,
    });
    Skinned::read(file.to_string().as_bytes(), 0).expect("the arm reads")
}

fn tenth(arm: &Skinned, aware: bool) -> Level {
    let posing = Posing::new(arm, 90.0);
    let options = Options {
        joint_rule: aware,
        bends: aware,
        lock_border: false,
        error: ERROR,
        welds: &[],
        kept: &[],
    };
    Levels::new(arm, &posing, &options, 20_000).at(500)
}

#[test]
fn an_arm_at_a_tenth_bends_within_the_error_and_webs_without_its_skin() {
    let arm = arm();
    assert_eq!(arm.indices.len() / 3, 5000);
    let (aware, ignore) = (tenth(&arm, true), tenth(&arm, false));
    assert!(aware.indices.len() / 3 <= 500);
    assert_eq!(aware.crossed, 0);
    assert!(aware.bent.posed <= ERROR && ignore.bent.posed > 2.0 * aware.bent.posed);
    assert!(ignore.crossed > 0 && arm.joints[ignore.bent.joint as usize] == "elbow");
    assert_eq!(replay(&arm.indices, &aware.log), aware.indices);
    assert!(aware
        .log
        .iter()
        .all(|p| arm.dominant[p[0] as usize] == arm.dominant[p[1] as usize]));
}

#[test]
fn the_full_arm_lies_on_itself_in_every_pose() {
    let arm = arm();
    let posing = Posing::new(&arm, 90.0);
    let whole = Measure::new(&arm, &posing).level(&arm.indices, 5000);
    let Bent { bind, posed, .. } = whole;
    assert!(bind < 1e-9 && posed < 1e-9, "{whole:?}");
}
