mod common;

use std::path::Path;

use serde_json::{json, Value};

const DOC: &str = "01JB1372S00000000000000001";

fn item(kind: &str, id: &str, order: &str, params: Value) -> Value {
    json!({"id": id, "name": id, "kind": kind, "order": order, "params": params})
}

fn stored(root: &Path, bytes: &[u8]) -> String {
    common::put(&root.join("evidence"), bytes)
}

fn numbers(values: &[f64]) -> Vec<u8> {
    values.iter().flat_map(|v| v.to_le_bytes()).collect()
}

fn two_regions_with_one_slanted_edge_between() -> Vec<u8> {
    let west = [-30., -30., -8., -30., 8., 30., -30., 30., -30., -30.];
    let east = [-8., -30., 30., -30., 30., 30., 8., 30., -8., -30.];
    let mut bytes = b"GEOSHAP1".to_vec();
    bytes.extend(common::words(&[1, 2, 10, 2, 2, 2, 2, 2, 1, 3]));
    bytes.resize(64, 0);
    bytes.extend(common::words(&[0, 5, 10]));
    bytes.extend(numbers(&west));
    bytes.extend(numbers(&east));
    for _ in ["region polygons", "polygon rings", "ring references"] {
        bytes.extend(common::words(&[0, 1, 2]));
    }
    let arcs_from_one = [1, 2];
    bytes.extend(common::words(&arcs_from_one));
    for _ in ["region keys", "region rows"] {
        bytes.extend(common::words(&[0, 1, 2]));
    }
    bytes.extend(numbers(&[1., 2., 1., 2.]));
    let values = bytes.len() as u32 + 16;
    bytes.extend(common::words(&[2, 1, 0, values]));
    bytes.extend(numbers(&[1., 2.]));
    bytes.extend(b"wev");
    bytes
}

fn exported(root: &Path, document: Value, export: Value) -> Value {
    let calls = json!([
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]},
        export,
    ]);
    let evidence = root.join("evidence");
    let mut replies = common::replies(&common::scenario(&evidence, &[DOC], calls));
    let shown = &replies[0];
    assert_eq!(
        shown["outcome"], "presented",
        "the document is shown: {shown}"
    );
    replies.remove(1)
}

fn left_edge(pages: &Path, k: usize) -> Option<f64> {
    let svg = std::fs::read_to_string(pages.join(format!("page-{k}.svg"))).unwrap_or_default();
    let bar = svg.lines().find(|l| l.contains("data-item=\"bar\""));
    let d = bar.and_then(|l| l.split(" d=\"M").nth(1));
    d.and_then(|d| d.split(' ').next()?.parse::<f64>().ok())
}

#[test]
fn a_series_by_stages_prints_each_stage_as_the_document_stands_then() {
    let root = common::root("1372-stages");
    let out = root.join("pages");
    let sheet = json!({"size": "a4", "landscape": true, "margin": 10, "dpi": 300});
    let page = json!({"box": [0, 0, 1188, 840], "page": sheet});
    let bar = json!({"box": [100, 100, 200, 60], "paint": {"fill": {"role": "ink"}}});
    let mut bar = item("rect@1", "bar", "a2", bar);
    bar["parent"] = json!("page");
    let stage = |name: &str, t: &str| json!({"kind": "stage", "name": name, "t": t});
    let document = json!({
        "format": 1, "profile": "figure", "title": "Stages", "description": "A bar that slides, a page a stage.",
        "size": [1188, 840], "transport": {"span": "4s", "frame_rate": [30, 1]},
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "markers": {"s1": stage("Start", "0s"), "s2": stage("Middle", "2s"), "s3": stage("End", "3s")},
        "channels": {"slide": {"target": "items/bar/params/box/0", "keys": {
            "k0": {"t": "0s", "value": 100, "ease": "linear"}, "k1": {"t": "4s", "value": 500}}}},
        "items": {"page": item("frame@1", "page", "a1", page), "bar": bar},
    });
    let export = json!({"call": "export", "doc": DOC, "out": out,
        "target": {"page": {"format": "svg"}}, "series": {"by": "stages"}});
    let reply = exported(&root, document, export);
    let edges = [1, 2, 3, 4].map(|k| left_edge(&out, k));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(
        edges,
        [Some(25.0), Some(75.0), Some(100.0), None],
        "the bar's left edge in mm on each stage's page: {reply}"
    );
}

#[test]
fn no_ground_shows_through_where_two_faces_of_a_solid_meet_on_a_printed_page() {
    let root = common::root("1372-seams");
    let out = root.join("cube.png");
    let mut cube = item("mark.box@1", "cube", "a4", json!({"size": [1, 1, 1]}));
    cube["material"] = json!("red");
    let red = json!({"base_color": [0.8, 0.05, 0.05, 1], "unlit": true});
    let sky = json!({"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]});
    let cam = json!({"projection": "orthographic", "position": [3, 2.2, 4], "target": [0, 0, 0], "view_width": 2.4});
    let sheet = json!({"size": [50.8, 50.8], "landscape": false, "margin": 0, "dpi": 150});
    let document = json!({
        "format": 1, "profile": "scene", "title": "Cube", "description": "A cube seen from a corner.",
        "size": [300, 300], "camera": "cam", "seed": 1, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "marks2d": "^1", "effects": "^1"}},
        "items": {
            "cam": item("camera@1", "cam", "a1", cam), "sky": item("sky@1", "sky", "a2", sky),
            "red": item("material@1", "red", "a3", red), "cube": cube,
            "page": item("frame@1", "page", "a5", json!({"box": [0, 0, 300, 300], "page": sheet})),
        },
    });
    let export =
        json!({"call": "export", "doc": DOC, "out": out, "target": {"page": {"format": "png"}}});
    let reply = exported(&root, document, export);
    let page = image::open(&out).map(|p| p.to_rgb8());
    let _ = std::fs::remove_dir_all(&root);
    let page = page.unwrap_or_else(|e| panic!("the page is a PNG: {e}, {reply}"));
    let face = page.get_pixel(150, 150).0;
    let mut inside = 0;
    let mut through = Vec::new();
    for y in 0..page.height() {
        let covered = |x: &u32| page.get_pixel(*x, y).0[0] > face[0] / 2;
        let Some(first) = (0..page.width()).find(covered) else {
            continue;
        };
        let last = (0..page.width()).rev().find(covered).unwrap_or(first);
        for x in first + 6..last.saturating_sub(5) {
            inside += 1;
            let here = page.get_pixel(x, y).0;
            if (0..3).any(|k| here[k].abs_diff(face[k]) > 10) {
                through.push([x, y]);
            }
        }
    }
    assert!(
        inside > 10_000,
        "the cube covers the page's middle: {inside} px"
    );
    assert!(
        through.is_empty(),
        "{} of the cube's {inside} px aren't its color {face:?}, from {:?}",
        through.len(),
        through.first()
    );
}

#[test]
fn a_map_prints_its_regions_and_no_ground_shows_between_two_neighbours() {
    let root = common::root("1372-regions");
    let out = root.join("map.png");
    let shapes = stored(&root, &two_regions_with_one_slanted_edge_between());
    let license = json!({"id": "CC0-1.0", "terms": "Public domain dedication.", "shareable": true, "credit": "Made by the #1372 test."});
    let sheet = json!({"size": [50.8, 50.8], "landscape": false, "margin": 0, "dpi": 150});
    let map = json!({"kind": "equirectangular", "center": [0, 0], "scale": 0.038});
    let mut map = item("projection@1", "map", "a2", map);
    map["at"] = json!({"pos": [150, 150, 0]});
    let classes = json!({"type": "classes", "breaks": [1.5], "closed": "left", "roles": ["term_bright_black", "ink"], "missing": {"role": "ground", "label": "No data"}});
    let land = json!({"mark": "regions", "shapes": "land", "columns": {"v": {"from": "land", "column": "v"}},
        "encode": {"role": {"column": "v", "scale": "classes"}}});
    let mut items = json!({
        "page": item("frame@1", "page", "a1", json!({"box": [0, 0, 300, 300], "page": sheet})),
        "map": map, "classes": item("scale@1", "classes", "a3", classes), "land": item("marks@1", "land", "a4", land),
    });
    for id in ["map", "land"] {
        items[id]["parent"] = json!("page");
    }
    let document = json!({
        "format": 1, "profile": "figure", "title": "Two regions", "description": "Two regions that share an edge.",
        "size": [300, 300], "requires": {"modules": {"marks2d": "^1", "geo": "^1"}},
        "assets": {"land": {"sha256": shapes, "license": license}}, "items": items,
    });
    let export =
        json!({"call": "export", "doc": DOC, "out": out, "target": {"page": {"format": "png"}}});
    let reply = exported(&root, document, export);
    let page = image::open(&out).map(|p| p.to_rgb8());
    let _ = std::fs::remove_dir_all(&root);
    let page = page.unwrap_or_else(|e| panic!("the page is a PNG: {e}, {reply}"));
    let [west, east, ground] =
        [[80, 150], [220, 150], [290, 290]].map(|[x, y]| page.get_pixel(x, y).0);
    assert!(
        west != east && west != ground && east != ground,
        "each region has its own color on the ground: {west:?} {east:?} {ground:?}"
    );
    let between = |k: usize, v: u8| {
        let (low, high) = (west[k].min(east[k]), west[k].max(east[k]));
        (low.saturating_sub(10)..=high.saturating_add(10)).contains(&v)
    };
    let inside = (60..240).flat_map(|y| (60..240).map(move |x| [x, y]));
    let through: Vec<[u32; 2]> = inside
        .filter(|[x, y]| (0..3).any(|k| !between(k, page.get_pixel(*x, *y).0[k])))
        .collect();
    assert!(
        through.is_empty(),
        "{} px between {west:?} and {east:?} show the ground {ground:?}, from {:?}",
        through.len(),
        through.first()
    );
}

#[test]
fn a_length_a_row_sets_in_mm_is_that_long_on_its_page() {
    let root = common::root("1372-row-lengths");
    let out = root.join("pages");
    let table = stored(&root, b"name,left\nNear,50mm\nFar,100mm\n");
    let sheet = json!({"size": "a4", "landscape": true, "margin": 10, "dpi": 300});
    let page = json!({"box": [0, 0, 1188, 840], "page": sheet});
    let bar = json!({"box": [100, 100, 200, 60], "paint": {"fill": {"role": "ink"}}});
    let mut bar = item("rect@1", "bar", "a2", bar);
    bar["parent"] = json!("page");
    let source = json!({"name": "The #1372 test", "year": 2024, "edition": "first"});
    let document = json!({
        "format": 1, "profile": "figure", "title": "Rows", "description": "A bar placed by a table's rows.",
        "size": [1188, 840], "requires": {"modules": {"marks2d": "^1"}},
        "assets": {"rows": {"sha256": table, "kind": "table", "source": source}},
        "items": {"page": item("frame@1", "page", "a1", page), "bar": bar},
    });
    let export = json!({"call": "export", "doc": DOC, "out": out, "target": {"page": {"format": "svg"}},
        "series": {"by": {"rows": "rows"}, "set": [{"path": "items/bar/params/box/0", "from": "left"}]}});
    let reply = exported(&root, document, export);
    let edges = [1, 2].map(|k| left_edge(&out, k));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(
        edges,
        [Some(50.0), Some(100.0)],
        "the bar's left edge in mm on each row's page: {reply}"
    );
}

#[test]
fn a_row_sets_a_part_of_a_place_its_item_leaves_at_the_default() {
    let root = common::root("1372-row-places");
    let out = root.join("pages");
    let table = stored(&root, b"name,left\nNear,200\nFar,400\n");
    let sheet = json!({"size": "a4", "landscape": true, "margin": 10, "dpi": 300});
    let page = json!({"box": [0, 0, 1188, 840], "page": sheet});
    let bar = json!({"box": [0, 100, 200, 60], "paint": {"fill": {"role": "ink"}}});
    let mut bar = item("rect@1", "bar", "a2", bar);
    bar["parent"] = json!("page");
    let source = json!({"name": "The #1372 test", "year": 2024, "edition": "first"});
    let document = json!({
        "format": 1, "profile": "figure", "title": "Rows", "description": "A bar placed by a table's rows.",
        "size": [1188, 840], "requires": {"modules": {"marks2d": "^1"}},
        "assets": {"rows": {"sha256": table, "kind": "table", "source": source}},
        "items": {"page": item("frame@1", "page", "a1", page), "bar": bar},
    });
    let export = json!({"call": "export", "doc": DOC, "out": out, "target": {"page": {"format": "svg"}},
        "series": {"by": {"rows": "rows"}, "set": [{"path": "items/bar/at/pos/0", "from": "left"}]}});
    let reply = exported(&root, document, export);
    let edges = [1, 2].map(|k| left_edge(&out, k));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(
        edges,
        [Some(50.0), Some(100.0)],
        "the bar's left edge in mm on each row's page: {reply}"
    );
}

#[test]
fn a_picture_on_a_page_covers_its_own_solid_and_not_the_edges_of_others() {
    let root = common::root("1372-own-picture");
    let out = root.join("blocks.svg");
    let unlit = |rgb: [f64; 3]| json!({"base_color": [rgb[0], rgb[1], rgb[2], 1], "unlit": true});
    let solid = |kind: &str, id: &str, order: &str, size: [f64; 3], pos: [f64; 3], of: &str| {
        let mut solid = item(kind, id, order, json!({"size": size}));
        solid["at"] = json!({"pos": pos});
        solid["material"] = json!(of);
        solid
    };
    let cam = json!({"projection": "orthographic", "position": [9, 8, 11], "target": [0, 0.6, 0], "view_width": 9});
    let sky = json!({"top": [0.9, 0.93, 0.95, 1], "low": [0.9, 0.93, 0.95, 1], "ambient_top": [0.4, 0.4, 0.4], "ambient_low": [0.3, 0.3, 0.3]});
    let gold = json!({"base_color": [0.85, 0.6, 0.15, 1], "roughness": 0.3});
    let sheet = json!({"size": [101.6, 76.2], "landscape": false, "margin": 0, "dpi": 200});
    let mut turned = solid(
        "mark.box@1",
        "beam",
        "b5",
        [3.4, 0.14, 0.14],
        [0.2, 0.75, 1.5],
        "roof",
    );
    turned["at"]["rot"] = json!([0, 25, 0]);
    let document = json!({
        "format": 1, "profile": "scene", "title": "Blocks", "description": "A lit ball among flat blocks.",
        "size": [800, 600], "camera": "cam", "seed": 1, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1", "marks2d": "^1", "effects": "^1"}},
        "items": {
            "cam": item("camera@1", "cam", "a1", cam), "sky": item("sky@1", "sky", "a2", sky),
            "ground": item("material@1", "ground", "a3", unlit([0.55, 0.6, 0.45])),
            "wall": item("material@1", "wall", "a4", unlit([0.62, 0.58, 0.5])),
            "roof": item("material@1", "roof", "a5", unlit([0.58, 0.18, 0.1])),
            "gold": item("material@1", "gold", "a6", gold),
            "plot": solid("mark.box@1", "plot", "b1", [6., 0.1, 5.], [0., -0.05, 0.], "ground"),
            "hall": solid("mark.box@1", "hall", "b2", [2.4, 1.2, 1.4], [-0.8, 0.6, 0.6], "wall"),
            "tiles": solid("mark.box@1", "tiles", "b3", [2.6, 0.16, 1.6], [-0.8, 1.28, 0.6], "roof"),
            "tower": solid("mark.box@1", "tower", "b4", [0.8, 2.6, 0.8], [-1.8, 1.3, -0.9], "wall"),
            "beam": turned,
            "ball": solid("mark.sphere@1", "ball", "b6", [0.7, 0.7, 0.7], [1.6, 0.35, 1.7], "gold"),
            "page": item("frame@1", "page", "c1", json!({"box": [0, 0, 800, 600], "page": sheet})),
        },
    });
    let export =
        json!({"call": "export", "doc": DOC, "out": out, "target": {"page": {"format": "svg"}}});
    let reply = exported(&root, document, export);
    let _ = std::fs::remove_dir_all(&root);
    let pictures = reply
        .pointer("/receipt/pages/0/images")
        .and_then(Value::as_array);
    let pictures = pictures.unwrap_or_else(|| panic!("the page lists its pictures: {reply}"));
    let across = 0.7 / 9.0 * 101.6;
    let near = |mm: &Value| (mm.as_f64().unwrap_or(0.0) - across).abs() < 1.0;
    assert!(
        pictures.len() == 1 && near(&pictures[0]["rect_mm"][2]) && near(&pictures[0]["rect_mm"][3]),
        "the ball is {across:.1} mm across, its picture {pictures:?}"
    );
}

#[test]
fn a_printed_scale_of_classes_lists_its_legend_whether_or_not_its_default_place_is_written() {
    let sheet = json!({"size": "a4", "landscape": true, "margin": 10, "dpi": 300});
    let classes = json!({"type": "classes", "breaks": [1.5], "closed": "left", "roles": ["term_bright_black", "ink"], "missing": {"role": "ground", "label": "No data"}});
    for (name, at) in [
        ("absent", None),
        ("written", Some(json!({"pos": [0, 0, 0]}))),
    ] {
        let root = common::root(&format!("1372-legend-{name}"));
        let mut scale = item("scale@1", "classes", "a2", classes.clone());
        scale["parent"] = json!("page");
        if let Some(at) = at {
            scale["at"] = at;
        }
        let document = json!({
            "format": 1, "profile": "figure", "title": "Classes", "description": "A scale of classes on a page.",
            "size": [1188, 840], "requires": {"modules": {"marks2d": "^1"}},
            "items": {"page": item("frame@1", "page", "a1", json!({"box": [0, 0, 1188, 840], "page": sheet})), "classes": scale},
        });
        let export = json!({"call": "export", "doc": DOC, "out": root.join("page.svg"), "target": {"page": {"format": "svg"}}});
        let reply = exported(&root, document, export);
        let drawn = std::fs::read_to_string(root.join("page.svg")).unwrap_or_default();
        let _ = std::fs::remove_dir_all(&root);
        assert!(
            drawn.contains("data-item=\"classes"),
            "{name}: its legend is drawn: {reply}"
        );
        let listed = reply.pointer("/receipt/pages/0/elements");
        let elements = listed.and_then(Value::as_array).into_iter().flatten();
        let legends: Vec<&Value> = elements
            .filter(|e| e["kind"] == "legend")
            .map(|e| &e["item"])
            .collect();
        assert_eq!(
            legends,
            ["classes"],
            "{name}: its legend is listed: {reply}"
        );
    }
}
