use super::*;

fn probe_a_second_after_a_ball_dropped_from(height: f64) -> Value {
    let mut played = a_ball_dropped_from(height, "2s");
    played.frame(FLICKS);
    Value::Object(played.probe())
}

fn plays(doc: &Value, read: &dyn Fn(&str) -> Option<Vec<u8>>) -> Played {
    let sealed: &'static Sealed =
        // fixed: a test build's sealed module set for this piece, made once a call
        Box::leak(Box::new(crate::seal::sealed().expect("the sealed set")));
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let clean = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    let look = deep_canvas_marks::look::resolve(&clean, &bundled).expect("it resolves");
    Played::new(sealed, doc, &[], read, look).expect("plays")
}

fn a_ball_dropped_from(height: f64, span: &str) -> Played {
    let bytes = include_bytes!("../../../deep-show/gallery/physics_01_ferry.wasm").to_vec();
    let sha = sha256_hex(&bytes);
    let read = |s: &str| (s == sha).then(|| bytes.clone());
    let doc = json!({"format": 1, "profile": "board", "seed": 1075, "title": "Drop",
        "description": "A ball that falls onto a slab, and a logic item that reads their contact.",
        "size": [64, 36], "transport": {"span": span, "frame_rate": [60, 1]},
        "items": {"game": {"id": "game", "kind": "logic@1", "name": "Game", "order": "a1", "params": {
            "program": sha, "reads": ["drop.occurrences"],
            "writes": {"won": {"type": "i32"}, "lost": {"type": "i32"}}}}},
        "worlds": {"drop": {"kind": "physics.world@1", "dimensions": 3, "step_rate": 60,
            "backend": {"name": "rapier3d", "version": "=0.36.1"},
            "capacity": {"bodies": 4, "shapes": 4, "joints": 0, "contacts": 8, "particles": 0},
            "contact_materials": {"m": {"restitution": 0, "density": 1000}},
            "shapes": {"ball": {"kind": "sphere", "radius": 0.1},
                       "slab": {"kind": "box", "half": [5, 0.5, 5]}},
            "bodies": {"floor": {"kind": "static", "shapes": [{"shape": "slab", "contact_material": "m"}],
                                 "pose": {"pos": [0, -0.5, 0]}},
                       "ball": {"kind": "dynamic", "shapes": [{"shape": "ball", "contact_material": "m"}],
                                "pose": {"pos": [0, height, 0]}}}}}});
    plays(&doc, &read)
}

#[test]
fn a_piece_ended_at_its_span_names_the_step_taken_there() {
    let mut played = a_ball_dropped_from(60.0, "1s");
    let probe = |played: &mut Played, t: i64| {
        played.frame(t);
        let probe = played.probe();
        (probe["step"].clone(), probe["step_hash"].clone())
    };
    let before = probe(&mut played, FLICKS - 1);
    let (step, hash) = probe(&mut played, FLICKS);
    assert_eq!(step, json!(60), "the step at the span");
    assert!(
        hash["game"].is_string() && hash["drop"].is_string(),
        "{hash}"
    );
    assert_ne!(hash, before.1, "the step at the span is taken");
}

#[test]
fn a_piece_ended_at_its_span_probes_the_values_there() {
    let x_a_second_in = |span: &str| {
        let doc = json!({"format": 1, "profile": "board", "title": "Clock",
            "description": "A box a clock moves fast.", "size": [64, 36],
            "transport": {"span": span, "frame_rate": [60, 1]},
            "items": {"box": {"id": "box", "kind": "rect@1", "name": "Box", "order": "a1",
                "at": {"pos": [9, 0, 0]},
                "params": {"box": [0, 0, 4, 4], "radius": 0, "paint": {"fill": {"role": "ink"}}}}},
            "drivers": {"x": {"target": "items/box/at/pos/0", "expr": "1000000 * t - 1000000",
                "vars": {"t": "time"}}}});
        let mut played = plays(&doc, &|_| None);
        played.frame(FLICKS);
        played.probe()["values"]["items/box/at/pos/0"].as_f64()
    };
    assert_eq!(x_a_second_in("2s"), Some(0.0), "a longer piece's clock");
    assert_eq!(x_a_second_in("1s"), Some(0.0), "the clock at the span");
}

#[test]
fn a_logic_item_steps_on_the_occurrences_of_the_world_it_reads() {
    let landed = &probe_a_second_after_a_ball_dropped_from(0.6)["step_hash"]["game"];
    let falling = &probe_a_second_after_a_ball_dropped_from(60.0)["step_hash"]["game"];
    assert!(landed.is_string(), "the item has a step hash: {landed}");
    assert_ne!(
        landed, falling,
        "the item that read the ball's landing steps on to another state than the one that read nothing"
    );
}

#[test]
fn a_logic_items_values_read_the_occurrences_of_the_world_it_reads() {
    let landed = &probe_a_second_after_a_ball_dropped_from(0.6)["values"]["game.won"];
    let falling = &probe_a_second_after_a_ball_dropped_from(60.0)["values"]["game.won"];
    assert_eq!(
        (landed, falling),
        (&json!(1), &json!(0)),
        "the item's values read the ball's landing on the slab a second in, and no landing from 60 m"
    );
}
