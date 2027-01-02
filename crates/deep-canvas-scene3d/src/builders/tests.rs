use super::*;
use crate::geom::encloses;
use deep_canvas::ops::{cos, rad, sin};
use serde_json::json;

fn both(kind: &str, p: Value) -> (Mesh, u64) {
    let doc = json!({"items": {}});
    let ctx = Ctx::bare(&doc, "");
    (
        build(kind, &p, &ctx).unwrap(),
        estimate(kind, &p, &ctx).unwrap(),
    )
}

#[test]
fn declared_counts_equal_built_counts() {
    for (kind, p) in [
        ("slab@1", json!({"size": [1, 2, 3]})),
        ("slab@1", json!({"size": [1, 1, 1], "radius": 0.1})),
        (
            "lathe@1",
            json!({"outline": [[0.5, 0], [0.5, 2]], "segments": 16}),
        ),
        (
            "lathe@1",
            json!({"outline": [[0.5, 0], [0, 1]], "segments": 16}),
        ),
        (
            "lathe@1",
            json!({"outline": [[0.5, 0], [0.5, 1]], "sweep": 180, "caps": "cut"}),
        ),
        (
            "lathe@1",
            json!({"outline": [[0.12, 0], [0.08, 0.8]], "segments": 6, "shade": "flat"}),
        ),
        ("ball@1", json!({"radius": 1, "segments": 32})),
        (
            "ball@1",
            json!({"radius": 1, "tessellation": "geodesic", "detail": 2}),
        ),
        (
            "extrude@1",
            json!({"outline": [[0, 0], [2, 0], [2, 1], [0, 1]], "holes": [[[0.5, 0.25], [1.5, 0.25], [1.5, 0.75], [0.5, 0.75]]], "depth": 0.5}),
        ),
        (
            "tube@1",
            json!({"path": [[0, 0, 0], [0, 2, 0]], "radius": 0.5, "caps": "round"}),
        ),
        (
            "coil@1",
            json!({"radius": 0.5, "pitch": 0.2, "wire": 0.05, "turns": 3}),
        ),
        (
            "plate@1",
            json!({"grid": [4, 3], "size": [2, 1.5], "two_sided": true}),
        ),
        ("display@1", json!({"size": [0.6, 0.4], "bezel": 0.02})),
    ] {
        let (m, n) = both(kind, p.clone());
        assert_eq!(m.positions.len() as u64, n, "{kind} {p}");
    }
}

#[test]
fn a_shape_with_an_inside_encloses_it_and_a_sheet_of_one_side_or_two_does_not() {
    let square = json!([[0, 0], [2, 0], [2, 1], [0, 1]]);
    let hole = json!([[0.5, 0.25], [1.5, 0.25], [1.5, 0.75], [0.5, 0.75]]);
    let solids = [
        ("slab@1", json!({"size": [1, 2, 3], "bevel": 0.05})),
        (
            "lathe@1",
            json!({"outline": [[0.5, 0], [0, 1]], "segments": 16}),
        ),
        (
            "lathe@1",
            json!({"outline": [[0.5, 0], [0.5, 1]], "sweep": 180, "caps": "cut"}),
        ),
        ("ball@1", json!({"radius": 1, "segments": 32})),
        (
            "ball@1",
            json!({"radius": 1, "tessellation": "geodesic", "detail": 2}),
        ),
        (
            "extrude@1",
            json!({"outline": square, "holes": [hole], "depth": 0.5}),
        ),
        (
            "tube@1",
            json!({"path": [[0, 0, 0], [0, 2, 0]], "radius": 0.5, "caps": "round"}),
        ),
        (
            "coil@1",
            json!({"radius": 0.5, "pitch": 0.2, "wire": 0.05, "turns": 3}),
        ),
        (
            "hull@1",
            json!({"points": [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]}),
        ),
        (
            "surface@1",
            json!({"zero": "x*x + y*y + z*z - 0.25", "box": [[-0.6, 0.6], [-0.6, 0.6], [-0.6, 0.6]]}),
        ),
    ];
    let wave = json!({"x": "u", "y": "0.1 * sin(3 * u) * v", "z": "v"});
    let sheets = [
        ("plate@1", json!({"grid": [4, 3], "size": [2, 1.5]})),
        (
            "plate@1",
            json!({"grid": [4, 3], "size": [2, 1.5], "two_sided": true}),
        ),
        (
            "surface@1",
            json!({"fn": wave, "u": [0, 1], "v": [0, 1], "max": [16, 16]}),
        ),
    ];
    let cases = (solids.map(|s| (s, true)).into_iter()).chain(sheets.map(|s| (s, false)));
    for ((kind, p), inside) in cases {
        let (m, _) = both(kind, p.clone());
        assert_eq!(encloses(&m, &[&m]), inside, "{kind} {p}");
    }
    let (mut bricks, _) = both("slab@1", json!({"size": [1, 1, 1]}));
    let beside = bricks.mapped(|q| [q[0] + 1.0, q[1], q[2]], |_, n| n);
    bricks.append(&beside, "");
    assert!(
        encloses(&bricks, &[&bricks]),
        "two bricks that share a face"
    );
}

#[test]
fn a_flaw_in_a_mesh_leaves_it_closed_and_an_opening_does_not() {
    let (ball, _) = both("ball@1", json!({"radius": 1, "segments": 32}));
    let middle = ball.indices.len() / 6 * 3;
    let mut torn = ball.clone();
    torn.indices.drain(middle..middle + 3);
    let mut doubled = ball.clone();
    doubled.indices.extend_from_within(middle..middle + 3);
    let (mut notched, _) = both("slab@1", json!({"size": [1, 1, 1]}));
    let [a, b, c] = [0, 1, 2].map(|k| notched.indices[k]);
    let [p, q] = [a, b].map(|v| notched.positions[v as usize]);
    let between = notched.vertex(scale(add(p, q), 0.5), notched.normals[a as usize]);
    notched.indices.splice(..3, [a, between, c, between, b, c]);
    for (flaw, m) in [
        ("a missing triangle", &torn),
        ("a triangle drawn twice", &doubled),
        ("a corner on one side of an edge", &notched),
    ] {
        assert!(encloses(m, &[m]), "{flaw} opens a solid");
    }
    let bottle = json!([
        [0, 0],
        [0.0375, 0],
        [0.0375, 0.2],
        [0.01, 0.22],
        [0.01, 0.25]
    ]);
    for (kind, p) in [
        ("lathe@1", json!({"outline": bottle, "caps": "none"})),
        (
            "tube@1",
            json!({"path": [[0, 0, 0], [0, 2, 0]], "radius": 0.05, "caps": "none"}),
        ),
    ] {
        let (m, _) = both(kind, p.clone());
        assert!(!encloses(&m, &[&m]), "{kind} {p} is open");
    }
}

#[test]
fn an_items_open_pieces_are_judged_without_its_closed_ones() {
    let (ball, _) = both("ball@1", json!({"radius": 1, "segments": 32}));
    let middle = ball.indices.len() / 6 * 3;
    let (mut lid, mut bowl) = (ball.clone(), ball.clone());
    lid.indices.truncate(middle);
    bowl.indices.drain(..middle);
    for half in [&lid, &bowl] {
        assert!(!encloses(half, &[half]), "half a ball");
        assert!(encloses(half, &[&lid, &bowl]), "a half beside the other");
    }
    let (label, _) = both("plate@1", json!({"grid": [1, 1], "size": [0.05, 0.05]}));
    let bottle = [&ball, &label];
    assert!(encloses(&ball, &bottle) && !encloses(&label, &bottle));
}

/// Welded on a 1e-6 m grid: each closed part's open edges and V − E + F.
fn closed_parts(m: &Mesh) -> Vec<(String, usize, i64, u32)> {
    let key = |p: V3| p.map(|x| (x / 1e-6).round() as i64);
    let mut ids = std::collections::BTreeMap::new();
    let at: Vec<usize> = m
        .positions
        .iter()
        .map(|p| {
            let n = ids.len();
            *ids.entry(key(*p)).or_insert(n)
        })
        .collect();
    m.closed
        .iter()
        .map(|(name, (tris, genus))| {
            let mut edges = std::collections::BTreeMap::new();
            let mut verts = std::collections::BTreeSet::new();
            let mut faces = 0i64;
            for &t in tris {
                let v = [0, 1, 2].map(|j| at[m.indices[3 * t as usize + j] as usize]);
                if v[0] == v[1] || v[1] == v[2] || v[0] == v[2] {
                    continue;
                }
                faces += 1;
                for j in 0..3 {
                    let (a, b) = (v[j], v[(j + 1) % 3]);
                    verts.insert(a);
                    *edges.entry((a.min(b), a.max(b))).or_insert(0) += 1;
                }
            }
            let open = edges.values().filter(|n| **n != 2).count();
            let chi = verts.len() as i64 - edges.len() as i64 + faces;
            (name.clone(), open, chi, *genus)
        })
        .collect()
}

#[test]
fn the_issues_builder_params_change_the_mesh_keep_their_count_and_stay_watertight() {
    let doc = json!({"items": {"rail": {"kind": "curve@1", "params": {"points": [[0, 0, 0], [2, 0, 0], [2, 0, 2]]}}}});
    let ctx = Ctx::bare(&doc, "it");
    for (kind, plain, p) in [
        (
            "slab@1",
            json!({"size": [2, 0.2, 1]}),
            json!({"size": [2, 0.2, 1], "bevel": 0.05}),
        ),
        (
            "slab@1",
            json!({"size": [2, 0.2, 1]}),
            json!({"size": [2, 0.2, 1], "groove": {"depth": 0.05, "width": 0.2}}),
        ),
        (
            "slab@1",
            json!({"size": [2, 0.2, 1]}),
            json!({"size": [2, 0.2, 1], "along": {"path": "rail", "from": 0.25, "to": 0.9}}),
        ),
        (
            "lathe@1",
            json!({"outline": [[0.5, 0], [0.5, 1]], "segments": 16}),
            json!({"outline": [[0.5, 0], [0.5, 1]], "segments": 16, "ribs": {"count": 8, "depth": 0.05, "span": 0.5}}),
        ),
        (
            "lathe@1",
            json!({"outline": [[0.5, 0], [0.5, 1]], "segments": 16}),
            json!({"outline": [[0.5, 0], [0.5, 1]], "segments": 16, "thread": {"pitch": 0.2, "depth": 0.02}}),
        ),
        (
            "lathe@1",
            json!({"outline": [[0.5, 0], [0.5, 1]], "segments": 16}),
            json!({"outline": [[0.5, 0], [0.5, 1]], "rim": [[1, 0], [0, 1], [-1, 0], [0, -1]]}),
        ),
        (
            "extrude@1",
            json!({"outline": [[0, 0], [2, 0], [2, 1], [0, 1]], "depth": 0.5}),
            json!({"outline": [[0, 0], [2, 0], [2, 1], [0, 1]], "depth": {"from": 0.1, "to": 0.6, "up": [0, 1, 1]}, "bevel": 0.05}),
        ),
        (
            "tube@1",
            json!({"path": "rail", "radius": 0.1}),
            json!({"path": "rail", "radius": 0.1, "bend": 0.4}),
        ),
    ] {
        let (a, b) = (
            build(kind, &plain, &ctx).unwrap(),
            build(kind, &p, &ctx).unwrap(),
        );
        assert_ne!(
            a.positions, b.positions,
            "{kind} {p}: the param moves the mesh"
        );
        assert_eq!(
            b.positions.len() as u64,
            estimate(kind, &p, &ctx).unwrap(),
            "{kind} {p}: declared = built"
        );
        let parts = closed_parts(&b);
        assert!(!parts.is_empty(), "{kind} {p}: a closed part");
        for (name, open, chi, genus) in parts {
            assert_eq!(
                (open, chi),
                (0, 2 - 2 * i64::from(genus)),
                "{kind} {p} part {name}"
            );
        }
    }
    let field = json!({"grid": [4, 3], "size": [2, 1.5], "height": {"noise": {"amplitude": 0.2, "scale": 0.5, "seed": 3}}});
    let flat = build("plate@1", &json!({"grid": [4, 3], "size": [2, 1.5]}), &ctx).unwrap();
    let hilly = build("plate@1", &field, &ctx).unwrap();
    assert_ne!(
        flat.positions, hilly.positions,
        "a height field lifts the plate"
    );
    assert_eq!(
        hilly.positions.len() as u64,
        estimate("plate@1", &field, &ctx).unwrap()
    );
    let bands = build("lathe@1", &json!({"outline": [[0.5, 0], [0.5, 1]], "bands": [{"y0": 0, "y1": 0.5, "material": "wood"}]}), &ctx).unwrap();
    assert!(
        !bands.parts["band.0"].is_empty(),
        "a band names the triangles between its heights"
    );
}

#[test]
fn builders_return_anchors_values_attributes_and_points_on_their_faces_seeded_by_id() {
    let doc = json!({"items": {}});
    let p = json!({"size": [2, 1, 1], "scatter": {"count": 50}});
    let at = |id: &'static str| build("slab@1", &p, &Ctx::bare(&doc, id)).unwrap();
    let (a, again, other) = (at("a"), at("a"), at("b"));
    assert_eq!(a.anchors["top"][0], [0.0, 1.0, 0.0]);
    assert_eq!(a.anchors["bottom"][0], [0.0, 0.0, 0.0]);
    assert!((a.values["area"] - 10.0).abs() < 1e-9 && (a.values["volume"] - 2.0).abs() < 1e-9);
    assert_eq!(a.uv0.len(), a.positions.len());
    assert_eq!(a.attributes["height"].len(), a.positions.len());
    let pts = |m: &Mesh| m.outputs["points"].as_array().unwrap().clone();
    assert_eq!(pts(&a).len(), 50);
    assert_eq!(pts(&a), pts(&again), "one ID lays out one set of points");
    assert_ne!(pts(&a), pts(&other), "another ID another");
    for q in pts(&a) {
        let q: Vec<f64> = q
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_f64().unwrap())
            .collect();
        let on = (q[0].abs() - 1.0).abs() < 1e-9
            || q[1].abs() < 1e-9
            || (q[1] - 1.0).abs() < 1e-9
            || (q[2].abs() - 0.5).abs() < 1e-9;
        assert!(on, "{q:?} lies on a face");
    }
    let tube = build(
        "tube@1",
        &json!({"path": [[0, 0, 0], [0, 2, 0]], "radius": 0.1}),
        &Ctx::bare(&doc, "t"),
    )
    .unwrap();
    assert_eq!(
        (tube.anchors["start"][0], tube.anchors["end"][0]),
        ([0.0, 0.0, 0.0], [0.0, 2.0, 0.0])
    );
}

#[test]
fn a_swept_square_shades_each_side_flat_with_hard_corners() {
    // An off-centre bar with a hole, swept along a straight line: every side is flat.
    let doc = json!({"items": {"c": {"kind": "curve@1",
        "params": {"points": [[0, 0, 0], [0, 0, 1]], "mode": "linear"}}}});
    let p = json!({"outline": [[0, 0], [0.1, 0], [0.1, 0.04], [0, 0.04]],
        "holes": [[[0.02, 0.01], [0.04, 0.01], [0.04, 0.03], [0.02, 0.03]]],
        "along": {"curve": "c", "rings": 4}});
    let ctx = Ctx::bare(&doc, "bar");
    let m = build("extrude@1", &p, &ctx).unwrap();
    assert_eq!(
        estimate("extrude@1", &p, &ctx).unwrap(),
        m.positions.len() as u64
    );
    for t in 0..m.triangles() {
        let ids = [0, 1, 2].map(|j| m.indices[3 * t + j] as usize);
        let [a, b, c] = ids.map(|i| m.positions[i]);
        let face = unit(cross(sub(b, a), sub(c, a)));
        for i in ids {
            let n = m.normals[i];
            assert!(
                dot(n, face) > 1.0 - 1e-9,
                "triangle {t}: vertex {i} at {:?} has normal {n:?}, its face {face:?}",
                m.positions[i]
            );
        }
    }
}

#[test]
fn a_uv_ball_of_32_has_561_vertices_and_a_geodesic_icosahedron_at_detail_2_has_540() {
    assert_eq!(both("ball@1", json!({"radius": 1, "segments": 32})).1, 561);
    assert_eq!(
        both(
            "ball@1",
            json!({"radius": 1, "tessellation": "geodesic", "base": "icosa", "detail": 2})
        )
        .1,
        540
    );
}

fn text_outlines() -> deep_canvas::registry::SealedOutline {
    deep_canvas::registry::SealedOutline {
        entry: "text".into(),
        module: "text".into(),
        form: "text".into(),
        fill: deep_canvas_marks::outline_sources::text_fill,
    }
}

fn bevel_of(m: &Mesh, part: &str, up: usize) -> f64 {
    let corners = (m.closed[part].0.iter()).flat_map(|t| (0..3).map(move |k| *t as usize * 3 + k));
    let heights: Vec<f64> = corners
        .map(|i| m.positions[m.indices[i] as usize][up])
        .collect();
    let far = heights.iter().copied().fold(f64::MIN, f64::max);
    let below = heights.into_iter().filter(|h| *h < far);
    far - below.fold(f64::MIN, f64::max)
}

fn cap(m: &Mesh, part: &str, height: f64) -> Vec<[V3; 3]> {
    (m.closed.get(part).iter().flat_map(|(tris, _)| tris))
        .map(|t| [0, 1, 2].map(|k| m.positions[m.indices[*t as usize * 3 + k] as usize]))
        .filter(|t| t.iter().all(|p| p[2] == height))
        .collect()
}

fn held(cap: &[[V3; 3]], p: V2) -> bool {
    cap.iter().any(|t| {
        let turns = [0, 1, 2].map(|k| {
            let (a, b) = (t[k], t[(k + 1) % 3]);
            (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        });
        turns.iter().all(|s| *s >= 0.0) || turns.iter().all(|s| *s <= 0.0)
    })
}

#[test]
fn every_character_in_depth_is_closed_and_fills_what_its_outline_fills() {
    let doc = json!({"items": {}});
    let outlines = [text_outlines()];
    let ctx = Ctx {
        doc: &doc,
        id: "",
        plants: Plants::default(),
        outlines: &outlines,
        planted: None,
        pool: None,
    };
    let printable: String = (33u8..127).map(char::from).collect();
    let body = [400, 700].into_iter().flat_map(|weight| {
        [0.0, 0.018, 0.025, 0.06].map(|bevel| (printable.as_str(), "body", weight, 0.01, bevel))
    });
    let mut wrong = Vec::new();
    for (text, font, weight, flatten, bevel) in body.chain([("nmJ[z", "hand", 400, 0.001, 0.03)]) {
        let p = json!({"outline": {"text": text, "font": font, "size": 1, "weight": weight}, "flatten": flatten, "depth": 0.1, "bevel": bevel});
        let o = outlines_of(&p, &ctx).unwrap();
        let m = build("extrude@1", &p, &ctx).unwrap();
        let mut glyphs = std::collections::BTreeMap::<String, Vec<_>>::new();
        for c in &o.contours {
            glyphs.entry(c.of.clone()).or_default().push(c.clone());
        }
        assert!(glyphs.len() * 7 >= text.len() * 6, "{}", glyphs.len());
        for (part, open, ..) in closed_parts(&m) {
            if open > 0 {
                wrong.push(format!(
                    "{part} at {font} {weight}, {bevel}: {open} open edges"
                ));
            }
            if bevel > 0.0 && bevel_of(&m, &part, 2) > bevel + 1e-9 {
                wrong.push(format!("{part} at {font} {weight}, {bevel}: no bevel"));
            }
        }
        for (of, contours) in glyphs {
            let part = of.split(' ').next().unwrap();
            let (back, face) = (cap(&m, part, 0.0), cap(&m, part, 0.1));
            let across = |k: usize| {
                let of = contours.iter().flat_map(|c| &c.points).map(|p| p[k]);
                of.fold((f64::MAX, f64::MIN), |(lo, hi), x| (lo.min(x), hi.max(x)))
            };
            let ((x0, x1), (y0, y1)) = (across(0), across(1));
            let glyph = deep_canvas::outline::Outlines {
                contours,
                rules: o.rules.clone(),
            };
            let deep = |[x, y]: V2| {
                (0..48).map(|k| rad(f64::from(k) * 7.5)).all(|turn| {
                    glyph.covers([x + 2.0 * bevel * cos(turn), y + 2.0 * bevel * sin(turn)])
                })
            };
            let missed = (0..576)
                .map(|k| [f64::from(k % 24) + 0.4142, f64::from(k / 24) + 0.4142])
                .map(|[x, y]| [x0 + (x1 - x0) * x / 24.0, y0 + (y1 - y0) * y / 24.0])
                .filter(|p| match glyph.covers(*p) {
                    true => !held(&back, *p) || (!held(&face, *p) && deep(*p)),
                    false => held(&back, *p) || held(&face, *p),
                })
                .count();
            if missed > 0 {
                wrong.push(format!("{of} at {font} {weight}, {bevel}: {missed} of 576"));
            }
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
}

fn far_corners(outline: Value) -> (f64, std::collections::BTreeSet<[i64; 2]>) {
    let p = json!({"outline": outline, "depth": 0.1, "bevel": 0.05});
    let declared = layered_count(&extrude_shape(&p).unwrap().0);
    let (m, _) = both("extrude@1", p);
    assert_eq!(declared, (m.positions.len() as u64, m.triangles() as u64));
    let (_, open, ..) = closed_parts(&m)[0];
    assert_eq!(open, 0, "{outline}");
    let walls = m.positions.iter().map(|p| p[2]).filter(|z| *z < 0.1);
    let far = m.positions.iter().filter(|p| p[2] == 0.1);
    (
        0.1 - walls.fold(0.0, f64::max),
        far.map(|p| [p[0], p[1]].map(|x| (x * 1e9).round() as i64))
            .collect(),
    )
}

#[test]
fn a_side_the_bevel_eats_leaves_its_neighbours_meeting_in_one_corner() {
    let whole = far_corners(json!([[0, 0], [1, 0], [1, 1], [0, 1]]));
    let cut = far_corners(json!([[0, 0], [1, 0], [1, 0.99], [0.99, 1], [0, 1]]));
    assert_eq!(cut, whole);
}

#[test]
fn an_outline_that_ends_where_it_starts_keeps_its_bevel() {
    let open = far_corners(json!([[0, 0], [1, 0], [1, 1], [0, 1]]));
    let closed = far_corners(json!([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]));
    assert_eq!(closed, open);
}

#[test]
fn a_slab_with_round_corners_keeps_its_face_and_its_bevel() {
    for (size, radius, bevel) in [
        ([1.0, 1.0, 1.0], 0.1, 0.1),
        ([1.0, 0.2, 1.0], 0.5, 0.05),
        ([1.0, 0.2, 2.0], 0.5, 0.05),
    ] {
        let p = json!({"size": size, "radius": radius, "bevel": bevel});
        let (m, _) = both("slab@1", p);
        let (part, open, ..) = &closed_parts(&m)[0];
        let width = bevel_of(&m, part, 1);
        assert_eq!(*open, 0, "{size:?}");
        assert!((width - bevel).abs() < 1e-9, "{size:?}: {width} of {bevel}");
    }
}

#[test]
fn a_blade_with_a_hair_wide_end_is_bevelled_like_one_with_a_point() {
    let tip = |outline: Value| far_corners(outline).1.into_iter().map(|p| p[0]).max();
    let point = tip(json!([[0, -0.1], [1, 0], [0, 0.1]])).unwrap();
    let blunt = tip(json!([[0, -0.1], [1, -5e-5], [1, 5e-5], [0, 0.1]])).unwrap();
    assert!((point - blunt).abs() < 1_000_000, "{point} and {blunt}");
}

#[test]
fn a_hole_near_a_tip_stays_inside_the_far_face() {
    let dot: Vec<V2> = (0..24)
        .map(|k| rad(f64::from(k) * 15.0))
        .map(|turn| [0.12 + 0.016 * cos(turn), 0.016 * sin(turn)])
        .collect();
    let tip = json!([[0, 0], [1, -0.268], [1, 0.268]]);
    let plate = json!([[-1, -1], [2, -1], [2, 1], [-1, 1]]);
    let around_a_tip = json!([
        [-0.2, -0.6],
        [1, -0.6],
        [1, -0.268],
        [0, 0],
        [1, 0.268],
        [1, 0.6],
        [-0.2, 0.6]
    ]);
    for (outline, holes) in [(tip, json!([dot])), (plate, json!([around_a_tip, dot]))] {
        let p = json!({"outline": outline, "holes": holes, "depth": 0.15, "bevel": 0.05});
        let (m, _) = both("extrude@1", p);
        let (part, open, ..) = &closed_parts(&m)[0];
        let width = bevel_of(&m, part, 2);
        assert_eq!(*open, 0, "{outline}");
        assert!((0.007..0.008).contains(&width), "{outline}: {width}");
    }
}

#[test]
fn a_part_too_thin_for_its_bevel_takes_the_widest_it_holds() {
    let arm = json!([
        [0, 0],
        [0.4, 0],
        [0.4, 0.18],
        [1, 0.18],
        [1, 0.22],
        [0.4, 0.22],
        [0.4, 0.4],
        [0, 0.4]
    ]);
    for (outline, holds) in [
        (arm, 0.02),
        (json!([[0, 0], [1, 0], [1, 0.06], [0, 0.06]]), 0.03),
    ] {
        let (width, _) = far_corners(outline);
        assert!(
            (0.98 * holds..=holds).contains(&width),
            "{width} of {holds}"
        );
    }
}

#[test]
fn letters_that_touch_stay_parts_of_their_own() {
    let doc = json!({"items": {}});
    let outlines = [text_outlines()];
    let ctx = Ctx {
        doc: &doc,
        id: "",
        plants: Plants::default(),
        outlines: &outlines,
        planted: None,
        pool: None,
    };
    let p = json!({"outline": {"text": "Jazz", "font": "hand", "size": 1}, "depth": 0.1});
    let parts = closed_parts(&build("extrude@1", &p, &ctx).unwrap());
    let open: Vec<(String, usize)> = (parts.into_iter())
        .map(|(part, open, ..)| (part, open))
        .collect();
    assert_eq!(open, [0, 1, 2, 3].map(|k| (format!("glyph{k}"), 0)));
}

#[test]
fn an_extrude_has_the_same_true_shape_with_its_bevel_written_as_none_or_left_out() {
    let shape = |bevel: Value| {
        let mut p = json!({"outline": [[0, 0], [1, 0], [1, 1], [0, 1]], "depth": 0.1});
        if !bevel.is_null() {
            p["bevel"] = bevel;
        }
        both("extrude@1", p).0.true_shape
    };
    let left_out = shape(Value::Null);
    assert!(left_out[0].get("prism").is_some(), "{left_out:?}");
    assert_eq!(shape(json!(0)), left_out);
}

#[test]
fn a_tube_has_the_same_true_shape_with_its_default_radius_written_or_left_out() {
    let path = json!([[0, 0, 0], [0, 1, 0]]);
    let shape = json!([{"capsules": {"path": path, "radius": 0.05}}]);
    for params in [
        json!({"path": path, "radius": 0.05}),
        json!({"path": path}),
    ] {
        let built = both("tube@1", params.clone()).0;
        assert_eq!(json!(built.true_shape), shape, "{params}");
    }
}
