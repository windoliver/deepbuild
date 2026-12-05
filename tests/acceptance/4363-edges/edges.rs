use std::collections::BTreeMap;

use deep_canvas_physics::backend::{Backend, Hit, Query, Targets};
use deep_canvas_physics::{caps, check, roles};
use deep_physics_rapier::Rapier;
use serde_json::{json, Value};

const AC1: &str = "AC1 #4363.c6a756d6";

const BASE_READINGS: &str = include_str!("base-readings.json");

fn world(shapes: Value, shape_of_body: &str) -> Value {
    json!({"kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "substeps": 1,
           "gravity": [0, 0, 0], "mode": "dynamic",
           "capacity": {"bodies": 4, "shapes": 8, "joints": 0, "contacts": 0, "particles": 0},
           "backend": {"name": "rapier3d", "version": "=0.36.1"},
           "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
           "shapes": shapes,
           "bodies": {"thing": {"kind": "static",
                                "shapes": [{"shape": shape_of_body, "contact_material": "m"}],
                                "pose": {"pos": [0, 0, 0]}}}})
}

fn box_world() -> Value {
    world(json!({"cube": {"kind": "box", "half": [1, 1, 1]}}), "cube")
}

fn mesh_world() -> Value {
    world(
        json!({"tile": {"kind": "mesh",
                        "vertices": [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]],
                        "triangles": [[0, 2, 1], [0, 3, 2]]}}),
        "tile",
    )
}

fn compound_world() -> Value {
    world(
        json!({"cube": {"kind": "box", "half": [0.5, 0.5, 0.5]},
               "pair": {"kind": "compound",
                        "children": [{"shape": "cube", "pose": {"pos": [0, 0, 0]}},
                                     {"shape": "cube", "pose": {"pos": [0, 2, 0]}}]}}),
        "pair",
    )
}

fn built(doc: &Value) -> Rapier {
    let w = check::check(doc, &caps::RAPIER3D, &roles::TABLE)
        .unwrap_or_else(|e| panic!("{AC1}: the world is refused: {e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap_or_else(|e| panic!("{AC1}: the world does not build: {e:?}"));
    b
}

fn lines(hits: &[Hit]) -> Vec<String> {
    let bits = |v: &[f64; 3]| v.map(|x| format!("{:016x}", x.to_bits())).join(",");
    hits.iter()
        .map(|h| {
            format!(
                "{}:{} d={:016x} p={} n={}",
                h.shape.body,
                h.shape.index,
                h.distance.to_bits(),
                bits(&h.point),
                bits(&h.normal)
            )
        })
        .collect()
}

fn base_reading(key: &str) -> Option<Vec<String>> {
    let all: BTreeMap<String, Vec<String>> = serde_json::from_str(BASE_READINGS).unwrap();
    all.get(key).cloned()
}

fn case(key: &str, doc: &Value, from: [f64; 3], dir: [f64; 3], max: f64) {
    let ray = Query::Ray { from, dir, max };
    let mut b = built(doc);
    let mut unread = Vec::new();
    for (phase, steps) in [("step0", 0), ("stepped", 3)] {
        for _ in 0..steps {
            b.step(&[], &Targets::default()).unwrap();
        }
        let direct = lines(&b.hits(&ray, u32::MAX));
        let through_query = lines(&b.query(&ray, u32::MAX));
        assert_eq!(
            direct, through_query,
            "{AC1}: {key} at {phase}: hits and query answer differently"
        );
        let id = format!("{key}/{phase}");
        match base_reading(&id) {
            Some(base) => assert_eq!(
                direct, base,
                "{AC1}: {id}: the ray's hits differ from the merge base's, bit for bit"
            ),
            None => unread.push(format!("{id}\t{}", serde_json::to_string(&direct).unwrap())),
        }
    }
    assert!(unread.is_empty(), "READING\n{}", unread.join("\n"));
}

#[test]
fn a_ray_starting_on_a_boxs_top_face_pointing_in_keeps_the_merge_bases_bits() {
    case("box_top_in", &box_world(), [0.2, 1.0, 0.3], [0.0, -1.0, 0.0], 5.0);
}

#[test]
fn a_ray_starting_on_a_boxs_plus_x_face_pointing_in_keeps_the_merge_bases_bits() {
    case("box_x_in", &box_world(), [1.0, 0.1, 0.2], [-1.0, 0.0, 0.0], 5.0);
}

#[test]
fn a_ray_starting_on_a_boxs_top_face_and_running_along_it_keeps_the_merge_bases_bits() {
    case("box_top_along", &box_world(), [0.2, 1.0, 0.3], [1.0, 0.0, 0.0], 5.0);
}

#[test]
fn a_ray_starting_on_a_boxs_plus_x_face_and_running_along_it_keeps_the_merge_bases_bits() {
    case("box_x_along", &box_world(), [1.0, 0.1, 0.2], [0.0, 0.0, 1.0], 5.0);
}

#[test]
fn a_ray_meeting_a_box_at_exactly_max_keeps_the_merge_bases_bits() {
    case("box_at_max", &box_world(), [0.2, 3.0, 0.3], [0.0, -1.0, 0.0], 2.0);
}

#[test]
fn a_ray_meeting_a_triangle_mesh_at_exactly_max_keeps_the_merge_bases_bits() {
    case("mesh_at_max", &mesh_world(), [0.25, 2.0, 0.25], [0.0, -1.0, 0.0], 2.0);
}

#[test]
fn a_ray_meeting_a_triangle_mesh_inside_max_keeps_the_merge_bases_bits() {
    case("mesh_inside_max", &mesh_world(), [0.25, 2.0, 0.25], [0.0, -1.0, 0.0], 3.0);
}

#[test]
fn a_ray_meeting_a_compound_at_exactly_max_keeps_the_merge_bases_bits() {
    case("compound_at_max", &compound_world(), [3.0, 0.0, 0.1], [-1.0, 0.0, 0.0], 2.5);
}

#[test]
fn a_ray_meeting_a_compound_inside_max_keeps_the_merge_bases_bits() {
    case("compound_inside_max", &compound_world(), [3.0, 0.0, 0.1], [-1.0, 0.0, 0.0], 3.5);
}
