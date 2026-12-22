use std::sync::Arc;

use deep_canvas_scene3d::medium::{Field, Lattice, Medium, Overflow, Proof, Region};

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
