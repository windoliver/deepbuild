#![cfg(target_os = "macos")]

mod common;

use image::RgbaImage;
use serde_json::{json, Map, Value};

const SIZE: [u32; 2] = [240, 160];

fn solid(id: &str, kind: &str, params: Value, pos: [f64; 3], role: &str) -> (String, Value) {
    let mut params = params;
    params["paint"] = json!({"fill": {"role": role}});
    let item = json!({"id": id, "name": id, "order": id, "layer": "main", "kind": kind,
        "params": params, "at": {"pos": pos}});
    (id.to_string(), item)
}

fn page(view: Value, casts: bool, stone: bool, solids: Vec<(String, Value)>) -> Value {
    let mut items: Map<String, Value> = solids.into_iter().collect();
    if stone {
        for item in items.values_mut() {
            item["params"]
                .as_object_mut()
                .expect("params")
                .remove("paint");
            item["material"] = json!("stone");
        }
        items.insert(
            "stone".into(),
            json!({"id": "stone", "name": "stone", "order": "stone", "layer": "main", "kind": "material@1",
                "params": {"base_color": [0.4, 0.4, 0.4, 1], "roughness": 0.9}}),
        );
    }
    items.insert(
        "cam".into(),
        json!({"id": "cam", "name": "cam", "order": "cam", "layer": "main", "kind": "camera@1", "params": view}),
    );
    items.insert(
        "sun".into(),
        json!({"id": "sun", "name": "sun", "order": "sun", "layer": "main", "kind": "light.sun@1",
            "params": {"illuminance": 3, "shadow": casts}, "at": {"rot": [-50, -60, 0]}}),
    );
    json!({
        "format": 1, "id": "ground", "profile": "scene", "title": "Solids on a ground",
        "description": "Solids on a flat ground under one sun.", "size": SIZE, "camera": "cam",
        "transport": {"span": "1s"}, "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn near(projection: &str) -> Value {
    let mut view = json!({"projection": projection, "position": [14, 16, 22], "target": [0, 1, 0]});
    let (key, value) = match projection {
        "perspective" => ("fov", 40),
        _ => ("view_width", 26),
    };
    view[key] = json!(value);
    view
}

fn pictures<const N: usize>(name: &str, pages: [Value; N]) -> [RgbaImage; N] {
    let dir = std::env::temp_dir().join(format!("deep-solids-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let look: Value =
        serde_json::from_str(include_str!("../../deep-canvas-marks/looks/clean.json"))
            .expect("the clean look");
    let calls: Vec<Value> = (pages.iter().enumerate())
        .map(|(k, doc)| {
            let path = dir.join(format!("{k}.json"));
            std::fs::write(&path, doc.to_string()).expect("the document is written");
            json!({"call": "view3d", "doc": path, "look": look, "size": SIZE, "frames": 1,
                "capture": [0], "targets": ["final"]})
        })
        .collect();
    let replies = common::run(&dir, &[], json!(calls));
    let drawn = std::array::from_fn(|k| {
        let name = replies[k]["frames"][0]["final"].as_str();
        let name = name.unwrap_or_else(|| panic!("page {k} is drawn: {}", replies[k]));
        image::open(dir.join(format!("{name}.png")))
            .expect("the page's picture")
            .to_rgba8()
    });
    let _ = std::fs::remove_dir_all(&dir);
    drawn
}

fn apart(a: &RgbaImage, b: &RgbaImage) -> usize {
    let far = |a: &[u8; 4], b: &[u8; 4]| a.iter().zip(b).any(|(a, b)| a.abs_diff(*b) > 8);
    (a.pixels().zip(b.pixels()))
        .filter(|(a, b)| far(&a.0, &b.0))
        .count()
}

#[test]
fn thin_plots_show_under_an_orthographic_camera_whichever_name_comes_first() {
    let from_above = json!({"projection": "orthographic", "position": [0, 420, 760],
        "target": [0, 0, 0], "view_width": 760});
    let plain = |plots: bool, [ground, plot]: [&str; 2]| {
        let mut solids = vec![solid(
            ground,
            "mark.box@1",
            json!({"size": [600, 2, 600]}),
            [0.0, -1.0, 0.0],
            "muted",
        )];
        solids.extend((0..5).filter(|_| plots).map(|i| {
            let pos = [f64::from(i) * 100.0 - 200.0, 0.5, 0.0];
            let id = format!("{plot}{i}");
            solid(
                &id,
                "mark.box@1",
                json!({"size": [60, 1, 60]}),
                pos,
                "accent",
            )
        }));
        page(from_above.clone(), false, false, solids)
    };
    let [bare, ground_first, plots_first] = pictures(
        "plots",
        [
            plain(false, ["a", "b"]),
            plain(true, ["a", "b"]),
            plain(true, ["b", "a"]),
        ],
    );
    let shown = [&ground_first, &plots_first].map(|p| apart(p, &bare));
    assert!(
        shown[0] > 700 && shown[0].abs_diff(shown[1]) < 60,
        "the five plots cover {shown:?} pixels, with the ground named first and with the plots"
    );
}

#[test]
fn a_built_ground_alone_looks_the_same_whether_its_sun_casts() {
    for projection in ["perspective", "orthographic"] {
        let bare = |casts| {
            let flat = json!({"terrain": {"height": 0, "size": [20, 20], "spacing": 4}});
            let ground = solid("ground", "plate@1", flat, [0.0; 3], "muted");
            page(near(projection), casts, false, vec![ground])
        };
        let [lit, plain] = pictures(projection, [bare(true), bare(false)]);
        let dark = apart(&lit, &plain);
        assert_eq!(
            dark, 0,
            "{projection}: {dark} pixels lie in no solid's shadow"
        );
    }
}

#[test]
fn a_built_block_throws_the_shadow_a_box_throws() {
    for (projection, stone) in [
        ("perspective", false),
        ("orthographic", false),
        ("orthographic", true),
    ] {
        let block = |kind: &str, params: Value| {
            let flat = json!({"terrain": {"height": 0, "size": [20, 20], "spacing": 4}});
            let ground = solid("ground", "plate@1", flat, [0.0; 3], "muted");
            let block = solid("post", kind, params, [2.0, 2.0, 3.0], "accent");
            page(near(projection), true, stone, vec![ground, block])
        };
        let square = json!([[-1, -2], [1, -2], [1, 2], [-1, 2]]);
        let built = json!({"outline": square, "depth": {"from": -1, "to": 1}});
        let [pulled, boxed] = pictures(
            &format!("{projection}-{stone}"),
            [
                block("extrude@1", built),
                block("mark.box@1", json!({"size": [2, 4, 2]})),
            ],
        );
        let wrong = apart(&pulled, &boxed);
        assert!(
            wrong < 40,
            "{projection}, stone {stone}: {wrong} pixels differ from the same box's page"
        );
    }
}
