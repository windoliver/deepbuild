use super::*;

/// #2013's garden: the vase rests on the table's top, the scatter keeps its distance and its
/// margin and stays off the table, no two elements' bounds pass into each other, and the
/// same garden with its items listed the other way round scatters the same.
#[test]
fn the_scattered_garden_rests_its_vase_and_prunes_its_shrubs() {
    let doc = crate::module::garden();
    let placed = placed_at(&doc, 0).unwrap();
    let vase = placed.iter().find(|(id, _, _)| id == "vase").unwrap();
    assert!(
        (vase.2[1][3] - 0.75).abs() < 1e-8 && vase.2[0][3] == 0.2,
        "{:?}",
        vase.2
    );
    let rows = elements_at(&doc, 0, "shrubs", None).unwrap().unwrap();
    assert!(rows.len() > 40, "{}", rows.len());
    // An element's bounds on the ground: its prototype's square, turned by its yaw.
    let half = |r: &crate::distribute::Row| {
        let (c, s) = (cos(rad(r.yaw)).abs(), sin(rad(r.yaw)).abs());
        (if r.proto == 0 { 0.45 } else { 0.1 }) * (c + s)
    };
    assert!(rows.iter().any(|r| r.proto == 0) && rows.iter().any(|r| r.proto == 1));
    for (i, a) in rows.iter().enumerate() {
        assert!(
            a.pos[0].abs() <= 4.5 && a.pos[2].abs() <= 4.5 && a.pos[1] == 0.0,
            "{:?}",
            a.pos
        );
        assert!(
            a.pos[0].abs() > 0.6 || a.pos[2].abs() > 0.4,
            "in the table: {:?}",
            a.pos
        );
        for b in &rows[i + 1..] {
            let d = [(a.pos[0] - b.pos[0]).abs(), (a.pos[2] - b.pos[2]).abs()];
            assert!(d[0] * d[0] + d[1] * d[1] >= 0.25);
            let clear = half(a) + half(b) - 1e-9;
            assert!(
                d[0] >= clear || d[1] >= clear,
                "{} and {} pass into each other",
                a.id,
                b.id
            );
        }
    }
    let mut reversed = doc.clone();
    let items: Vec<(String, Value)> = doc["items"]
        .as_object()
        .unwrap()
        .iter()
        .rev()
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    reversed["items"] = Value::Object(items.into_iter().collect());
    assert_eq!(
        elements_at(&reversed, 0, "shrubs", None).unwrap().unwrap(),
        rows
    );
    // A rest with nothing under it reports no support and leaves its owner where it was.
    let mut lost = doc.clone();
    lost["items"]["vase"]["at"]["pos"] = serde_json::json!([4.0, 2.0, 4.0]);
    let (rested, problems) = rested_at(&lost, 0, Rests::All).unwrap();
    assert!(rested.is_empty());
    assert_eq!(
        problems,
        vec![Refused {
            code: "no_support",
            path: "constraints/rest".into()
        }]
    );
    // On a collection it rests on the first surface of any member; on the ground, on y 0.
    lost["collections"] = serde_json::json!({"floor": {"members": ["ground", "table"]}});
    lost["constraints"]["rest"]["on"] = serde_json::json!("floor");
    assert_eq!(
        rested_at(&lost, 0, Rests::All).unwrap().0["vase"].0,
        [4.0, 0.0, 4.0]
    );
    lost["constraints"]["rest"]["on"] = serde_json::json!("ground");
    lost["constraints"]["rest"]["offset"] = serde_json::json!(0.25);
    assert_eq!(
        rested_at(&lost, 0, Rests::All).unwrap().0["vase"].0,
        [4.0, 0.25, 4.0]
    );
    // In an assembly turned a quarter about +Z (#504), down is the owner's own −x: a box
    // written at the world's (0.2, 2, 0.1) rests on the table's top, 0.1 m under its centre.
    let mut turned = doc.clone();
    turned["assemblies"] = serde_json::json!({"tray": {"at": {"rot": [0, 0, 90]}}});
    turned["items"]["vase"] = serde_json::json!({"id": "vase", "kind": "mark.box@1", "name": "Vase", "order": "a3",
        "parent": "tray", "params": {"size": [0.2, 0.3, 0.2]}, "at": {"pos": [2.0, -0.2, 0.1]}});
    let at = rested_at(&turned, 0, Rests::All).unwrap().0["vase"].0;
    assert!(
        (at[0] - 0.85).abs() < 1e-6 && (at[1] + 0.2).abs() < 1e-6 && (at[2] - 0.1).abs() < 1e-6,
        "{at:?}"
    );
    // A channel on the owner's position is refused as a second writer, naming both.
    lost["channels"] = serde_json::json!({"lift": {"target": "items/vase/at/pos/1", "type": "f32",
        "keys": {"k0": {"t": "0s", "value": 2, "interp": "linear"}, "k1": {"t": "1s", "value": 3, "interp": "linear"}}}});
    let refusal = rested_at(&lost, 0, Rests::All).unwrap_err();
    assert_eq!(
        (refusal.code, refusal.path.as_str()),
        ("second_writer", "channels/lift and constraints/rest")
    );
}
use serde_json::json;

/// #1653: a 2D paint's bevel or shade on a 3D item is refused, naming the field; the
/// builders' own `bevel` and `shade` params are not paint and draw.
#[test]
fn a_bevel_or_a_shade_on_a_3d_item_is_refused() {
    let look = Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff"}}))
        .expect("the look reads");
    let doc = |paint: Value| {
        json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
            "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
                "b": {"id": "b", "kind": "mark.box@1", "layer": "main", "name": "B", "order": "a1",
                    "params": {"size": [1, 1, 1], "paint": paint}},
            }
        })
    };
    let fill = json!({"role": "block"});
    for field in ["bevel", "shade"] {
        let mut paint = json!({"fill": fill});
        paint[field] = json!({"size": 4});
        let refused = evaluate(&doc(paint), 0, &look, &mut Labels::new()).expect_err("refused");
        assert_eq!(
            (refused.code, refused.path.as_str()),
            (
                "paint_2d_only",
                format!("items/b/params/paint/{field}").as_str()
            )
        );
    }
    assert!(evaluate(&doc(json!({"fill": fill})), 0, &look, &mut Labels::new()).is_ok());
}

#[test]
fn a_point_on_a_plain_shape_s_vertices_stands_on_every_corner_the_shape_draws() {
    let look =
        Look3::read(&json!({"roles": {"ink": "#102030", "block": "#808080", "ground": "#ffffff"}}))
            .expect("the look reads");
    let shape = |id: &str, kind: &str, size: [f64; 3], at: Value| {
        json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": "a1",
            "params": {"size": size, "paint": {"fill": {"role": "block"}}}, "at": at})
    };
    let dots = |id: &str, of: &str| {
        json!({"id": id, "kind": "mark.point@1", "layer": "main", "name": id, "order": "b0",
            "params": {"size": 4, "vertices": {"of": of}, "paint": {"fill": {"role": "ink"}}}})
    };
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 40], "fov": 40}},
            "crate": shape("crate", "mark.box@1", [2.0, 4.0, 6.0], json!({"pos": [10, 0, 0], "rot": [0, 90, 0]})),
            "drum": shape("drum", "mark.cylinder@1", [2.0, 6.0, 2.0], json!({"pos": [0, 5, 0]})),
            "ball": shape("ball", "mark.sphere@1", [2.0, 2.0, 2.0], json!({"pos": [-8, 0, 0]})),
            "on_crate": dots("on_crate", "crate"),
            "on_drum": dots("on_drum", "drum"),
            "on_ball": dots("on_ball", "ball"),
        }
    });
    let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
    let points = |id: &str| -> Vec<Vec3> {
        let read = vertices::reading(&scene, id, "points");
        serde_json::from_value(read.unwrap_or_else(|| panic!("{id} draws no point")))
            .expect("points are positions")
    };
    let mut corners: Vec<[i64; 3]> = (points("on_crate").iter())
        .map(|p| p.map(|x| (x * 1e6).round() as i64))
        .collect();
    corners.sort_unstable();
    let mut want = Vec::new();
    for x in [7, 13] {
        for y in [-2, 2] {
            for z in [-1, 1] {
                want.push([x, y, z].map(|v| v * 1_000_000));
            }
        }
    }
    assert_eq!(corners, want);
    let rim = points("on_drum");
    assert!(rim.len() > 24, "{} points on the drum", rim.len());
    for [x, y, z] in rim {
        let out = sqrt(x * x + z * z);
        assert!(((y - 5.0).abs() - 3.0).abs() < 1e-9 && (out < 1e-9 || (out - 1.0).abs() < 1e-9));
    }
    let round = points("on_ball");
    assert!(round.len() > 24, "{} points on the ball", round.len());
    for [x, y, z] in round {
        let out = sqrt((x + 8.0) * (x + 8.0) + y * y + z * z);
        assert!((out - 1.0).abs() < 1e-9, "{:?}", [x, y, z]);
    }
}

#[test]
fn a_child_box_rides_its_parent_once() {
    let look = Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff"}}))
        .expect("the look reads");
    let solid = |id: &str, pos: [f64; 3]| {
        json!({"id": id, "kind": "mark.box@1", "layer": "main", "name": id, "order": "a1",
            "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "block"}}}, "at": {"pos": pos}})
    };
    let mut child = solid("child", [1.0, 0.0, 0.0]);
    child["parent"] = json!("parent");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
            "parent": solid("parent", [5.0, 0.0, 0.0]),
            "child": child,
        }
    });
    let child_at = |doc: &Value| {
        let scene = evaluate(doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
        let placed = scene
            .layers
            .iter()
            .flat_map(|l| &l.solids)
            .find(|s| s.id == "child")
            .expect("the child is drawn")
            .model;
        origin(&placed)
    };
    // Adding the parent twice puts the child at x = 11.
    assert_eq!(child_at(&doc), [6.0, 0.0, 0.0]);
    // A parent turned a quarter about y carries the child's offset round with it, in 3D:
    // the child is 1 m from the parent along z, not along x as a turn about z alone leaves it.
    let mut turned = doc.clone();
    turned["items"]["parent"]["at"]["rot"] = json!([0, 90, 0]);
    let [x, y, z] = child_at(&turned);
    assert!(
        (x - 5.0).abs() < 1e-9 && y.abs() < 1e-9 && (z.abs() - 1.0).abs() < 1e-9,
        "the child at {:?}",
        [x, y, z]
    );
}

#[test]
fn a_mesh_asset_of_lines_alone_is_refused_under_mode_unread_naming_its_primitive() {
    let look = crate::look::Look3::read(&json!({"roles": {}})).unwrap();
    let file = json!({"scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "mode": 1}]}],
        "accessors": [{"componentType": 5126, "count": 2}]});
    let read = |_: &str| Some(file.to_string().into_bytes());
    for node in [json!(0), json!({"scene": 0})] {
        let lines =
            json!({"kind": "mesh.asset@1", "params": {"sha256": "0".repeat(64), "node": node}});
        let doc = json!({"size": [400, 300], "camera": "cam", "items": {"lines": lines,
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 2, 10], "target": [0, 0, 0], "fov": 40}}}});
        let refused =
            evaluate_with(&doc, 0, &look, &mut Labels::new(), &read).expect_err("a refusal");
        assert_eq!(refused.code, "mode_unread", "node {node}");
        assert!(refused.path.contains("primitive 0/0"), "{}", refused.path);
    }
}

#[test]
fn a_built_slab_whose_material_inks_draws_its_outline_in_the_ink_role() {
    let look =
        Look3::read(&json!({"roles": {"ink": "#102030", "block": "#808080", "ground": "#ffffff"}}))
            .expect("the look reads");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
            "inked": {"id": "inked", "kind": "material@1", "layer": "main", "name": "M", "order": "a1",
                "params": {"ink": {"role": "ink", "weight": 2}}},
            "book": {"id": "book", "kind": "slab@1", "layer": "main", "name": "B", "order": "b0", "material": "inked",
                "params": {"size": [1, 0.2, 1.4], "paint": {"fill": {"role": "block"}}}},
        }
    });
    let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
    let book = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .find(|s| s.id == "book")
        .expect("the book is drawn");
    assert!(matches!(book.shape, Shape::Built(_)), "{:?}", book.shape);
    assert_eq!(
        book.stroke,
        Some(Stroke {
            color: [0x10, 0x20, 0x30],
            width: 2.0,
            exact: false
        })
    );
}

#[test]
fn a_ribbon_at_value_zero_draws_no_empty_mesh_and_leaves_its_anchors() {
    let look = Look3::read(
        &json!({"roles": {"block": "#808080", "ground": "#ffffff", "accent": "#ff8000"}}),
    )
    .expect("the look reads");
    let block = |id: &str, x: f64| {
        json!({"id": id, "kind": "mark.box@1", "layer": "main", "name": id, "order": "a1",
            "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "block"}}}, "at": {"pos": [x, 0, 0]}})
    };
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
            "a": block("a", -3.0),
            "b": block("b", 3.0),
            "flow": {"id": "flow", "kind": "mesh.ribbon@1", "layer": "main", "name": "F", "order": "b0",
                "params": {"from": "a", "to": "b", "value": 0, "scale": 1, "paint": {"fill": {"role": "block"}}}},
        }
    });
    let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
    let solids: Vec<&Solid> = scene.layers.iter().flat_map(|l| &l.solids).collect();
    assert!(
        solids.iter().all(|s| s
            .mesh
            .as_ref()
            .is_none_or(|m| !m.indices.is_empty() && !m.positions.is_empty())),
        "{:?}",
        solids
            .iter()
            .map(|s| (&s.id, s.mesh.as_ref().map(|m| m.indices.len())))
            .collect::<Vec<_>>()
    );
    let mut ids: Vec<&str> = solids.iter().map(|s| s.id.as_str()).collect();
    ids.sort();
    assert_eq!(ids, ["a", "b"]);
}

#[test]
fn a_ribbon_its_group_hides_draws_nothing_and_casts_no_shadow() {
    let look = Look3::read(
        &json!({"roles": {"block": "#808080", "ground": "#ffffff", "accent": "#ff8000"}}),
    )
    .expect("the look reads");
    let block = |id: &str, x: f64| {
        json!({"id": id, "kind": "mark.box@1", "layer": "main", "name": id, "order": "a1",
            "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "block"}}}, "at": {"pos": [x, 0, 0]}})
    };
    let ids = |opacity: f64| {
        let doc = json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
            "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
                "a": block("a", -3.0),
                "b": block("b", 3.0),
                "props": {"id": "props", "kind": "group@1", "layer": "main", "name": "P", "order": "a2",
                    "params": {"opacity": opacity}},
                "flow": {"id": "flow", "kind": "mesh.ribbon@1", "layer": "main", "name": "F", "order": "b0",
                    "parent": "props",
                    "params": {"from": "a", "to": "b", "value": 1, "scale": 1, "paint": {"fill": {"role": "block"}}}},
            }
        });
        let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
        let mut ids: Vec<String> = (scene.layers.iter().flat_map(|l| &l.solids))
            .map(|s| s.id.clone())
            .collect();
        ids.sort();
        ids
    };
    assert_eq!(ids(1.0), ["a", "b", "flow"]);
    assert_eq!(ids(0.0), ["a", "b"]);
}

#[test]
fn an_inset_whose_text_templates_a_keyed_data_value_draws_its_value_at_t() {
    let look =
        Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff", "ink": "#000000"}}))
            .expect("the look reads");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "data": {"j": {"value": 0, "source": "story"}},
        "channels": {"fill": {"target": "data/j", "type": "f32",
            "keys": {"k0": {"t": "0s", "value": 2, "interp": "linear"}, "k1": {"t": "1s", "value": 12}}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
            "tag": {"id": "tag", "kind": "mark.box@1", "layer": "main", "name": "Tag", "order": "a1",
                "params": {"size": [4, 4, 0.2], "paint": {"fill": {"role": "block"}}}},
            "label": {"id": "label", "kind": "inset@1", "layer": "main", "name": "Label", "order": "a2",
                "params": {"size": [2, 1], "project": {"onto": "tag"},
                    "content": {"value": {"kind": "text@1", "order": "a0",
                        "params": {"template": "{data/j} J", "at": [4, 4], "size": 24, "font": "body", "paint": {"fill": {"role": "ink"}}}}}}},
        }
    });
    let at = |t: i64| {
        let scene = evaluate(&doc, t, &look, &mut Labels::new()).expect("the scene evaluates");
        let p = scene
            .pictures
            .iter()
            .find(|p| p.id == "label")
            .expect("the label's picture")
            .clone();
        (
            p.key,
            p.document.pointer("/data/j/value").and_then(Value::as_f64),
        )
    };
    let half = deep_canvas::camera::FLICKS_PER_SECOND / 2;
    let (start, early) = at(0);
    let (mid, later) = at(half);
    assert_eq!((early, later), (Some(2.0), Some(7.0)));
    assert_ne!(
        start, mid,
        "the picture is drawn again when its value changes"
    );
}

#[test]
fn an_inset_on_the_front_face_of_a_slab_or_a_box_sits_on_that_face_facing_out() {
    let look =
        Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff", "ink": "#000000"}}))
            .expect("the look reads");
    let label = |face: &str| {
        json!({"kind": "inset@1", "layer": "main", "name": "L", "order": "c0",
            "params": {"face": face, "size": [0.4, 0.2],
                "content": {"t": {"kind": "text@1", "order": "a0",
                    "params": {"text": "N", "at": [4, 4], "size": 24, "font": "body", "paint": {"fill": {"role": "ink"}}}}}}})
    };
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [3, 2, 20], "fov": 40}},
            "page": {"id": "page", "kind": "slab@1", "layer": "main", "name": "P", "order": "b0",
                "params": {"size": [1, 0.2, 1.4], "paint": {"fill": {"role": "block"}}}},
            "magnet": {"id": "magnet", "kind": "mark.box@1", "layer": "main", "name": "M", "order": "b1",
                "at": {"pos": [3, 0, 0]}, "params": {"size": [1, 0.4, 0.6], "paint": {"fill": {"role": "block"}}}},
            "on_page": label("page#front"),
            "on_magnet": label("magnet#front"),
            "under_magnet": label("magnet#bottom"),
        }
    });
    let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
    let at = |id: &str| {
        let s = (scene.layers.iter().flat_map(|l| &l.solids))
            .find(|s| s.id == id)
            .unwrap_or_else(|| panic!("{id} is drawn"));
        let m = s.model;
        ([m[0][3], m[1][3], m[2][3]], [m[0][2], m[1][2], m[2][2]])
    };
    let near = |a: [f64; 3], b: [f64; 3]| a.iter().zip(b).all(|(x, y)| (x - y).abs() < 1e-6);
    let (page, page_out) = at("on_page");
    assert!(near(page_out, [0.0, 0.0, 1.0]), "{page_out:?}");
    assert!((page[2] - 0.7).abs() < 1e-6, "{page:?}");
    let (magnet, magnet_out) = at("on_magnet");
    assert!(near(magnet_out, [0.0, 0.0, 1.0]), "{magnet_out:?}");
    assert!(near(magnet, [3.0, 0.0, 0.3]), "{magnet:?}");
    let (under, under_out) = at("under_magnet");
    assert!(near(under_out, [0.0, -1.0, 0.0]), "{under_out:?}");
    assert!(near(under, [3.0, -0.2, 0.0]), "{under:?}");
}

#[test]
fn an_inset_whose_text_templates_an_enum_data_value_draws_its_label_at_t() {
    let look =
        Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff", "ink": "#000000"}}))
            .expect("the look reads");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "data": {"tag": {"value": "14 J", "source": "story"}},
        "channels": {"swap": {"target": "data/tag", "type": "enum",
            "keys": {"k0": {"t": "0s", "value": "14 J", "interp": "hold"}, "k1": {"t": "1s", "value": "no number"}}}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
            "card": {"id": "card", "kind": "mark.box@1", "layer": "main", "name": "Card", "order": "a1",
                "params": {"size": [4, 4, 0.2], "paint": {"fill": {"role": "block"}}}},
            "label": {"id": "label", "kind": "inset@1", "layer": "main", "name": "Label", "order": "a2",
                "params": {"size": [2, 1], "project": {"onto": "card"},
                    "content": {"value": {"kind": "text@1", "order": "a0",
                        "params": {"template": "{data/tag}", "at": [4, 4], "size": 24, "font": "body", "paint": {"fill": {"role": "ink"}}}}}}},
        }
    });
    let at = |t: i64| {
        let scene = evaluate(&doc, t, &look, &mut Labels::new()).expect("the scene evaluates");
        let p = (scene.pictures.iter())
            .find(|p| p.id == "label")
            .expect("the label's picture")
            .clone();
        p.document.pointer("/data/tag/value").cloned()
    };
    let second = deep_canvas::camera::FLICKS_PER_SECOND;
    assert_eq!(at(0), Some(json!("14 J")));
    assert_eq!(at(2 * second), Some(json!("no number")));
}

#[test]
fn a_cutaway_on_a_collection_cuts_its_members_and_their_children_and_an_unknown_name_is_refused() {
    let look =
        Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff", "ink": "#000000"}}))
            .expect("the look reads");
    let doc = |applies_to: &str| {
        json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
            "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "collections": {"popup": {"members": ["a"]}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
                "a": {"id": "a", "kind": "mark.box@1", "layer": "main", "name": "A", "order": "a1",
                    "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "block"}}}},
                "b": {"id": "b", "kind": "mark.box@1", "layer": "main", "name": "B", "order": "a2", "parent": "a",
                    "at": {"pos": [2, 0, 0]}, "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "block"}}}},
                "c": {"id": "c", "kind": "mark.box@1", "layer": "main", "name": "C", "order": "a3",
                    "at": {"pos": [-2, 0, 0]}, "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "block"}}}},
                "cut": {"id": "cut", "kind": "cutaway@1", "layer": "main", "name": "Cut", "order": "a4",
                    "params": {"planes": [{"normal": [0, 0, 1], "offset": 0}], "applies_to": applies_to}},
            }
        })
    };
    let scene = evaluate(&doc("popup"), 0, &look, &mut Labels::new()).expect("the scene evaluates");
    let mut cut: Vec<(String, bool)> = (scene.layers.iter().flat_map(|l| &l.solids))
        .map(|s| (s.id.clone(), s.cut))
        .collect();
    cut.sort();
    assert_eq!(
        cut,
        [("a".into(), true), ("b".into(), true), ("c".into(), false)]
    );
    let refused = evaluate(&doc("nope"), 0, &look, &mut Labels::new()).err();
    assert_eq!(
        refused.map(|r| (r.code, r.path)),
        Some(("ref_unresolved", "items/cut/params/applies_to".to_string()))
    );
}

#[test]
fn a_3d_group_s_opacity_fades_each_child_through_every_group_above_it() {
    let look = Look3::read(&json!({"roles": {"ink": "#202020", "ground": "#ffffff"}}))
        .expect("the look reads");
    let doc = |outer: f64, inner: f64| {
        json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
            "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 5], "fov": 40}},
                "outer": {"id": "outer", "kind": "group@1", "layer": "main", "name": "O", "order": "a1",
                    "params": {"opacity": outer}},
                "inner": {"id": "inner", "kind": "group@1", "layer": "main", "name": "I", "order": "a2",
                    "parent": "outer", "params": {"opacity": inner}},
                "box": {"id": "box", "kind": "mark.box@1", "layer": "main", "name": "B", "order": "a3",
                    "parent": "inner", "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "ink"}}}},
                "ln": {"id": "ln", "kind": "mark.line@1", "layer": "main", "name": "L", "order": "a4",
                    "parent": "inner", "params": {"points": [[-1, 0, 0], [1, 0, 0]], "width": 4,
                        "paint": {"stroke": {"role": "ink"}}}},
            }
        })
    };
    let drawn = |outer: f64, inner: f64| {
        let scene = evaluate(&doc(outer, inner), 0, &look, &mut Labels::new())
            .expect("the scene evaluates");
        let solid = (scene.layers.iter().flat_map(|l| &l.solids))
            .find(|s| s.id == "box")
            .map(|s| {
                let blended = s.adjust.as_ref().map_or(1.0, |a| a.opacity);
                assert_eq!(blended < 1.0, s.alpha < 1.0, "a faded solid blends");
                s.alpha
            });
        let line = scene
            .layers
            .iter()
            .find(|l| l.lines.iter().any(|l| l.id == "ln"))
            .map(|l| l.fades.get("ln").copied().unwrap_or(1.0));
        (solid, line)
    };
    let near = |a: Option<f64>, b: f64| a.is_some_and(|a| (a - b).abs() < 1e-9);
    assert_eq!(drawn(1.0, 1.0), (Some(1.0), Some(1.0)));
    let (solid, line) = drawn(0.5, 0.4);
    assert!(near(solid, 0.2) && near(line, 0.2), "{solid:?} {line:?}");
    assert_eq!(drawn(0.0, 1.0), (None, None));
}

#[test]
fn a_3d_line_s_adjust_opacity_fades_it_and_at_zero_it_draws_nothing() {
    let look = Look3::read(&json!({"roles": {"ink": "#202020", "ground": "#ffffff"}}))
        .expect("the look reads");
    let doc = |opacity: Option<f64>| {
        let mut line = json!({"id": "ln", "kind": "mark.line@1", "layer": "main", "name": "L", "order": "a1",
            "params": {"points": [[-1, 0, 0], [1, 0, 0]], "width": 4, "paint": {"stroke": {"role": "ink"}}}});
        if let Some(o) = opacity {
            line["adjust"] = json!({"opacity": o});
        }
        json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
            "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 5], "fov": 40}},
                "ln": line,
            }
        })
    };
    let drawn = |opacity: Option<f64>| {
        let scene =
            evaluate(&doc(opacity), 0, &look, &mut Labels::new()).expect("the scene evaluates");
        let layer = scene
            .layers
            .iter()
            .find(|l| l.lines.iter().any(|l| l.id == "ln"));
        layer.map(|l| l.fades.get("ln").copied().unwrap_or(1.0))
    };
    assert_eq!(drawn(None), Some(1.0));
    assert_eq!(drawn(Some(0.3)), Some(0.3));
    assert_eq!(drawn(Some(0.0)), None);
}

fn kept_tube(
    memo: &std::cell::RefCell<crate::contributed::Memo>,
    eye: f64,
    bend: f64,
) -> Arc<crate::geom::Mesh> {
    let look =
        Look3::read(&json!({"roles": {"ink": "#102030", "block": "#808080", "ground": "#ffffff"}}))
            .expect("the look reads");
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [eye, 1, 6], "fov": 40}},
            "rail": {"id": "rail", "kind": "curve@1", "layer": "main", "name": "R", "order": "a1",
                "params": {"points": [[0, 0, 0], [0.5, bend, 0], [1, 0, 0]]}},
            "rope": {"id": "rope", "kind": "tube@1", "layer": "main", "name": "T", "order": "b0",
                "params": {"path": "rail", "radius": 0.05, "paint": {"fill": {"role": "block"}}}},
        }
    });
    let fills = crate::contributed::Fills {
        memo: Some(memo),
        ..Default::default()
    };
    let none: Assets<'_> = &|_| None;
    let scene = evaluate_any(&doc, 0, &look, &mut Labels::new(), Some(none), fills)
        .expect("the scene evaluates");
    let rope = scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .find(|s| s.id == "rope")
        .expect("the rope is drawn");
    rope.mesh.clone().expect("the rope is built")
}

#[test]
fn a_camera_move_shares_the_tubes_vertices_until_its_curve_changes() {
    let memo = std::cell::RefCell::new(crate::contributed::Memo::default());
    let start = kept_tube(&memo, 0.0, 0.5);
    let moved = kept_tube(&memo, 2.0, 0.5);
    assert!(Arc::ptr_eq(&start, &moved));
    let bent = kept_tube(&memo, 2.0, 1.5);
    assert_ne!(start.positions, bent.positions);
    assert_eq!(start.positions, kept_tube(&memo, 0.0, 0.5).positions);
}

#[test]
fn a_host_that_keeps_a_memo_builds_a_tube_once_while_only_the_camera_moves_and_again_when_its_curve_does(
) {
    let memo = std::cell::RefCell::new(crate::contributed::Memo::default());
    let built = kept_tube(&memo, 0.0, 0.5);
    let height = |m: &crate::geom::Mesh| m.bounds()[1][1];
    if let Some((_, kept)) = memo.borrow_mut().meshes.get_mut("rope") {
        kept.positions.iter_mut().for_each(|p| p[1] += 10.0);
    }
    let moved_camera = kept_tube(&memo, 2.0, 0.5);
    assert!(
        height(&moved_camera) > height(&built) + 9.0,
        "the camera's move built the rope again: {} then {}",
        height(&built),
        height(&moved_camera)
    );
    let moved_curve = kept_tube(&memo, 2.0, 1.5);
    let rise = height(&moved_curve) - height(&built);
    assert!(
        (0.3..2.0).contains(&rise),
        "the rope follows its moved curve: {} then {}",
        height(&built),
        height(&moved_curve)
    );
}

#[test]
fn the_key_sun_is_the_brightest_sun_asking_for_a_shadow_in_either_item_order() {
    let look = Look3::read(&json!({"roles": {}})).expect("the look reads");
    let sun = |id: &str, order: &str, lx: u32, shadow: bool| {
        json!({"id": id, "kind": "light.sun@1", "layer": "main", "name": id, "order": order,
            "params": {"illuminance": lx, "shadow": shadow}, "at": {"rot": [-45, 0, 0]}})
    };
    let key = |a: Value, b: Value| {
        let doc = json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
            "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
                "a": a,
                "b": b,
            }
        });
        let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
        scene.sun.as_ref().map(|s| (s.id.clone(), s.shadow))
    };
    for (a, b, want) in [
        (sun("a", "a1", 100, true), sun("b", "a2", 400, true), "b"),
        (sun("a", "a2", 100, true), sun("b", "a1", 400, true), "b"),
        (sun("a", "a1", 100, false), sun("b", "a2", 400, true), "b"),
        (sun("a", "a1", 400, false), sun("b", "a2", 100, true), "b"),
        (sun("a", "a1", 400, true), sun("b", "a2", 100, true), "a"),
    ] {
        assert_eq!(key(a, b), Some((want.to_string(), true)));
    }
}

#[test]
fn a_printed_page_keeps_its_picture_while_only_a_jar_changes() {
    let print = json!({
        "formula":{"order":"a0","kind":"text@1","params":{"template":"{data/mass:.1} kg"}},
        "answer":{"order":"a1","kind":"text@1","params":{"template":"{data/work:.1} J"}}
    });
    let drawn_in = |ink: &str, mass: f64, work: f64, fill: f64| {
        let values = json!({"mass":mass,"work":{"value":work,"source":"story"},"fill":fill});
        let page = crate::inset::content_doc(
            "page",
            [904, 1264],
            print.as_object().expect("printed text"),
            &values,
        );
        assert_eq!(
            deep_canvas::template::expand(&page, "{data/mass:.1} kg").expect("mass"),
            format!("{mass:.1} kg")
        );
        assert_eq!(
            deep_canvas::template::expand(&page, "{data/work:.1} J").expect("work"),
            format!("{work:.1} J")
        );
        let look = Look3::read(&json!({"roles": {"ink": ink}})).expect("the look reads");
        crate::inset::picture_key("page", &page, &look)
    };
    let at = |mass, work, fill| drawn_in("#000000", mass, work, fill);
    let raised = at(1.0, 14.7, 0.0);
    assert_eq!(raised, at(1.0, 14.7, 0.5));
    assert_ne!(raised, at(0.8, 14.7, 0.0));
    assert_ne!(raised, at(1.0, 11.8, 0.0));
    assert_ne!(raised, drawn_in("#ffffff", 1.0, 14.7, 0.0));
}

#[test]
fn a_picture_is_named_for_the_colors_and_the_fonts_it_is_drawn_in() {
    let page = json!({"items": {}});
    let named = |ink: &str, serif: &str| {
        let look = json!({"roles": {"ink": ink}, "fonts": {"serif": {"family": serif}}});
        crate::inset::picture_key("page", &page, &Look3::read(&look).expect("a look"))
    };
    let day = named("#101010", "Inter");
    assert_eq!(day, named("#101010", "Inter"));
    assert_ne!(day, named("#203080", "Inter"));
    assert_ne!(day, named("#101010", "Source Serif 4"));
}

#[test]
fn the_corner_stack_below_an_edge_moves_with_lines_below_it_and_not_an_anchored_one() {
    let look = crate::look::Look3::read(&serde_json::json!({"roles": {"ink": "#000000"}}))
        .expect("the look reads");
    let text = |id: &str, order: &str, params: Value| serde_json::json!({"id": id, "kind": "overlay.text@1", "layer": "main", "name": id, "order": order, "params": params});
    let doc = serde_json::json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [320, 180],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
            "readout": text("readout", "a1", serde_json::json!({"anchor": "corner", "role": "readout", "template": "10.19 m"})),
            "under": text("under", "a2", serde_json::json!({"below": "readout", "template": "Under"})),
            "corner": text("corner", "a3", serde_json::json!({"anchor": "ne", "template": "Far"})),
        }
    });
    let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
    let mut lowered = scene.clone();
    lowered.stack_below(&doc, 36.0);
    let ys = |s: &Scene, id: &str| -> Vec<f64> {
        let on_screen = s.readouts.iter().filter(|l| l.id == id);
        on_screen
            .map(|l| s.camera.project(l.pos).expect("in front")[1])
            .collect()
    };
    for id in ["readout", "under", "corner"] {
        let (before, after) = (ys(&scene, id), ys(&lowered, id));
        assert!(!before.is_empty(), "{id} draws");
        let by = if id == "corner" { 0.0 } else { 28.0 };
        for (b, a) in before.iter().zip(&after) {
            assert!(
                (a - b - by).abs() < 1e-6,
                "{id}: {b} to {a}, not {by} lower"
            );
        }
    }
}

fn one_skinned_triangle() -> Vec<u8> {
    let positions: Vec<u8> = [0f32, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]
        .iter()
        .flat_map(|x| x.to_le_bytes())
        .collect();
    let joints = vec![0u8; 12];
    let weights: Vec<u8> = (0..3)
        .flat_map(|_| [1f32, 0.0, 0.0, 0.0])
        .flat_map(|x| x.to_le_bytes())
        .collect();
    let bin = [positions, joints, weights].concat();
    let file = json!({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": bin.len(), "uri": format!("data:application/octet-stream;base64,{}", deep_canvas::base64::encode(&bin))}],
        "bufferViews": [{"buffer": 0, "byteLength": 36}, {"buffer": 0, "byteOffset": 36, "byteLength": 12},
                        {"buffer": 0, "byteOffset": 48, "byteLength": 48}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3",
                       "min": [0, 0, 0], "max": [1, 1, 0]},
                      {"bufferView": 1, "componentType": 5121, "count": 3, "type": "VEC4"},
                      {"bufferView": 2, "componentType": 5126, "count": 3, "type": "VEC4"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "JOINTS_0": 1, "WEIGHTS_0": 2}}]}],
        "skins": [{"joints": [1]}],
        "nodes": [{"mesh": 0, "skin": 0}, {"name": "bone"}],
        "scenes": [{"nodes": [0, 1]}],
        "scene": 0,
    });
    file.to_string().into_bytes()
}

#[test]
fn a_proxy_band_is_refused_on_an_asset_that_draws_bending_and_only_there() {
    let plain: Value = serde_json::from_slice(&one_skinned_triangle()).unwrap();
    let mut dressed = plain.clone();
    dressed["materials"] = json!([{}]);
    dressed["meshes"][0]["primitives"][0]["material"] = json!(0);
    let refused = |(sha, file): (&str, &Value), params: Value, more: Value| {
        let read = |_: &str| Some(file.to_string().into_bytes());
        let mut item = json!({"kind": "mesh.asset@1", "params": {"sha256": sha.repeat(64)}, "lod": {"bands": [{"below_px": 40, "show": "proxy"}]}});
        (item["params"].as_object_mut().unwrap()).extend(params.as_object().unwrap().clone());
        (item.as_object_mut().unwrap()).extend(more.as_object().unwrap().clone());
        crate::lod::posed_proxies(&json!({"items": {"rig": item}}), &read).len()
    };
    let (plain, dressed) = (("7", &plain), ("8", &dressed));
    let none = || json!({});
    assert_eq!(refused(plain, json!({"node": {"scene": 0}}), none()), 1);
    assert_eq!(refused(plain, json!({"node": 0}), none()), 1);
    assert_eq!(refused(plain, none(), none()), 0);
    assert_eq!(refused(dressed, none(), none()), 1);
    assert_eq!(refused(dressed, none(), json!({"material": "clay"})), 0);
}

#[test]
fn a_skinned_asset_reads_its_posing_time_from_the_clock_it_is_handed_and_none_without_one() {
    let look = crate::look::Look3::read(&json!({"roles": {}})).unwrap();
    let file = one_skinned_triangle();
    let read = |_: &str| Some(file.clone());
    let doc = json!({"size": [400, 300], "camera": "cam", "items": {
        "rig": {"kind": "mesh.asset@1", "params": {"sha256": "5".repeat(64), "node": {"scene": 0}}},
        "cam": {"kind": "camera@1", "params": {"projection": "perspective",
            "position": [0, 2, 10], "target": [0, 0, 0], "fov": 40}}}});
    let ticks = std::cell::Cell::new(0.0);
    let clock = || {
        ticks.set(ticks.get() + 0.25);
        ticks.get()
    };
    let timed = Outlines {
        clock_ms: Some(&clock),
        ..Outlines::default()
    };
    let scene = evaluate_sourced(&doc, 0, &look, &mut Labels::new(), &read, timed).unwrap();
    let read_us: Vec<Option<f64>> = scene.posed.iter().map(|p| p.cpu_us).collect();
    assert_eq!(read_us, [Some(250.0)]);
    let bare = Outlines::default();
    let scene = evaluate_sourced(&doc, 0, &look, &mut Labels::new(), &read, bare).unwrap();
    let read_us: Vec<Option<f64>> = scene.posed.iter().map(|p| p.cpu_us).collect();
    assert_eq!(read_us, [None]);
}

#[test]
fn a_posed_frame_loops_a_clip_at_the_length_its_asset_gives_it() {
    let look = crate::look::Look3::read(&json!({"roles": {}})).unwrap();
    let keys = [0f32, 1.0, 0.0, 0.0, 0.0, 0.0, 2.0, 0.0].map(f32::to_le_bytes);
    let keys = deep_canvas::base64::encode(&keys.concat());
    let added = json!({
        "buffers": [{"byteLength": 32, "uri": format!("data:application/octet-stream;base64,{keys}")}],
        "bufferViews": [{"buffer": 1, "byteLength": 8}, {"buffer": 1, "byteOffset": 8, "byteLength": 24}],
        "accessors": [{"bufferView": 3, "componentType": 5126, "count": 2, "type": "SCALAR", "min": [0], "max": [1]},
                      {"bufferView": 4, "componentType": 5126, "count": 2, "type": "VEC3"}],
    });
    let mut file: Value = serde_json::from_slice(&one_skinned_triangle()).unwrap();
    for (list, more) in added.as_object().unwrap() {
        let more = more.as_array().unwrap().clone();
        file[list].as_array_mut().unwrap().extend(more);
    }
    file["animations"] = json!([{"name": "hop", "samplers": [{"input": 3, "output": 4}],
        "channels": [{"sampler": 0, "target": {"node": 1, "path": "translation"}}]}]);
    let file = file.to_string().into_bytes();
    let read = |_: &str| Some(file.clone());
    let doc = json!({"size": [400, 300], "camera": "cam", "transport": {"span": "4s"},
        "assets": {"rig": {"sha256": "6".repeat(64), "kind": "mesh"}},
        "clips": {"hop": {"from_asset": {"asset": "rig", "animation": "hop"}}},
        "placements": {"hops": {"clip": "hop", "slots": {"item": "rig"}, "start": "0s", "repeat": {"count": 4}}},
        "items": {
            "rig": {"kind": "mesh.asset@1", "params": {"sha256": "6".repeat(64), "node": {"scene": 0}}},
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 2, 10], "target": [0, 0, 0], "fov": 40}}}});
    let motion = Program::compile(doc.as_object().unwrap()).unwrap();
    let t = 705_600_000 * 3 / 2;
    let bare = Outlines::default;
    let whole = evaluate_sourced(&doc, t, &look, &mut Labels::new(), &read, bare()).unwrap();
    let posed = evaluate_posed(&doc, &motion, t, &look, &mut Labels::new(), &read, bare()).unwrap();
    let heights = [whole, posed].map(|scene| scene.posed[0].worlds[1][1][3]);
    assert_eq!(heights, [1.0, 1.0]);
}

#[test]
fn a_curve_whose_points_change_is_sampled_anew() {
    let look = crate::look::Look3::read(&json!({"roles": {"ink": "#000000"}})).unwrap();
    let doc = |bend: f64| {
        json!({"size": [64, 64], "camera": "cam", "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 9], "fov": 40}},
            "path": {"id": "path", "kind": "curve@1", "layer": "main", "order": "a1",
                "params": {"mode": "catmull_rom", "points": [[0, 0, 0], [1, bend, 0], [2, 0, 0]]}},
        }})
    };
    let curves = |bend: f64, labels: &mut Labels| {
        let scene = evaluate(&doc(bend), 0, &look, labels).expect("the scene evaluates");
        scene.curves.clone()
    };
    let mut held = Labels::new();
    for bend in [1.0, 1.0, 2.0] {
        let drawn = curves(bend, &mut held);
        assert!(drawn["path"].len() > 3);
        assert_eq!(drawn, curves(bend, &mut Labels::new()));
    }
}

#[test]
fn documents_that_differ_anywhere_have_their_own_revision_key() {
    let ending = |last: f64| {
        let mut steps = vec![0.5; 40_000];
        steps.push(last);
        json!({ "arrays": steps })
    };
    let telling = |last: &str| json!({"a": "x".repeat(70_000) + last});
    let docs = [
        json!({"a": 1, "b": 2}),
        json!({"a": 1.0, "b": 2}),
        json!({"a": "1", "b": 2}),
        json!({"a": true, "b": 2}),
        json!({"a": null, "b": 2}),
        json!({"a": {"b": 2}}),
        json!({"a": {}, "b": 2}),
        json!({"a": [1, 2]}),
        json!({"a": [[1], 2]}),
        json!({"a": [[1, 2]]}),
        json!({"a": -1}),
        json!({ "a": u64::MAX }),
        json!({"a": "bc"}),
        json!({"ab": "c"}),
        ending(0.5),
        ending(0.25),
        telling("y"),
        telling("z"),
    ];
    let key = |doc: &Value| revision_key(doc.as_object().unwrap());
    for (i, doc) in docs.iter().enumerate() {
        assert!(key(doc) == key(&doc.clone()), "document {i} keys anew");
        let same = docs[..i].iter().position(|other| key(other) == key(doc));
        assert_eq!(same, None, "document {i} keys as an earlier one");
    }
}

fn a_lid_and_its_two_bevels() -> Vec<u8> {
    let profile = [
        ([-0.02, -0.02], -67.5),
        ([0.0, 0.0], -22.5),
        ([1.0, 0.0], 22.5),
        ([1.02, -0.02], 67.5),
    ];
    let positions = [0.0, 1.0].map(|deep| profile.map(|([x, y], _)| [x, y, deep]));
    let normals = profile.map(|(_, lean)| [sin(rad(lean)) as f32, cos(rad(lean)) as f32, 0.0]);
    let floats = [positions, [normals; 2]];
    let floats = floats.as_flattened().as_flattened().as_flattened();
    let faces = [1, 0, 2].map(|k: u16| [k, k + 4, k + 5, k, k + 5, k + 1]);
    let bytes: Vec<u8> = (floats.iter().flat_map(|x| x.to_le_bytes()))
        .chain(faces.as_flattened().iter().flat_map(|k| k.to_le_bytes()))
        .collect();
    let part = |faces: u32| json!({"attributes": {"POSITION": 0, "NORMAL": 1}, "indices": faces});
    let read = |from: usize, component: u32, count: u32, kind: &str| json!({"bufferView": 0, "byteOffset": from, "componentType": component, "count": count, "type": kind});
    let uri = format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&bytes)
    );
    let file = json!({
        "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [part(2), part(3)]}],
        "accessors": [read(0, 5126, 8, "VEC3"), read(96, 5126, 8, "VEC3"), read(192, 5123, 6, "SCALAR"), read(204, 5123, 12, "SCALAR")],
        "bufferViews": [{"buffer": 0, "byteLength": bytes.len()}],
        "buffers": [{"byteLength": bytes.len(), "uri": uri}],
    });
    file.to_string().into_bytes()
}

#[test]
fn a_flat_part_is_sharp_where_a_bevel_of_another_material_leans_its_corners() {
    let look = crate::look::Look3::read(&json!({"roles": {"accent": "#1aa3c8"}})).unwrap();
    let read = |_: &str| Some(a_lid_and_its_two_bevels());
    let split_by_the_file = json!({"params": {"node": {"scene": 0}}});
    let split_by_the_item =
        json!({"params": {"node": 0}, "material": "clay", "materials": {"primitive.1": "trim"}});
    for mut board in [split_by_the_file, split_by_the_item] {
        board["kind"] = json!("mesh.asset@1");
        board["params"]["sha256"] = json!("0".repeat(64));
        let paint = json!({"kind": "material@1", "params": {}});
        let doc = json!({"size": [400, 300], "camera": "cam", "items": {
            "board": board, "clay": paint, "trim": paint,
            "cam": {"kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 2, 10], "target": [0, 0, 0], "fov": 40}}}});
        let scene = evaluate_with(&doc, 0, &look, &mut Labels::new(), &read).expect("a scene");
        let meshes: Vec<_> = (scene.layers.iter().flat_map(|l| &l.solids))
            .filter_map(|s| s.mesh.as_ref())
            .collect();
        assert_eq!(meshes.len(), 2, "one solid a material");
        for mesh in meshes {
            let sharp = crate::rounding::sharp_corners(mesh);
            for corners in sharp.chunks(4) {
                assert_eq!(corners, [false, true, true, false]);
            }
        }
    }
}
