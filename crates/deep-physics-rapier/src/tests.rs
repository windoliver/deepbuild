use super::*;

pub(crate) fn built(doc: &Value) -> Rapier {
    let w = deep_canvas_physics::check::check(doc, &RAPIER3D, &deep_canvas_physics::roles::TABLE)
        .unwrap_or_else(|e| panic!("{e:?}"));
    let mut b = Rapier::default();
    b.build(&w).unwrap();
    b
}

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
    let b = built(&doc);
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
    let b = built(&doc);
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
    let mut b = built(&doc);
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
fn a_row_between_a_static_pad_and_the_floor_moves_no_cube_of_the_stack_on_that_floor_by_a_bit() {
    let path = |between: [&str; 2]| -> Vec<Vec<u64>> {
        let mut f = deep_canvas_physics::kit::all()
            .into_iter()
            .find(|f| f.name == "small_stack_beside_contact_pairs")
            .unwrap();
        f.world["contact_pairs"] = json!([{"between": between, "friction": 1.2}]);
        let mut b = built(&f.world);
        (0..f.steps)
            .map(|_| {
                b.step(&[], &Targets::default()).unwrap();
                b.read()
                    .bodies
                    .iter()
                    .flat_map(|s| s.pos.iter().chain(&s.rot).map(|v| v.to_bits()))
                    .collect()
            })
            .collect()
    };
    let (floor, apart) = (path(["grip", "m"]), path(["grip", "rubber"]));
    let first = floor.iter().zip(&apart).position(|(a, b)| a != b);
    assert_eq!(first, None);
}

fn rollback_yard() -> Value {
    let dynamic = |shape: &str, pos: [f64; 3]| json!({"kind": "dynamic", "shapes": [{"shape": shape, "contact_material": "m"}], "pose": {"pos": pos}});
    let mut bodies = serde_json::Map::new();
    for i in 0..2000 {
        let pos = [(i % 50) as f64 * 2.0, -20.0, (i / 50) as f64 * 2.0];
        bodies.insert(format!("f{i:04}"), json!({"kind": "static", "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": pos}}));
    }
    for i in 0..20 {
        bodies.insert(
            format!("d{i:02}"),
            dynamic("cube", [(i as f64) * 2.0 - 20.0, 10.0, -10.0]),
        );
    }
    for i in 0..1749 {
        bodies.insert(
            format!("i{i:04}"),
            dynamic("cube", [(i % 50) as f64 * 2.0, 20.0, (i / 50) as f64 * 2.0]),
        );
    }
    for i in 0..30 {
        bodies.insert(
            format!("w{i:02}"),
            dynamic(
                "wall",
                [5.0, (i % 5) as f64 * 1.05, (i / 5) as f64 * 1.05 - 2.6],
            ),
        );
    }
    for i in 0..200 {
        let pos = [
            (i % 20) as f64 * 3.0 - 30.0,
            3.0,
            (i / 20) as f64 * 3.0 + 40.0,
        ];
        bodies.insert(format!("a{i:03}"), json!({"kind": "dynamic", "sleep": false, "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": pos}, "velocity": {"angular": [0, 90, 0]}}));
    }
    bodies.insert("shot".into(), dynamic("plate", [3.25, 2.0, 0.0]));
    json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "substeps": 1, "gravity": [0, 0, 0], "mode": "dynamic",
        "capacity": {"bodies": 4000, "shapes": 4000, "joints": 0, "contacts": 20000, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0.3, "density": 500}},
        "shapes": {"cube": {"kind": "box", "half": [0.2, 0.2, 0.2]}, "wall": {"kind": "box", "half": [0.5, 0.5, 0.5]}, "plate": {"kind": "box", "half": [0.25, 3.0, 3.5]}},
        "bodies": bodies
    })
}

fn rollback_yard_inputs(b: &mut Rapier, s: i64, moved: &mut usize) {
    let drifters: Vec<_> = (0..20)
        .map(|i| b.handle_of(&format!("d{i:02}")).unwrap())
        .collect();
    let lift = match s % 45 {
        0 => Some(1.0),
        20 => Some(0.0),
        _ => None,
    };
    for d in drifters.iter().filter(|_| lift.is_some()) {
        b.world.bodies[*d].set_linvel(Vector::new(0.0, lift.unwrap_or(0.0), 0.0), true);
    }
    if s == 600 {
        let shot = b.handle_of("shot").unwrap();
        b.world.bodies[shot].set_linvel(Vector::new(12.0, 0.0, 0.0), true);
    }
    if s % 45 == 30 {
        let asleep = b
            .world
            .bodies
            .iter()
            .find(|(_, rb)| rb.is_dynamic() && rb.is_sleeping())
            .map(|(h, _)| h);
        if let Some(h) = asleep {
            b.world.bodies[h].set_translation(Vector::new(s as f32 * 0.01, 20.0, 0.0), false);
            assert!(
                b.world.bodies[h].is_sleeping(),
                "a body moved without waking stays asleep"
            );
            *moved += 1;
        }
    }
}

#[test]
fn filtered_rollbacks_restore_the_whole_state_while_sleeping_bodies_move_and_a_strike_renumbers_contacts(
) {
    let mut b = built(&rollback_yard());
    let mut rec = Recorder::new(9, false, RingPlant::None);
    let mut history = BTreeMap::new();
    let (mut backs, mut moved) = (0, 0);
    let run = |b: &mut Rapier, rec: &mut Recorder, s: i64, moved: &mut usize| {
        rec.keep(b, s, s as u64);
        rollback_yard_inputs(b, s, moved);
        for _ in 0..2 {
            b.step(&[], &Targets::default()).unwrap();
        }
    };
    for s in 0..720i64 {
        history.insert(s, b.state_bytes());
        run(&mut b, &mut rec, s, &mut moved);
        if s % 37 == 36 || s == 608 {
            let to = s - 5;
            rec.back(&mut b, to).unwrap().unwrap();
            assert!(
                b.state_bytes() == history[&to],
                "rolling back from step {s} to {to} restores step {to}'s whole state"
            );
            backs += 1;
            for k in to..=s {
                assert!(
                    b.state_bytes() == history[&k],
                    "re-running step {k} after the rollback gives its first run's whole state"
                );
                run(&mut b, &mut rec, k, &mut moved);
            }
        }
    }
    assert!(
        backs >= 20 && moved >= 15,
        "{backs} rollbacks and {moved} sleeping bodies moved"
    );
}

#[test]
fn a_rollback_to_the_save_after_a_lifted_body_is_disabled_restores_the_whole_state() {
    let cube = |pos: [f64; 3]| json!({"kind": "dynamic", "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": pos}});
    let doc = json!({
        "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 1, "gravity": [0, -9.81, 0], "mode": "dynamic",
        "capacity": {"bodies": 4, "shapes": 2, "joints": 0, "contacts": 64, "particles": 0},
        "backend": {"name": "rapier3d", "version": "=0.36.1"},
        "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
        "shapes": {"floor": {"kind": "box", "half": [20, 0.5, 20]}, "cube": {"kind": "box", "half": [0.5, 0.5, 0.5]}},
        "bodies": {
            "floor": {"kind": "static", "shapes": [{"shape": "floor", "contact_material": "m"}], "pose": {"pos": [0, -0.5, 0]}},
            "lifted": cube([0.0, 0.5, 0.0]),
            "resting": cube([5.0, 0.5, 0.0])
        }
    });
    let mut b = built(&doc);
    let lifted = b.handle_of("lifted").unwrap();
    let mut rec = Recorder::new(64, false, RingPlant::None);
    let mut history = BTreeMap::new();
    for s in 0..60i64 {
        history.insert(s, b.state_bytes());
        rec.keep(&mut b, s, s as u64);
        match s {
            20 => b.world.bodies[lifted].set_translation(Vector::new(0.0, 100.0, 0.0), true),
            40 => b.world.bodies[lifted].set_enabled(false),
            _ => {}
        }
        b.step(&[], &Targets::default()).unwrap();
    }
    rec.back(&mut b, 41).unwrap().unwrap();
    assert!(
        b.state_bytes() == history[&41],
        "rolling back to the first save after the lifted body was disabled restores that step's whole state"
    );
}

#[test]
fn a_poke_and_a_wind_move_the_eleventh_body_of_an_item_and_a_body_beside_a_breakable() {
    let cube = |x: usize| json!({"kind": "dynamic", "shapes": [{"shape": "cube", "contact_material": "m"}], "pose": {"pos": [2 * x, 0, 0]}});
    let row: Value = (0..11).map(|i| (format!("crate#{i}"), cube(i))).collect();
    let pane = json!({
        "pieces": "pane", "contact_material": "m", "strength": {"per_level": [1]}, "at": {"pos": [0, 5, 0]},
        "fracture": {"pieces": [{"name": "a", "hull": [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]}], "bonds": []}
    });
    let poke = |target: &str| Input {
        kind: "poke".into(),
        target: target.into(),
        data: json!({"push": [0, 1, 0]}),
    };
    for (id, nobody, bodies, breakables) in [
        ("crate#10", "crate#010", row, json!({})),
        (
            "shot",
            "shot#",
            json!({"shot": cube(0)}),
            json!({"pane": pane}),
        ),
    ] {
        let mut b = built(&json!({
            "kind": "physics.world@1", "dimensions": 3, "step_rate": 120, "substeps": 1, "gravity": [0, 0, 0], "mode": "dynamic",
            "capacity": {"bodies": 11, "shapes": 1, "joints": 0, "contacts": 0, "particles": 0},
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "contact_materials": {"m": {"friction": 0.5, "restitution": 0, "density": 1000}},
            "shapes": {"cube": {"kind": "box", "half": [0.5, 0.5, 0.5]}},
            "bodies": bodies,
            "breakables": breakables,
            "forces": {"wind": {"kind": {"uniform": {"accel": [0, 0, 3]}}, "applies_to": [id]}}
        }));
        let still = Targets::default();
        assert!(b.step(&[poke(nobody)], &still).is_err(), "{nobody}");
        b.step(&[poke(id)], &still).unwrap();
        let state = b.read().bodies.into_iter().find(|s| s.id == id).unwrap();
        let [_, poked, blown] = state.linear;
        assert!(poked > 0.0 && blown > 0.0, "{id}: {:?}", state.linear);
    }
}

mod jolt_state;
