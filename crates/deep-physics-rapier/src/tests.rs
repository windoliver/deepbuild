use super::*;

/// A static 2 × 2 m height field of 3 × 3 samples, raised only at its (column 2, row 0)
/// corner, through the physics document and the backend interface.
#[test]
fn a_ray_down_meets_a_heightfield_on_its_shipped_split() {
    let mut heights = vec![0.0; 9];
    heights[2] = 1.0;
    let doc = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "substeps": 1,
        "gravity": [0, 0, 0], "mode": "dynamic",
        "capacity": {"bodies": 1, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "shapes": {"land": {"kind": "heightfield", "cols": 3, "rows": 3, "heights": heights, "scale": [2, 1, 2]}},
        "bodies": {"ground": {"kind": "static", "shapes": [{"shape": "land"}]}}
    });
    let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &deep_canvas_physics::roles::TABLE)
        .unwrap_or_else(|e| panic!("{e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap();
    let down = [0.0, -1.0, 0.0];
    // The raised cell's centre lies on the diagonal through its raised corner: 0.5 m.
    let k = b.ray([0.5, 2.0, -0.5], down, 10.0).unwrap();
    assert!((2.0 - k - 0.5).abs() < 1e-6, "{k}");
    assert!((2.0 - b.ray([-0.5, 2.0, 0.5], down, 10.0).unwrap()).abs() < 1e-6);
    assert_eq!(b.ray([5.0, 2.0, 0.0], down, 10.0), None);
}

/// #2240: a body that leaves its mass to its shapes still reads that mass, density × volume,
/// with its centre of mass written, so #523's mass-ratio check reads it as before.
#[test]
fn a_written_centre_of_mass_keeps_the_mass_the_shapes_give() {
    let body = |centre: Option<[f64; 3]>| {
        let mut b =
            json!({"kind": "dynamic", "shapes": [{"shape": "box", "contact_material": "m"}]});
        if let Some(c) = centre {
            b["centre_of_mass"] = json!(c);
        }
        b
    };
    let doc = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "substeps": 1,
        "gravity": [0, 0, 0], "mode": "dynamic",
        "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 0, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 250}},
        "shapes": {"box": {"kind": "box", "half": [0.5, 1.0, 0.5]}},
        "bodies": {"bare": body(None), "low": body(Some([0.0, -0.75, 0.0]))}
    });
    let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &deep_canvas_physics::roles::TABLE)
        .unwrap_or_else(|e| panic!("{e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap();
    // 250 kg/m³ × 1 × 2 × 1 m, as f32 holds it.
    let bare = b.shapes_mass("bare").unwrap();
    assert!((bare - 500.0).abs() < 1e-3, "{bare}");
    assert_eq!(b.shapes_mass("low"), Some(bare));
}

/// #2240: the bounds the check holds a centre of mass to are those of the shapes as built: a
/// box turned by degrees about three axes, a capsule turned by a quaternion, a rounded hull
/// and a compound of a turned box and a turned cylinder, each at an offset.
#[test]
fn the_bounds_a_centre_of_mass_is_held_to_are_the_built_shapes() {
    let turned = [0.1, 0.2, 0.3, 0.9];
    let child = |shape: &str, pos: [f64; 3], rot: Value| json!({"shape": shape, "pose": {"pos": pos, "rot": rot}});
    let body = |shape: &str, pos: [f64; 3], rot: Value| json!({"kind": "dynamic", "shapes": [{"shape": shape, "contact_material": "m", "offset": {"pos": pos, "rot": rot}}]});
    let doc = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "substeps": 1,
        "gravity": [0, 0, 0], "mode": "dynamic",
        "capacity": {"bodies": 4, "shapes": 8, "joints": 0, "contacts": 0, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
        "shapes": {"box": {"kind": "box", "half": [0.5, 1.0, 0.25]},
                   "pill": {"kind": "capsule", "half_height": 0.6, "radius": 0.2},
                   "can": {"kind": "cylinder", "half_height": 0.7, "radius": 0.3},
                   "hull": {"kind": "convex", "points": [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], "radius": 0.05},
                   "pair": {"kind": "compound", "children": [child("box", [1.0, 0.0, 0.0], json!([10, 20, 30])),
                                                             child("can", [0.0, 2.0, 0.0], json!(turned))]}},
        "bodies": {"a": body("box", [0.1, 0.2, 0.3], json!([30, 40, 50])),
                   "b": body("pill", [-0.3, 0.0, 0.2], json!(turned)),
                   "c": body("hull", [0.0, 0.5, 0.0], json!([0, 0, 75])),
                   "d": body("pair", [0.4, -0.1, 0.0], json!([0, 0, 0]))}
    });
    let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &deep_canvas_physics::roles::TABLE)
        .unwrap_or_else(|e| panic!("{e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap();
    for (id, h) in &b.bodies {
        let built = b.world.bodies[*h]
            .colliders()
            .iter()
            .map(|c| b.world.colliders[*c].compute_aabb())
            .reduce(|x, y| x.merged(&y))
            .unwrap();
        let (lo, hi) = deep_canvas_physics::doc::bounds(&w.shapes, &w.bodies[id].shapes).unwrap();
        for (read, built) in [(lo, built.mins), (hi, built.maxs)] {
            let off = (v3(read) - built).abs().max_element();
            assert!(off < 1e-5, "{id}: {read:?} at check, {built:?} built");
        }
    }
}

#[test]
fn a_backend_tearing_at_half_the_declared_strain_fails_the_tear_fixture() {
    let run = crate::runner::Run::new(Some("tear_at_half_strain")).expect("the planted name");
    let reply: Value = serde_json::from_str(&run.line(r#"{"call":"behavior_kit"}"#)).unwrap();
    let row = reply["results"]
        .as_array()
        .and_then(|rows| rows.iter().find(|r| r["fixture"] == "tear"))
        .cloned()
        .unwrap_or_else(|| panic!("no tear row: {reply}"));
    assert_eq!(row["result"], "fail", "{row}");
    let what = row["what"].as_str().unwrap_or_default();
    assert!(
        what.contains("past 1.25 × its rest length by step"),
        "{row}"
    );
}

#[test]
fn a_ball_on_a_static_plane_in_a_restitution_row_bounces_to_the_rows_height() {
    let doc = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 4,
        "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 8, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "combine": {"friction": "geometric", "restitution": "max"},
        "contact_materials": {
            "a": {"friction": 0.5, "restitution": 0, "density": 1000},
            "f": {"friction": 0.5, "restitution": 0, "density": 1000}
        },
        "contact_pairs": [{"between": ["a", "f"], "restitution": 0.5}],
        "shapes": {"ball": {"kind": "sphere", "radius": 0.1}, "ground": {"kind": "plane", "normal": [0, 1, 0]}},
        "bodies": {
            "ground": {"kind": "static", "shapes": [{"shape": "ground", "contact_material": "f"}]},
            "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "a"}],
                     "pose": {"pos": [0, 1.1, 0]}, "sleep": false}
        }
    });
    let w = deep_canvas_physics::check::check(&doc, &RAPIER3D, &deep_canvas_physics::roles::TABLE)
        .unwrap_or_else(|e| panic!("{e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap();
    let mut heights = Vec::new();
    for _ in 0..240 {
        b.step(&[], &Targets::default()).unwrap();
        let ball = b
            .read()
            .bodies
            .into_iter()
            .find(|s| s.id == "ball")
            .unwrap();
        heights.push(ball.pos[1] - 0.1);
    }
    let landed = heights.iter().position(|&h| h < 0.01).unwrap();
    let apex = heights[landed..].iter().copied().fold(f64::MIN, f64::max);
    assert!((apex - 0.25).abs() <= 0.25 * 0.03, "{apex}");
}

#[test]
fn a_static_pad_in_a_row_with_the_floor_leaves_a_small_stack_on_that_floor_standing() {
    use deep_canvas_physics::kit::{self, Planted};
    let mut f = kit::all()
        .into_iter()
        .find(|f| f.name == "small_stack_beside_contact_pairs")
        .unwrap();
    f.world["contact_pairs"] = json!([{"between": ["grip", "m"], "friction": 1.2}]);
    let new = || -> Box<dyn Backend> { Box::new(Rapier::default()) };
    let rows = kit::run(&new, &[f], Planted::None).results;
    assert_eq!(rows[0]["result"], "pass", "{}", rows[0]);
}
