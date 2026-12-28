use super::*;

const MS: i64 = 705_600;

/// A 3D scene looking down −z from 10 m at the origin, in an 800 × 600 panel: a 2 m box at
/// the origin and a 1 m box 3 m nearer the eye, both on the line of sight.
fn scene() -> Value {
    let solid = |id: &str, size: f64, z: f64, order: &str| {
        json!({"id": id, "kind": "test.solid@1", "name": id, "order": order,
                "params": {"size": [size, size, size]}, "at": {"pos": [0, 0, z]}})
    };
    json!({
        "format": 1, "profile": "scene", "size": [800, 600], "camera": "cam",
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 10], "fov": 40}},
            "near": solid("near", 1.0, 3.0, "a1"),
            "far": solid("far", 2.0, 0.0, "a2"),
        }
    })
}

fn scope(doc: &Value) -> Scope {
    Scope::new(
        doc,
        [0.0, 0.0, 800.0, 600.0],
        [1600.0, 900.0],
        Planted::default(),
    )
    .expect("the scene's camera reads")
}

fn click(s: &mut Scope, doc: &Value, t: i64, p: [f64; 2]) {
    s.input(
        doc,
        t,
        1,
        &Event::Down {
            pos: p,
            toggle: false,
            alt: false,
        },
    );
    s.input(doc, t + 60 * MS, 2, &Event::Up(p));
}

#[test]
fn a_click_in_3d_selects_the_nearest_box_under_the_pointer() {
    let doc = scene();
    let mut s = scope(&doc);
    // The centre: both boxes are under it; the near one wins on depth though it stacks first.
    click(&mut s, &doc, 0, [400.0, 300.0]);
    assert_eq!(s.selection, ["near"]);
    // 95 px right: past the near box's edge (about 78 px), inside the far one's (about 110 px).
    click(&mut s, &doc, 2000 * MS, [495.0, 300.0]);
    assert_eq!(s.selection, ["far"]);
    click(&mut s, &doc, 4000 * MS, [700.0, 300.0]);
    assert!(s.selection.is_empty(), "nothing is under the pointer there");
}

#[test]
fn a_click_on_a_target_picks_its_stage_and_never_selects_and_tab_then_enter_picks_the_next() {
    let mut doc = scene();
    doc["controls"] = json!({"steps": {"kind": "stages", "role": "tablist",
            "stages": {"a": {"label": "Near"}, "b": {"label": "Far"}},
            "targets": {"a": "near", "b": "far"}}});
    let mut s = scope(&doc);
    s.input(
        &doc,
        0,
        1,
        &Event::Down {
            pos: [400.0, 300.0],
            toggle: false,
            alt: false,
        },
    );
    let done = s.input(&doc, 60 * MS, 2, &Event::Up([400.0, 300.0]));
    assert_eq!(
        done.pick.map(|p| (p.option, p.label)),
        Some(("a".into(), "Near".into()))
    );
    assert!(
        s.selection.is_empty() && s.details.is_none(),
        "a pick never selects or opens a panel"
    );
    let key = |k: &str| Event::Key {
        key: k.into(),
        cmd: false,
        alt: false,
    };
    s.input(&doc, 120 * MS, 3, &key("Tab"));
    let done = s.input(&doc, 180 * MS, 4, &key("Enter"));
    assert_eq!(done.pick.map(|p| p.item), Some("far".into()));
    // An item that doesn't draw is never a target.
    doc["items"]["far"]["visible"] = json!(false);
    assert_eq!(pick_targets(&doc, &[]).len(), 1);
    // The planted wrong program selects the target too.
    let mut planted = Scope::new(
        &doc,
        [0.0, 0.0, 800.0, 600.0],
        [1600.0, 900.0],
        Planted {
            pick_selects: true,
            ..Planted::default()
        },
    )
    .expect("reads");
    click(&mut planted, &doc, 0, [400.0, 300.0]);
    assert_eq!(planted.selection, ["near"]);
}

#[test]
fn a_double_click_in_3d_flies_to_the_box_and_esc_backs_out() {
    let doc = scene();
    let mut s = scope(&doc);
    let before = s.pose();
    click(&mut s, &doc, 0, [400.0, 300.0]);
    assert_eq!(s.pose(), before, "a click never moves the camera");
    click(&mut s, &doc, 120 * MS, [400.0, 300.0]);
    let flown = s.pose();
    let levels: Vec<&str> = s.levels.iter().map(|l| l.id.as_str()).collect();
    assert_eq!(levels, ["near"]);
    assert_eq!(flown.target, [0.0, 0.0, 3.0], "the view centres on the box");
    assert!(flown.distance < before.distance, "and comes closer");
    // The box's bounding sphere fits the narrower side: its corners stay in the panel.
    let view = Projector::new(&flown, [800.0, 600.0], [800.0, 600.0]);
    for bits in 0..8 {
        let s = |axis: usize| if bits >> axis & 1 == 1 { 0.5 } else { -0.5 };
        let p = view.project([s(0), s(1), 3.0 + s(2)]).expect("in front");
        assert!((0.0..=800.0).contains(&p.x) && (0.0..=600.0).contains(&p.y));
    }
    let esc = Event::Key {
        key: "Escape".into(),
        cmd: false,
        alt: false,
    };
    s.input(&doc, 2000 * MS, 5, &esc);
    assert_eq!(
        s.pose(),
        before,
        "Esc gives back the camera before the flight"
    );
    assert!(s.levels.is_empty());
}

#[test]
fn a_drag_in_3d_turns_about_the_target() {
    let doc = scene();
    let mut s = scope(&doc);
    let before = s.pose();
    s.input(
        &doc,
        0,
        1,
        &Event::Down {
            pos: [700.0, 300.0],
            toggle: false,
            alt: false,
        },
    );
    s.input(&doc, 16 * MS, 2, &Event::Move([760.0, 300.0]));
    let done = s.input(&doc, 32 * MS, 3, &Event::Up([760.0, 300.0]));
    let after = s.pose();
    assert_ne!(after.azimuth, before.azimuth, "the drag turns");
    assert_eq!(after.target, before.target, "about the target, which stays");
    assert_eq!(done.commits, [3], "one commit, on the release");
}

/// A flat board, page = panel (800 × 450): you wrote `note`; alpha wrote `region`, which
/// holds `box`, and `line`.
fn board() -> Value {
    let item = |id: &str, kind: &str, layer: &str, x: f64, parent: Option<&str>| {
        let mut i = json!({"id": id, "kind": kind, "layer": layer, "name": id, "order": "a1",
                "params": {"box": [x, 100.0, 100.0, 100.0]}});
        if let Some(p) = parent {
            i["parent"] = json!(p);
        }
        i
    };
    json!({
        "format": 1, "profile": "board", "size": [800, 450],
        "layers": {"you-main": {"writer": "you:you"}, "alpha-main": {"writer": "agent:alpha"}},
        "items": {
            "note": item("note", "text@1", "you-main", 0.0, None),
            "region": item("region", "frame@1", "alpha-main", 200.0, None),
            "box": item("box", "rect@1", "alpha-main", 210.0, Some("region")),
            "line": item("line", "rect@1", "alpha-main", 500.0, None),
        }
    })
}

fn board_scope(doc: &Value) -> Scope {
    Scope::new(
        doc,
        [0.0, 0.0, 800.0, 450.0],
        [1600.0, 900.0],
        Planted::default(),
    )
    .expect("the board reads")
}

fn set(s: &mut Scope, doc: &Value, control: &str, value: Value) -> Done {
    let event = Event::Control {
        control: control.into(),
        value,
    };
    s.input(doc, 0, 9, &event)
}

#[test]
fn a_filter_hides_by_kind_or_writer_and_what_it_hides_cant_be_picked() {
    let doc = board();
    let mut s = board_scope(&doc);
    click(&mut s, &doc, 0, [550.0, 150.0]);
    assert_eq!(s.selection, ["line"], "shown, it's picked");
    let done = set(&mut s, &doc, "filter", json!({"writers": ["agent:alpha"]}));
    assert_eq!(done.commits, [9], "a control entry commits once");
    assert_eq!(s.hidden(&doc), ["box", "line", "region"]);
    click(&mut s, &doc, 2000 * MS, [550.0, 150.0]);
    assert!(s.selection.is_empty(), "hidden, it isn't");
    set(&mut s, &doc, "filter", json!({"kinds": ["text@1"]}));
    assert_eq!(s.hidden(&doc), ["note"]);
    set(&mut s, &doc, "filter", Value::Null);
    assert!(s.hidden(&doc).is_empty());
    let refused = set(&mut s, &doc, "lens", json!("taste"));
    assert!(
        refused.commits.is_empty(),
        "a value the control doesn't take commits nothing"
    );
}

#[test]
fn what_a_filtered_frame_holds_is_hidden_with_it_and_tab_passes_it_by() {
    let mut doc = board();
    let mut s = board_scope(&doc);
    set(&mut s, &doc, "filter", json!({"kinds": ["frame@1"]}));
    assert_eq!(s.hidden(&doc), ["box", "region"]);
    doc["controls"] = json!({"pick": {"kind": "select", "targets": {"a": "box", "b": "line"}}});
    let mut stops = [None, None, None];
    for stop in &mut stops {
        s.tab(&doc);
        *stop = s.focus.clone().and_then(|(_, target)| target);
    }
    let b = Some("b".to_string());
    assert_eq!(stops, [None, b, None]);
}

#[test]
fn isolation_keeps_an_item_with_its_parents_and_children_and_esc_ends_it_first() {
    let doc = board();
    let mut s = board_scope(&doc);
    set(&mut s, &doc, "isolate", json!("region"));
    assert_eq!(
        s.hidden(&doc),
        ["line", "note"],
        "region and the box it holds stay"
    );
    set(&mut s, &doc, "isolate", json!("box"));
    assert_eq!(
        s.hidden(&doc),
        ["line", "note"],
        "isolating the child keeps its parent"
    );
    s.full_screen = true;
    let esc = Event::Key {
        key: "Escape".into(),
        cmd: false,
        alt: false,
    };
    s.input(&doc, 0, 10, &esc);
    assert!(s.hidden(&doc).is_empty(), "the first Esc ends isolation");
    assert!(s.full_screen, "and only that");
    s.input(&doc, 0, 11, &esc);
    assert!(!s.full_screen, "the next leaves full screen");
}

#[test]
fn the_writer_lens_keys_each_shown_item_by_its_layers_writer() {
    let doc = board();
    let mut s = board_scope(&doc);
    set(&mut s, &doc, "lens", json!("writer"));
    set(&mut s, &doc, "filter", json!({"kinds": ["text@1"]}));
    let state = s.to_json(&doc, None, &Map::new());
    assert_eq!(state["lens"]["by"], json!("writer"));
    assert_eq!(
        state["lens"]["key"],
        json!({"region": "agent:alpha", "box": "agent:alpha", "line": "agent:alpha"}),
        "a hidden item has no key"
    );
    let mut later = doc.clone();
    later["items"]["line"]["params"]["box"][0] = json!(520.0);
    later["items"]
        .as_object_mut()
        .expect("items")
        .remove("note");
    set(&mut s, &doc, "lens", json!("changed"));
    let state = s.to_json(&later, Some(&doc), &Map::new());
    assert_eq!(
        state["changed"],
        json!({"line": "changed", "note": "removed"})
    );
    assert_eq!(state["lens"]["key"]["line"], json!("changed"));
    assert_eq!(state["lens"]["key"]["box"], json!("same"));
}

#[test]
fn a_click_in_3d_takes_the_box_nearest_under_the_pointer_not_the_face_nearest_on_average() {
    let doc = json!({
        "format": 1, "profile": "scene", "size": [800, 600], "camera": "cam",
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0.5, 0], "position": [0, 5, 10], "fov": 40}},
            "floor": {"id": "floor", "kind": "test.solid@1", "name": "floor", "order": "a1",
                "params": {"size": [20, 0.1, 10]}, "at": {"pos": [0, -0.05, 4]}},
            "cell": {"id": "cell", "kind": "test.solid@1", "name": "cell", "order": "a2",
                "params": {"size": [1, 1, 1]}, "at": {"pos": [0, 0.5, 0]}},
        }
    });
    let mut s = scope(&doc);
    click(&mut s, &doc, 0, [400.0, 330.0]);
    assert_eq!(s.selection, ["cell"], "on the cell's front face");
    click(&mut s, &doc, 2000 * MS, [400.0, 360.0]);
    assert_eq!(s.selection, ["cell"], "low on the cell's front face");
    click(&mut s, &doc, 4000 * MS, [400.0, 400.0]);
    assert_eq!(s.selection, ["floor"], "below the cell");
}

#[test]
fn a_click_in_3d_hits_a_point_or_a_line_within_a_few_px_of_it() {
    // The scene's camera, with a point 2 m right of the target and a rail 2 m below it.
    let mut doc = scene();
    let items = doc["items"].as_object_mut().expect("items");
    items.remove("near");
    items.remove("far");
    items.insert(
            "dot".into(),
            json!({"id": "dot", "kind": "test.point@1", "name": "Dot", "order": "a1", "at": {"pos": [2, 0, 0]}}),
        );
    items.insert(
        "rail".into(),
        json!({"id": "rail", "kind": "test.line@1", "name": "Rail", "order": "a2",
                "params": {"points": [[-3, -2, 0], [3, -2, 0]]}}),
    );
    let mut s = scope(&doc);
    // 2 m at 10 m is 2 × focal ÷ 10 px from the centre, focal = 400 ÷ tan 20°.
    let px = 2.0 * 400.0 / crate::ops::tan(crate::ops::rad(20.0)) / 10.0;
    click(&mut s, &doc, 0, [400.0 + px + 5.0, 300.0]);
    assert_eq!(s.selection, ["dot"], "5 px from the point");
    click(&mut s, &doc, 2000 * MS, [450.0, 300.0 + px - 4.0]);
    assert_eq!(s.selection, ["rail"], "4 px from the rail");
    click(&mut s, &doc, 4000 * MS, [450.0, 300.0 + px - 20.0]);
    assert!(s.selection.is_empty(), "20 px from both");
}

#[test]
fn selecting_a_bound_value_lights_the_verdicts_that_read_its_state() {
    let mut doc = board();
    doc["bound_values"] = json!({
        "b1": {"target": "items/note/params/text", "source": "reading:rd-latency"},
        "b2": {"target": "items/line/params/text", "source": "reading:rd-errors"},
    });
    let verdicts: Map<String, Value> = serde_json::from_value(json!({
            "vd-1": {"outcome": "PASS", "key": {"state_digests": {"reading:rd-latency": "sha-a"}}},
            "vd-2": {"outcome": "PASS", "key": {"state_digests": {"reading:rd-errors": "sha-b"}}},
            "vd-3": {"outcome": "FAIL", "key": {"state_digests": {"reading:rd-latency": "sha-a", "reading:rd-cpu": "sha-c"}}},
        }))
        .expect("verdicts");
    let mut s = board_scope(&doc);
    click(&mut s, &doc, 0, [50.0, 150.0]);
    assert_eq!(s.selection, ["note"]);
    assert_eq!(
        s.to_json(&doc, None, &verdicts)["stale_if_changed"],
        json!(["vd-1", "vd-3"])
    );
    click(&mut s, &doc, 2000 * MS, [250.0, 150.0]);
    assert_eq!(s.selection, ["region"], "a region shows no bound value");
    assert_eq!(s.stale_if_changed(&doc, &verdicts), Vec::<String>::new());
}

#[test]
fn the_view_document_hides_what_the_view_hides_and_paints_the_lens_and_saves_nothing() {
    let doc = board();
    let mut s = board_scope(&doc);
    set(&mut s, &doc, "filter", json!({"kinds": ["text@1"]}));
    set(&mut s, &doc, "lens", json!("writer"));
    let view = s.view_document(&doc, None);
    assert_eq!(view["items"]["note"]["visible"], json!(false));
    assert_eq!(
        view["items"]["line"]["params"]["paint"]["fill"]["role"],
        json!("accent")
    );
    assert_eq!(
        view["items"]["note"]["params"]["paint"]["fill"]["role"],
        json!("ink")
    );
    assert_eq!(doc, board(), "the document itself is unchanged");
}

#[test]
fn the_palette_flies_to_a_place_the_piece_names_when_no_item_has_that_name() {
    let mut doc = board();
    doc["viewer_tools"] = json!({"goto": {"places": [
        {"name": "Café Row", "point": [500.0, 150.0]},
        {"name": "Harbour Square", "bounds": [210.0, 110.0, 80.0, 60.0]},
    ]}});
    let mut s = board_scope(&doc);
    let key = |key: &str, cmd: bool| Event::Key {
        key: key.into(),
        cmd,
        alt: false,
    };
    s.input(&doc, 0, 1, &key("k", true));
    s.input(&doc, 0, 2, &Event::Text("harb".into()));
    s.input(&doc, 0, 3, &key("Return", false));
    s.settle(&doc, 1000 * MS);
    let pose = s.pose();
    assert_eq!([pose.target[0], pose.target[1]], [250.0, 140.0]);
}

#[test]
fn a_view_typed_while_the_camera_turns_idle_holds_until_the_idle_wait_runs_again() {
    let mut doc = scene();
    doc["items"]["cam"]["params"]["user"] = json!({"idle_turn": {"after": 1, "rate": 10}});
    let mut s = scope(&doc);
    let second = 1000 * MS;
    s.settle(&doc, 3 * second);
    let turned = s.offsets.azimuth;
    s.read_view(&doc, "0, 0, 0, 45, 10, 10")
        .expect("six numbers read as a 3D view");
    let put = s.offsets;
    s.settle(&doc, 3 * second + 500 * MS);
    assert_ne!(turned, 0.0);
    assert_eq!(s.offsets, put);
}

#[test]
fn the_axis_markers_sit_in_the_drawn_frame_when_the_panel_is_another_shape() {
    let mut doc = scene();
    doc["size"] = json!([480, 240]);
    doc["items"]["cam"]["params"]["user"] = json!({"turn": 0.25});
    for (panel, frame) in [
        ([0.0, 0.0, 960.0, 540.0], [0.0, 0.0, 960.0, 480.0]),
        ([10.0, 20.0, 960.0, 300.0], [10.0, 20.0, 600.0, 300.0]),
    ] {
        let s = Scope::new(&doc, panel, [1600.0, 900.0], Planted::default())
            .expect("the scene's camera reads");
        assert_eq!(s.drawn(), frame);
        let outside: Vec<String> = s
            .markers()
            .into_iter()
            .filter(|m| {
                !(frame[0]..frame[0] + frame[2]).contains(&m.pos[0])
                    || !(frame[1]..frame[1] + frame[3]).contains(&m.pos[1])
            })
            .map(|m| format!("{} at {:?}", m.axis, m.pos))
            .collect();
        assert_eq!(outside, Vec::<String>::new(), "in the panel {panel:?}");
    }
}

#[test]
fn a_flat_page_whose_camera_pans_at_the_edge_is_seen_to_the_panel_s_edges_and_pans_there() {
    let doc = json!({
        "format": 1, "profile": "board", "size": [400, 300], "camera": "cam",
        "items": {"cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
            "params": {"projection": "orthographic", "target": [200, 150, 0], "view_width": 400,
                "user": {"pan": {"edge": {"margin": 8, "rate": 0.5}}}}}},
    });
    let in_a = |panel: [f64; 4]| {
        let mut s = Scope::new(&doc, panel, [1600.0, 900.0], Planted::default())
            .expect("the page's camera reads");
        s.revised(&doc, true).expect("a flat page");
        s
    };
    let tall = in_a([10.0, 20.0, 400.0, 600.0]);
    assert_eq!(tall.drawn(), [10.0, 170.0, 400.0, 300.0]);
    assert_eq!(tall.region(), Some([0.0, -150.0, 400.0, 600.0]));
    let mut s = in_a([10.0, 20.0, 800.0, 300.0]);
    assert_eq!(s.drawn(), [210.0, 20.0, 400.0, 300.0]);
    assert_eq!(s.region(), Some([-200.0, 0.0, 800.0, 300.0]));
    let beside = s.point(&doc, [110.0, 170.0]).region;
    assert_eq!(beside, Some([-108.0, 142.0, 16.0, 16.0]));
    for (x, pans) in [(212.0, false), (14.0, true), (608.0, false), (806.0, true)] {
        s.pointed(&Event::Move([x, 170.0]), 0);
        assert_eq!(s.gliding(), pans, "with the pointer at {x}");
    }
    s.revised(&doc, false).expect("a scene");
    assert_eq!(s.drawn(), [10.0, 20.0, 400.0, 300.0]);
}

#[test]
fn a_place_on_a_small_image_is_a_region_of_it_wherever_the_image_lies() {
    let mut doc = json!({"size": [800, 600], "items": {"icon": {"id": "icon", "kind": "image@1",
        "name": "Icon", "order": "a1", "params": {"asset": "a".repeat(64), "alt": "A cart"}}}});
    let s = scope(&doc);
    for x in (1..400).map(|tenth| f64::from(tenth) / 10.0) {
        doc["items"]["icon"]["params"]["box"] = json!([x, 20, 8, 8]);
        let on_it = s.point(&doc, [x + 4.0, 24.0]);
        let [left, top, wide, high] = on_it.region.expect("a place on the image");
        let off = [left - x, top - 20.0, wide - 8.0, high - 8.0];
        assert!(off.iter().all(|by| by.abs() < 1e-9), "at {x}: {off:?}");
    }
}

#[test]
fn a_camera_that_gives_no_view_leaves_a_flat_page_as_it_lies() {
    let page = |params: &Value| {
        json!({"format": 1, "profile": "board", "size": [400, 300], "camera": "cam",
            "items": {"cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
                "params": params}}})
    };
    let as_it_lies = scope(&json!({"size": [400, 300]})).pose();
    for params in [
        json!({"projection": "orthographic"}),
        json!({"projection": "orthographic", "view_width": 100}),
        json!({"projection": "orthographic", "target": [90, 90, 0]}),
        json!({"projection": "orthographic", "target": {"0": 90}}),
        json!({"projection": "orthographic", "position": [100, 90, 900]}),
        json!({"projection": "perspective"}),
    ] {
        assert_eq!(scope(&page(&params)).pose(), as_it_lies, "{params}");
    }
}

#[test]
fn a_flat_page_is_seen_through_a_flat_camera_alone_and_a_scene_through_one_with_an_eye() {
    let seen = |params: &Value, flat_page: bool| {
        let doc = json!({"format": 1, "profile": "board", "size": [400, 300], "camera": "cam",
            "items": {"cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
                "params": params}}});
        let mut s = scope(&doc);
        s.revised(&doc, flat_page).expect("the camera reads");
        s.pose()
    };
    let flat = json!({"projection": "orthographic", "target": [100, 90, 0], "view_width": 200});
    let straight_on = seen(&flat, true);
    let as_it_lies = scope(&json!({"size": [400, 300]})).pose();
    assert_eq!(straight_on.target, [100.0, 90.0, 0.0]);
    assert_eq!(seen(&flat, false), as_it_lies, "a scene no eye looks at");
    let mut framing = flat.clone();
    framing["fit"] = json!({"keep": ["card"]});
    assert_eq!(seen(&framing, true), straight_on, "a flat page, {framing}");
    for (camera, on_a_page) in [
        (
            json!({"projection": "orthographic", "target": [100, 90, 0], "view_width": 200,
                "position": [100, 90, 900]}),
            &straight_on,
        ),
        (
            json!({"projection": "orthographic", "target": [100, 90, 0], "view_width": 200,
                "orbit": {"azimuth": 0, "elevation": 0, "distance": 900}}),
            &straight_on,
        ),
        (
            json!({"projection": "isometric", "target": [100, 90, 0], "view_width": 200}),
            &as_it_lies,
        ),
        (
            json!({"projection": "perspective", "target": [100, 90, 0], "position": [100, 90, 900]}),
            &as_it_lies,
        ),
    ] {
        assert_eq!(&seen(&camera, true), on_a_page, "a flat page, {camera}");
        assert!(!seen(&camera, false).flat, "a scene, {camera}");
    }
}

#[test]
fn the_camera_says_when_it_next_moves_on_its_own() {
    let mut doc = scene();
    assert_eq!(scope(&doc).moves_at(), None);
    doc["items"]["cam"]["params"]["user"] = json!({"idle_turn": {"after": 1, "rate": 10}});
    let mut s = scope(&doc);
    s.settle(&doc, 500 * MS);
    assert_eq!(s.moves_at(), Some(1000 * MS));
    s.settle(&doc, 1500 * MS);
    assert_eq!(s.moves_at(), Some(1500 * MS));
}

#[test]
fn a_release_a_frame_after_the_last_move_at_its_place_keeps_the_fling() {
    let mut doc = scene();
    doc["items"]["cam"]["params"]["user"] = json!({"fling": {"decay": 0.3}});
    let mut s = scope(&doc);
    let down = Event::Down {
        pos: [700.0, 300.0],
        toggle: false,
        alt: false,
    };
    s.input(&doc, 0, 1, &down);
    s.input(&doc, 16 * MS, 2, &Event::Move([730.0, 300.0]));
    s.input(&doc, 32 * MS, 3, &Event::Move([760.0, 300.0]));
    s.input(&doc, 34 * MS, 4, &Event::Up([760.0, 300.0]));
    let released = s.pose();
    s.settle(&doc, 534 * MS);
    assert_ne!(
        s.pose().azimuth,
        released.azimuth,
        "the view coasts on after the release"
    );
}

fn turned_scope(doc: &Value) -> Scope {
    let mut s = scope(doc);
    let press = Event::Down {
        pos: [100.0, 100.0],
        toggle: false,
        alt: false,
    };
    s.input(doc, 0, 1, &press);
    s.input(doc, 20 * MS, 1, &Event::Move([300.0, 160.0]));
    s.input(doc, 40 * MS, 1, &Event::Up([300.0, 160.0]));
    let wheel = Event::Scroll {
        phase: Phase::Change,
        pos: [500.0, 200.0],
        delta: [0.0, -120.0],
    };
    s.input(doc, 60 * MS, 2, &wheel);
    assert!(s.offsets.azimuth != 0.0 && s.offsets.elevation != 0.0 && s.offsets.zoom != 1.0);
    s
}

#[test]
fn a_reset_eases_the_turn_and_the_zoom_out_over_ease_back_and_ends_on_the_authored_view() {
    let mut doc = scene();
    doc["items"]["cam"]["params"]["yield"] = json!({"ease_back": 2});
    let authored = scope(&doc).pose();
    let mut s = turned_scope(&doc);
    let from = s.offsets;
    s.reset(&doc, 100 * MS, false);
    s.settle(&doc, 1100 * MS);
    assert!((s.offsets.azimuth - from.azimuth / 2.0).abs() < 1e-9);
    assert!((s.offsets.elevation - from.elevation / 2.0).abs() < 1e-9);
    assert!((s.offsets.zoom * s.offsets.zoom - from.zoom).abs() < 1e-9);
    assert!(s.gliding());
    s.settle(&doc, 2100 * MS);
    assert!(!s.gliding() && !s.moved());
    assert_eq!(s.pose(), authored);
    s.snap_view();
    assert_eq!(s.pose(), authored);
}

#[test]
fn the_axis_markers_point_the_way_the_axes_are_drawn_as_the_camera_moves_and_rolls() {
    let mut doc = scene();
    doc["items"]["cam"]["params"]["user"] = json!({"move": "orbit"});
    let mut s = scope(&doc);
    for (position, roll) in [([9, 1, 0], 0), ([3, 4, -6], 35)] {
        let mut there = doc["items"]["cam"]["params"].clone();
        (there["position"], there["roll"]) = (json!(position), json!(roll));
        s.shot_camera(&doc, there.as_object()).expect("it reads");
        let seen = Projector::new(&s.pose(), [800.0, 600.0], [800.0, 600.0]);
        assert_eq!(s.markers().len(), 6);
        for m in s.markers() {
            let axis = "xyz".find(&m.axis[1..]).expect("an axis");
            let mut end = [0.0; 3];
            end[axis] = if m.plus() { 1.0 } else { -1.0 };
            let end = seen.project(end).expect("it is in view");
            let (drawn, marked) = (
                [end.x - 400.0, end.y - 300.0],
                [m.pos[0] - 44.0, m.pos[1] - 556.0],
            );
            let across = drawn[0] * marked[1] - drawn[1] * marked[0];
            let along = drawn[0] * marked[0] + drawn[1] * marked[1];
            assert!(
                across.abs() < 1e-6 && along > 1.0,
                "from {position:?} rolled {roll} the axis {} is drawn towards {drawn:?} and marked at {marked:?}",
                m.axis
            );
        }
    }
}

#[test]
fn a_reset_with_reduced_motion_cuts_and_a_drag_takes_over_a_reset_under_way() {
    let doc = scene();
    let mut cut = turned_scope(&doc);
    cut.reset(&doc, 100 * MS, true);
    assert!(!cut.gliding() && !cut.moved());

    let mut s = turned_scope(&doc);
    s.reset(&doc, 100 * MS, false);
    s.settle(&doc, 700 * MS);
    let half = s.offsets.azimuth;
    let press = Event::Down {
        pos: [100.0, 100.0],
        toggle: false,
        alt: false,
    };
    s.input(&doc, 700 * MS, 3, &press);
    s.input(&doc, 720 * MS, 3, &Event::Move([110.0, 100.0]));
    s.settle(&doc, 5000 * MS);
    let turned = s.offsets.azimuth - half;
    assert!(turned != 0.0 && turned.abs() < 5.0, "turned {turned}");
}
