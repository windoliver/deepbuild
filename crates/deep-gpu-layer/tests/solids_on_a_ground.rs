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
fn a_wide_ground_leaves_a_posts_shadow_as_it_is() {
    let on = |kind: &str, params: Value| {
        let view = json!({"projection": "perspective", "position": [4, 9, 5],
            "target": [0.5, 0.5, 0.5], "fov": 40});
        let size = json!({"size": [1, 2, 1]});
        let ground = solid("ground", kind, params, [0.0; 3], "muted");
        let post = solid("post", "mark.box@1", size, [0.0, 1.0, 0.0], "accent");
        page(view, true, false, vec![ground, post])
    };
    let plate = |height: &str, side: f64| json!({"terrain": {"height": height, "size": [side, side], "spacing": side / 50.0}});
    let steep = "max(0, abs(position.x) - 20) * 0.7";
    let across = json!([[-200, -1], [200, -1], [200, 0], [-200, 0]]);
    let slab = json!({"outline": across, "depth": {"from": -200, "to": 200}});
    let [narrow, valley, wide] = pictures(
        "wide",
        [
            on("plate@1", plate("0", 20.0)),
            on("plate@1", plate(steep, 400.0)),
            on("extrude@1", slab),
        ],
    );
    let moved = [&valley, &wide].map(|p| apart(p, &narrow));
    assert!(
        moved.iter().all(|m| *m < 10),
        "{moved:?} pixels differ from a 20 m ground's, in a valley and on a slab of 400 m"
    );
}

fn two_posts(view: Value, casts: bool, height: f64) -> Value {
    let flat = json!({"terrain": {"height": 0, "size": [60, 60], "spacing": 4}});
    let size = json!({"size": [1, 2, 1]});
    let post = |id: &str, x: f64| {
        solid(
            id,
            "mark.box@1",
            size.clone(),
            [x, height + 1.0, 0.0],
            "ink",
        )
    };
    let ground = solid("ground", "plate@1", flat, [0.0, height, 0.0], "muted");
    let solids = vec![ground, post("left", -10.0), post("right", 10.0)];
    let mut page = page(view, casts, false, solids);
    page["items"]["sun"]["at"] = json!({"rot": [-20, 0, 0]});
    page
}

#[test]
fn a_low_sun_leaves_the_ground_behind_the_shadows_lit() {
    for height in [0.0, -2.0] {
        let above = |x: f64| {
            json!({"projection": "perspective", "position": [x, height + 4.0, -2.5],
                "target": [x, height, -6.5], "fov": 50})
        };
        let pages = [(0.0, false), (0.0, true), (10.0, false), (10.0, true)];
        let [lit, between, lit_tip, tip] = pictures(
            &format!("low-sun{height}"),
            pages.map(|(x, casts)| two_posts(above(x), casts, height)),
        );
        let dark = [apart(&between, &lit), apart(&tip, &lit_tip)];
        assert!(
            dark[0] == 0 && dark[1] > 300,
            "on a ground at {height} m, {dark:?} pixels lie in shadow between the two posts and where one's shadow ends"
        );
    }
}

#[test]
fn a_ground_seen_from_far_does_not_shade_itself() {
    let far = json!({"projection": "perspective", "position": [0, 14, 20],
        "target": [0, 0, -4], "fov": 60});
    let [lit, cast] = pictures(
        "far",
        [false, true].map(|casts| two_posts(far.clone(), casts, 0.0)),
    );
    let middle = |p: &RgbaImage| image::imageops::crop_imm(p, 80, 0, 80, SIZE[1]).to_image();
    let dark = [apart(&middle(&cast), &middle(&lit)), apart(&cast, &lit)];
    assert!(
        dark[0] == 0 && dark[1] > 50,
        "{dark:?} pixels lie in shadow between the two posts and in the whole picture"
    );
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
