use super::*;

/// One of the building module's kinds (Building module), built alone.
fn of_building(kind: &str) -> Option<Spec> {
    let wall = |a: [f64; 2], b: [f64; 2]| {
        item(
            "arch.wall@1",
            json!({"a": a, "b": b, "thickness": 0.2, "height": 2.7, "justify": "center", "outside": "left", "cut_height": 1.2}),
        )
    };
    let walls = json!({"w": wall([0.0, 0.0], [4.0, 0.0]), "w2": wall([4.0, 0.0], [4.0, 3.0])});
    let with = |extra: Value| {
        let mut m: Map<String, Value> = walls.as_object().cloned().unwrap_or_default();
        m.extend(extra.as_object().cloned().unwrap_or_default());
        Value::Object(m)
    };
    let rect = json!([[-1, -1], [9, -1], [9, 7], [-1, 7]]);
    // #1219: two bay frames, for the kinds that name one.
    let frame = |bays: [f64; 2]| {
        item(
            "arch.bay_frame@1",
            json!({"bays": bays, "depth_bays": [3, 3], "eave_height": 3, "column": {"diameter": 0.4}}),
        )
    };
    let framed = |extra: Value| {
        let mut m = Map::new();
        m.insert("f1".into(), frame([4.0, 4.0]));
        m.insert("f2".into(), frame([4.0, 5.0]));
        m.extend(extra.as_object().cloned().unwrap_or_default());
        Value::Object(m)
    };
    Some(match kind {
        "arch.wall@1" => Spec {
            kind: "arch.wall@1",
            module: "building",
            params: vec![
                without_default("a", "[m, m]", "m", G, json!([0, 0]), json!([0, 0.5])),
                without_default("b", "[m, m]", "m", G, json!([4, 0]), json!([4, 1])),
                ranged(
                    from_default("thickness", "m", "m", G, 0.2, 0.3),
                    0.0,
                    10.0,
                ),
                ranged(
                    from_default("height", "m", "m", G, 2.7, 3),
                    0.0,
                    1000.0,
                ),
                from_default("justify", "center | left | right", "", G, "center", "left"),
                p(
                    "outside",
                    "left | right | none",
                    "",
                    json!("none"),
                    G,
                    json!("left"),
                    json!("right"),
                ),
                ranged(
                    from_default("cut_height", "m", "m", G, 1.2, 1),
                    0.0,
                    1000.0,
                ),
                paint(),
            ],
            reads: Some(&["siblings", "children"]),
            fixture: json!({"it": wall([0.0, 0.0], [4.0, 0.0]), "w2": wall([4.0, 0.0], [4.0, 3.0])}),
        },
        "arch.opening@1" => Spec {
            kind: "arch.opening@1",
            module: "building",
            params: vec![
                without_default("wall", "wall ID", "", G, "w", "w2"),
                from_default("type", "door | window", "", G, "door", "window"),
                ranged(
                    p("at_along", "m", "m", json!(0), G, json!(1), json!(1.5)),
                    0.0,
                    1000.0,
                ),
                ranged(
                    from_default("width", "m", "m", G, 0.9, 1),
                    0.0,
                    100.0,
                ),
                ranged(
                    from_default("height", "m", "m", G, 2.1, 1.5),
                    0.0,
                    100.0,
                ),
                ranged(
                    from_default("sill", "m", "m", G, 0, 0.5),
                    0.0,
                    100.0,
                ),
                from_default("swing", "in | out", "", G, "in", "out"),
                from_default("hinge", "left | right", "", G, "left", "right"),
                ranged(
                    from_default("open", "0..1", "", G, 0, 0.5),
                    0.0,
                    1.0,
                ),
                paint(),
            ],
            reads: Some(&["refs"]),
            fixture: with(
                json!({"it": {"kind": "arch.opening@1", "parent": "w", "params": {"wall": "w", "type": "door", "at_along": 1, "width": 0.9, "height": 2.1, "sill": 0}}}),
            ),
        },
        "arch.slab@1" => Spec {
            kind: "arch.slab@1",
            module: "building",
            params: vec![
                without_default("outline", "polygon", "m", G, rect.clone(), json!([[-1, -1], [8, -1], [8, 7], [-1, 7]])),
                from_default("holes", "[polygon | item ID]", "m", G, json!([]), json!([[[1, 1], [2, 1], [2, 2], [1, 2]]])),
                ranged(
                    from_default("thickness", "m", "m", G, 0.2, 0.25),
                    0.0,
                    100.0,
                ),
                paint(),
            ],
            reads: Some(&["refs"]),
            fixture: json!({"it": item("arch.slab@1", json!({"outline": rect, "thickness": 0.2}))}),
        },
        "arch.roof@1" => Spec {
            kind: "arch.roof@1",
            module: "building",
            params: vec![
                from_default("type", "gable | hip | shed | flat | mansard | gambrel | dutch | conical | hip_ridge | hip_gable | overhang_gable | flush_gable | pyramid", "", G, "gable", "hip"),
                without_default("size", "[m, m]", "m", G, json!([4.4, 3.4]), json!([5, 3])),
                ranged(
                    from_default("pitch", "deg", "deg", G, 30, 40),
                    0.0,
                    89.0,
                ),
                ranged(
                    p("overhang", "m", "m", json!(0), G, json!(0.2), json!(0.3)),
                    0.0,
                    100.0,
                ),
                ranged(
                    from_default("parapet", "m", "m", G, 0, 0.3),
                    0.0,
                    100.0,
                ),
                // #1219: what a roof on a bay frame reads.
                without_default("frame", "frame ID", "", G, "f1", "f2"),
                ranged(
                    without_default("raise", "f32", "", G, 0.25, 0.3333),
                    0.0,
                    10.0,
                ),
                from_default("profile", "straight | folded", "", G, "straight", "folded"),
                ranged(
                    from_default("corner_rise", "m", "m", G, 0, 0.3),
                    0.0,
                    100.0,
                ),
                ranged(
                    without_default("corner_reach", "m", "m", G, 3, 2),
                    0.0,
                    1000.0,
                ),
                ranged(
                    without_default("eave_reach", "m", "m", G, 1, 1.2),
                    0.0,
                    100.0,
                ),
                paint(),
            ],
            reads: Some(&["refs", "siblings"]),
            fixture: framed(
                json!({"it": item("arch.roof@1", json!({"type": "gable", "size": [4.4, 3.4], "pitch": 30, "overhang": 0.2}))}),
            ),
        },
        "arch.bay_frame@1" => Spec {
            kind: "arch.bay_frame@1",
            module: "building",
            params: vec![
                without_default("bays", "[m] ≤ 15", "m", G, json!([4, 4]), json!([4, 5])),
                without_default("depth_bays", "[m] ≤ 8", "m", G, json!([3, 3]), json!([3, 4])),
                ranged(
                    without_default("eave_height", "m", "m", G, 3, 3.5),
                    0.0,
                    1000.0,
                ),
                without_default("column", "{diameter: m, sides?: round | 8, taper?: 0..0.1, plinth?: {height: m, width: m}}", "m", G, json!({"diameter": 0.4}), json!({"diameter": 0.5, "sides": 8, "taper": 0.05, "plinth": {"height": 0.2, "width": 0.8}})),
                from_default("omit", "[[u8, u8]]", "", G, json!([]), json!([[1, 0]])),
                ranged(
                    from_default("purlins_per_bay", "u8", "", G, 1, 2),
                    1.0,
                    4.0,
                ),
                paint(),
            ],
            reads: Some(&[]),
            fixture: json!({"it": frame([4.0, 4.0])}),
        },
        "arch.bracket@1" => Spec {
            kind: "arch.bracket@1",
            module: "building",
            params: vec![
                without_default("on", "`column` | between", "", G, "column", "between"),
                without_default("frame", "frame ID", "", G, "f1", "f2"),
                ranged(
                    without_default("steps", "u8", "", G, 2, 3),
                    1.0,
                    4.0,
                ),
                ranged(
                    without_default("reach", "m", "m", G, 0.45, 0.5),
                    0.0,
                    100.0,
                ),
                ranged(
                    without_default("height", "m", "m", G, 0.3, 0.35),
                    0.0,
                    100.0,
                ),
                paint(),
            ],
            reads: Some(&["refs", "siblings"]),
            fixture: framed(
                json!({"it": item("arch.bracket@1", json!({"on": "column", "frame": "f1", "steps": 2, "reach": 0.45, "height": 0.3}))}),
            ),
        },
        "arch.stair@1" => Spec {
            kind: "arch.stair@1",
            module: "building",
            params: vec![
                from_default("type", "straight | l | u | spiral", "", G, "straight", "l"),
                ranged(
                    p("rise", "m", "m", json!(2.7), G, json!(2.6), json!(3)),
                    0.0,
                    100.0,
                ),
                ranged(
                    from_default("width", "m", "m", G, 0.9, 1),
                    0.0,
                    100.0,
                ),
                from_default("turn", "left | right", "", G, "left", "right"),
                ranged(
                    from_default("risers", "u16", "", G, 0, 15),
                    0.0,
                    1000.0,
                ),
                ranged(
                    from_default("split", "u16", "", G, 0, 6),
                    0.0,
                    1000.0,
                ),
                from_default("rails", "none | left | right | both", "", G, "none", "both"),
                paint(),
            ],
            reads: Some(&[]),
            fixture: json!({"it": item("arch.stair@1", json!({"type": "straight", "rise": 2.6, "width": 0.9}))}),
        },
        "arch.zone@1" => Spec {
            kind: "arch.zone@1",
            module: "building",
            params: vec![
                without_default("outline", "polygon", "m", G, rect.clone(), json!([[-1, -1], [8, -1], [8, 7], [-1, 7]])),
                from_default("holes", "[polygon | item ID]", "m", G, json!([]), json!([[[1, 1], [2, 1], [2, 2], [1, 2]]])),
                p(
                    "name",
                    "text",
                    "",
                    json!(""),
                    "text",
                    json!("Room"),
                    json!("Hall"),
                ),
                without_default("floor", "level ID", "", G, "l1", "l2"),
            ],
            reads: Some(&["refs"]),
            fixture: json!({
                "l1": item("arch.level@1", json!({"elevation": 0, "height": 2.7})),
                "l2": item("arch.level@1", json!({"elevation": 3, "height": 2.7})),
                "it": item("arch.zone@1", json!({"outline": rect, "name": "Room", "floor": "l1"})),
            }),
        },
        "arch.level@1" => Spec {
            kind: "arch.level@1",
            module: "building",
            params: vec![
                from_default("elevation", "m", "m", G, 0, 3),
                ranged(
                    from_default("height", "m", "m", G, 2.7, 3),
                    0.0,
                    1000.0,
                ),
            ],
            reads: Some(&[]),
            fixture: json!({"it": item("arch.level@1", json!({"elevation": 0, "height": 2.7}))}),
        },
        "arch.guard_rail@1" => Spec {
            kind: "arch.guard_rail@1",
            module: "building",
            params: vec![
                without_default("around", "item ID", "", G, "deck", "deck2"),
                from_default("except", "[edge index]", "", G, json!([]), json!([0])),
                from_default("skip_along_walls", "bool", "", G, false, true),
                paint(),
            ],
            reads: Some(&["refs", "siblings"]),
            fixture: with(json!({
                "deck": item("arch.slab@1", json!({"outline": [[0, 0], [4, 0], [4, 3], [0, 3]], "thickness": 0.2})),
                "deck2": item("arch.slab@1", json!({"outline": [[0, 0], [5, 0], [5, 3], [0, 3]], "thickness": 0.2})),
                "it": item("arch.guard_rail@1", json!({"around": "deck"})),
            })),
        },
        "plan.sheet@1" => {
            let (a, b) = ("aa".repeat(32), "bb".repeat(32));
            Spec {
                kind: "plan.sheet@1",
                module: "building",
                params: vec![
                    without_default("image", "sha256", "", G, json!(a), json!(b)),
                    without_default("license", "{id: text, terms?, shareable?, credit?}", "", S, json!({"id": "CC0-1.0"}), json!({"id": "CC-BY-4.0"})),
                    without_default("calibrate", "{a: [px, px], b: [px, px], length: m} | {bar: [[px, px], [px, px]], length: m}", "", G, json!({"a": [0, 0], "b": [590.551, 0], "length": 5}), json!({"bar": [[0, 0], [590.551, 0]], "length": 5})),
                    from_default("origin", "[px, px]", "px", G, json!([0, 0]), json!([100, 100])),
                    ranged(from_default("page", "integer", "", G, 1, 2), 1.0, 1e6),
                    ranged(without_default("dpi", "number", "dpi", G, 150, 300), 1.0, 2400.0),
                    without_default("level", "level ID", "", G, "l1", "l2"),
                    ranged(
                        from_default("ink_below", "0..1", "", G, 0.5, 0.4),
                        0.0,
                        1.0,
                    ),
                ],
                reads: Some(&["refs"]),
                fixture: json!({
                    "l1": item("arch.level@1", json!({"elevation": 0, "height": 2.7})),
                    "l2": item("arch.level@1", json!({"elevation": 3, "height": 2.7})),
                    "it": item("plan.sheet@1", json!({"image": a, "calibrate": {"a": [0, 0], "b": [590.551, 0], "length": 5}, "level": "l1"})),
                }),
            }
        }
        _ => return None,
    })
}

/// The building module's kinds' schemas.
pub fn building() -> Vec<Spec> {
    crate::building::KINDS
        .iter()
        .filter_map(|k| of_building(k))
        .collect()
}

/// A spec's entry for the registry: every param of JSON type, which the kind's reader checks.
pub fn entry(spec: &Spec, family: &'static str, name: &'static str) -> Entry {
    let params = (spec.params.iter()).map(|q| Param {
        unit: q.unit,
        ..Param::json(q.name, q.declared(), q.default.clone())
    });
    Entry::first(family, name, params.collect())
}

/// Every spec, scene3d's then the building module's.
pub fn all() -> Vec<Spec> {
    let mut out = scene3d();
    out.extend(building());
    out.push(crate::inset::schema());
    out
}

/// The spec of `kind`.
pub fn of(kind: &str) -> Option<Spec> {
    if kind == crate::flow3d::KIND {
        return Some(crate::flow3d::spec());
    }
    of_scene3d(kind)
        .or_else(|| of_building(kind))
        .or_else(|| (kind == crate::inset::KIND).then(crate::inset::schema))
        .or_else(|| (kind == crate::bars::KIND).then(crate::bars::spec))
        .or_else(|| (kind == crate::volume::KIND).then(crate::volume::schema))
        .or_else(|| (kind == "fixture.world@1").then(crate::fixtures::world_spec))
}
