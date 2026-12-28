use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::*;

type Box2 = [[f64; 2]; 2];

fn quarter(b: Box2, q: usize) -> Box2 {
    let (w, d) = ((b[1][0] - b[0][0]) / 2.0, (b[1][1] - b[0][1]) / 2.0);
    let (x, z) = (b[0][0] + (q % 2) as f64 * w, b[0][1] + (q / 2) as f64 * d);
    [[x, z], [x + w, z + d]]
}

fn quad(store: &mut BTreeMap<String, Vec<u8>>, b: Box2, y: f64) -> String {
    let corners = [
        [b[0][0], b[0][1]],
        [b[1][0], b[0][1]],
        [b[1][0], b[1][1]],
        [b[0][0], b[1][1]],
    ];
    let mut bytes = Vec::new();
    bytes.extend(4u32.to_le_bytes());
    bytes.extend(6u32.to_le_bytes());
    for [x, z] in corners {
        bytes.extend(
            [x as f32, y as f32, z as f32]
                .iter()
                .flat_map(|v| v.to_le_bytes()),
        );
    }
    for _ in 0..4 {
        bytes.extend([0f32, 1.0, 0.0].iter().flat_map(|v| v.to_le_bytes()));
    }
    bytes.extend([0u8; 32]);
    bytes.extend([0u32, 2, 1, 0, 3, 2].iter().flat_map(|i| i.to_le_bytes()));
    let name = format!("{:064x}", store.len() + 1);
    store.insert(name.clone(), bytes);
    name
}

fn chunk(id: u32, b: Box2, error: f64, payload: String, children: Vec<Value>) -> Value {
    json!({"id": id, "bounds": [[b[0][0], -1, b[0][1]], [b[1][0], 10, b[1][1]]], "error": error,
           "payload": payload, "children": children})
}

fn three_level(errors: [f64; 3], heights: [f64; 3]) -> (Vec<u8>, BTreeMap<String, Vec<u8>>) {
    let mut store = BTreeMap::new();
    let whole: Box2 = [[-512.0, -512.0], [512.0, 512.0]];
    let mut mids = Vec::new();
    for q in 0..4 {
        let b = quarter(whole, q);
        let leaves = (0..4)
            .map(|k| {
                let leaf = quarter(b, k);
                let payload = quad(&mut store, leaf, heights[2]);
                chunk((5 + 4 * q + k) as u32, leaf, errors[2], payload, Vec::new())
            })
            .collect();
        let payload = quad(&mut store, b, heights[1]);
        mids.push(chunk(1 + q as u32, b, errors[1], payload, leaves));
    }
    let payload = quad(&mut store, whole, heights[0]);
    let root = chunk(0, whole, errors[0], payload, mids);
    let tree = json!({"layout": LAYOUT, "payload": "mesh", "origin": [0, 0, 0], "root": root});
    (tree.to_string().into_bytes(), store)
}

fn refusal(tree: &[u8], store: &BTreeMap<String, Vec<u8>>) -> Option<Fault> {
    checked(tree, &|sha| store.get(sha).cloned()).err()
}

#[test]
fn each_pose_selects_the_chunks_whose_error_projects_under_a_pixel_at_their_nearest_point() {
    let (bytes, store) = three_level([8.0, 4.0, 2.0], [4.5, 1.5, 0.0]);
    assert_eq!(refusal(&bytes, &store), None);
    let tree = parse(&bytes).expect("a tree");
    let focal = 1_662.768_775_266_122_2;
    let poses = [
        ([0.0, 2000.0, 20000.0], vec![0]),
        ([0.0, 2000.0, 10000.0], vec![1, 2, 3, 4]),
        (
            [0.0, 1000.0, 6800.0],
            vec![1, 2, 13, 14, 15, 16, 17, 18, 19, 20],
        ),
        (
            [5400.0, 1000.0, 4000.0],
            vec![1, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
        ),
        ([0.0, 500.0, 3000.0], (5..21).collect()),
    ];
    for (eye, want) in poses {
        let view = View {
            eye,
            focal: Some(focal),
            scale: focal,
            lod_px: 1.0,
        };
        let mut got: Vec<u32> = select(&tree, &view).iter().map(|c| c.id).collect();
        got.sort_unstable();
        assert_eq!(got, want, "at {eye:?}");
    }
}

#[test]
fn a_root_declaring_less_than_it_measures_is_refused_with_both_errors() {
    let (bytes, store) = three_level([0.5, 0.25, 0.125], [8.0, 0.0, 0.0]);
    let fault = refusal(&bytes, &store).expect("refused");
    assert_eq!(
        (fault.code, fault.chunk, fault.declared),
        ("chunks.error", Some(0), Some(0.5))
    );
    assert!(
        (fault.measured.expect("measured") - 8.0).abs() < 0.08,
        "{fault:?}"
    );
}

#[test]
fn a_child_that_is_not_finer_and_a_payload_outside_its_bounds_are_refused_naming_the_chunk() {
    let (bytes, store) = three_level([8.0, 9.0, 2.0], [4.5, 1.5, 0.0]);
    let fault = refusal(&bytes, &store).expect("refused");
    assert_eq!((fault.code, fault.chunk), ("chunks.order", Some(1)));
    let (bytes, store) = three_level([40.0, 20.0, 2.0], [4.5, 11.0, 0.0]);
    let fault = refusal(&bytes, &store).expect("refused");
    assert_eq!((fault.code, fault.chunk), ("chunks.bounds", Some(1)));
    let (bytes, mut store) = three_level([8.0, 4.0, 2.0], [4.5, 1.5, 0.0]);
    store.remove(&format!("{:064x}", 1));
    let fault = refusal(&bytes, &store).expect("refused");
    assert_eq!((fault.code, fault.chunk), ("chunk_missing", Some(5)));
}

#[test]
fn a_root_without_a_payload_over_a_leaf_that_holds_the_mesh_is_refused_naming_the_root() {
    let mut store = BTreeMap::new();
    let whole: Box2 = [[-512.0, -512.0], [512.0, 512.0]];
    let payload = quad(&mut store, whole, 0.0);
    let leaf = chunk(1, whole, 0.0005, payload, Vec::new());
    let mut root = chunk(0, whole, 0.001, String::new(), vec![leaf]);
    root["payload"] = Value::Null;
    let tree = json!({"layout": LAYOUT, "payload": "mesh", "origin": [0, 0, 0], "root": root});
    let fault = refusal(tree.to_string().as_bytes(), &store).expect("refused");
    assert_eq!((fault.code, fault.chunk), ("out_of_range", Some(0)));
}
