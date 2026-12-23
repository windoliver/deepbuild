use std::sync::Arc;

use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::medium::{Field, Lattice, Medium, Overflow, Proof, Region};
use deep_canvas_scene3d::volume;
use serde_json::{json, Value};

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

fn fog_of(mut params: Value) -> Result<Medium, String> {
    let still = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ];
    params["kind"] = json!("fog");
    let look = Look3::read(&json!({})).unwrap();
    volume::parse("mist", &params, "mist", &look, 0.0, (still, None, None))
        .map(|v| v.record().unwrap())
        .map_err(|r| format!("{} {}", r.code, r.path))
}

#[test]
fn a_fog_that_scatters_more_than_it_stops_is_refused_so_no_absorption_is_negative() {
    let bright = fog_of(json!({"albedo": [1.0, 1.0, 1.5]}));
    assert_eq!(bright, Err("out_of_range mist/albedo".into()));
    let white = fog_of(json!({"albedo": [1.0, 1.0, 1.0]}));
    assert_eq!(white.unwrap().sigma_a, [0.0; 3]);
}

#[test]
fn a_medium_its_reader_cannot_use_is_refused_so_a_fog_never_vanishes_in_silence() {
    let thin = json!([0.1, 0.1, 0.1]);
    for (medium, at) in [
        (json!("none"), "sigma_a"),
        (json!(2), "sigma_a"),
        (json!({"density": 0.2}), "sigma_a"),
        (json!({"sigma_a": thin}), "sigma_s"),
        (json!({"sigma_a": thin, "sigma_s": 0.1}), "sigma_s"),
        (
            json!({"sigma_a": thin, "sigma_s": thin, "phase": 5}),
            "phase",
        ),
    ] {
        let read = fog_of(json!({"medium": medium.clone()}));
        assert_eq!(
            read,
            Err(format!("out_of_range mist/medium/{at}")),
            "{medium}"
        );
    }
    let left_out = fog_of(json!({"medium": null}));
    assert_eq!(left_out, fog_of(json!({})));
}

#[test]
fn a_fogs_noise_is_left_out_by_the_word_none_and_grown_from_its_own_seed_as_a_clouds_is() {
    let field = |noise: Value| fog_of(json!({"edge": 0, "noise": noise})).unwrap().field;
    assert_eq!(field(json!("none")), Field::Even);
    assert_eq!(
        field(json!({"scale": 2, "seed": 7})),
        field(json!({"scale": 2, "seed": 7}))
    );
    assert_ne!(
        field(json!({"scale": 2, "seed": 7})),
        field(json!({"scale": 2, "seed": 8}))
    );
    let refused = fog_of(json!({"noise": {"seed": -1}}));
    assert_eq!(refused, Err("out_of_range mist/noise/seed".into()));
}
