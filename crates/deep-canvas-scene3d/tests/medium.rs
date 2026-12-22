use std::sync::Arc;

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::medium::{Field, Lattice, Medium, Overflow, Proof, Region};
use deep_canvas_scene3d::volume;
use serde_json::json;

fn grid_of(values: Vec<f32>, extinction: f64) -> Medium {
    Medium {
        item: "plume".into(),
        sigma_a: [0.0; 3],
        sigma_s: [extinction; 3],
        emission: [0.0; 3],
        g: 0.0,
        center: [0.0; 3],
        axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
        half: [1.0; 3],
        region: Region::Box,
        field: Field::Grid(Lattice {
            sha: "a".repeat(64),
            dims: [4, 1, 1],
            values: values.into(),
            bounds: Arc::from([]),
        }),
        proof: Proof::Trilinear,
        majorant: 0.0,
    }
}

#[test]
fn a_hull_that_overflows_fails_the_build_and_names_the_first_cell_it_reaches() {
    let built = grid_of(vec![1.0, 1.0, 1.0, 2e38], 2.0).proved();
    assert_eq!(
        built,
        Err(Overflow {
            item: "plume".into(),
            cell: [2, 0, 0],
        })
    );
    assert!(grid_of(vec![1.0, 1.0, 1.0, 2e38], 1.0).proved().is_ok());
}

fn fog_of(albedo: f64) -> Result<Medium, String> {
    let still = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    let params = json!({"kind": "fog", "albedo": [1.0, 1.0, albedo]});
    let look = Look3::read(&json!({})).unwrap();
    volume::parse("mist", &params, "mist", &look, 0.0, (still, None, None))
        .map(|v| v.record().unwrap())
        .map_err(|r| format!("{} {}", r.code, r.path))
}

#[test]
fn a_fog_that_scatters_more_than_it_stops_is_refused_so_no_absorption_is_negative() {
    assert_eq!(fog_of(1.5), Err("out_of_range mist/albedo".into()));
    assert_eq!(fog_of(1.0).unwrap().sigma_a, [0.0; 3]);
}
