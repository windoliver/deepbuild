use super::*;
use deep_canvas_marks::scene::Palette;
use serde_json::json;

fn drawn(doc: &Value, failed: &str) -> (Renderer, Drawn) {
    let palette: Palette = [
        ("ground".to_string(), [255, 255, 255]),
        ("ink".to_string(), [0, 0, 0]),
    ]
    .into();
    let mut r = Renderer::new();
    let drawn = r
        .prepare(
            doc.as_object().unwrap(),
            0,
            &Look {
                light: palette,
                ..Look::default()
            },
            &Record::default(),
            Path::new("."),
        )
        .expect(failed);
    (r, drawn)
}

#[test]
fn render_back_draws_stars_and_group_opacity() {
    let doc = json!({"format": 1, "id": "r2", "size": [200, 100],
        "layers": {"main": {"writer": "agent-a", "order": "a0"}},
        "items": {
            "star": {"id": "star", "kind": "star@1", "layer": "main", "name": "Star", "order": "a0",
                "params": {"center": [50, 50], "points": 5, "outer_r": 40, "inner_r": 20,
                    "paint": {"fill": {"role": "ink"}}}},
            "veil": {"id": "veil", "kind": "group@1", "layer": "main", "name": "Veil", "order": "a1",
                "params": {"opacity": 0.5}},
            "a": {"id": "a", "kind": "rect@1", "layer": "main", "name": "A", "order": "a2", "parent": "veil",
                "params": {"box": [110, 20, 50, 40], "paint": {"fill": {"role": "ink"}}}},
            "b": {"id": "b", "kind": "rect@1", "layer": "main", "name": "B", "order": "a3", "parent": "veil",
                "params": {"box": [130, 40, 50, 40], "paint": {"fill": {"role": "ink"}}}}}});
    let (mut r, drawn) = drawn(&doc, "render-back draws R2's marks");
    let rgba = r.raster(&drawn, [200, 100], Some([255, 255, 255]));
    let at = |x: usize, y: usize| rgba[(y * 200 + x) * 4];
    assert_eq!(at(50, 50), 0, "the star's center is ink");
    assert_eq!(at(50, 5), 255, "above its top spike is ground");
    let (alone, overlap) = (at(115, 25), at(145, 50));
    assert!(
        (126..=129).contains(&alone),
        "half ink over white, got {alone}"
    );
    assert_eq!(overlap, alone, "the overlap draws as either rect alone");
}

#[test]
fn equal_expansions_draw_in_one_batch() {
    let mut items = serde_json::Map::new();
    let mut instanced = BTreeMap::new();
    let ink = json!({"role": "ink"});
    let ramp = json!({"gradient": {"span": "panel",
        "stops": [{"at": 0, "role": "ink"}, {"at": 1, "role": "ground"}]}});
    let mut bars = |instance: &str,
                    key: &str,
                    order: &str,
                    at: [f64; 2],
                    rise: f64,
                    fill: &Value| {
        for i in 0..3 {
            let id = format!("{instance}.bars.{i}");
            let h = 40.0 + rise * f64::from(i);
            items.insert(id.clone(), json!({"id": id, "kind": "rect@1", "layer": "main",
                "name": id, "order": order,
                "params": {"box": [at[0] + 24.0 * f64::from(i), at[1], 16, h], "paint": {"fill": fill}}}));
            instanced.insert(id, (key.to_string(), instance.to_string()));
        }
    };
    bars("c1", "k", "a0", [10.0, 10.0], 8.0, &ink);
    bars("c2", "k", "a1", [10.0, 80.0], 8.0, &ink);
    bars("c3", "k", "a2", [110.0, 10.0], 12.0, &ink);
    bars("c4", "k", "a4", [110.0, 80.0], 8.0, &ink);
    bars("c5", "g", "a5", [210.0, 10.0], 8.0, &ramp);
    bars("c6", "g", "a6", [300.0, 10.0], 8.0, &ramp);
    items.insert("gap".into(), json!({"id": "gap", "kind": "rect@1", "layer": "main",
        "name": "Gap", "order": "a3", "params": {"box": [190, 0, 10, 10], "paint": {"fill": {"role": "ink"}}}}));
    items.insert("panel".into(), json!({"id": "panel", "kind": "rect@1", "layer": "main",
        "name": "Panel", "order": "a", "params": {"box": [200, 0, 200, 150], "paint": {"fill": {"role": "ground"}}}}));
    let doc = json!({"format": 1, "id": "bars", "size": [400, 150],
        "layers": {"main": {"writer": "agent-a", "order": "a0"}}, "items": items});
    let (mut r, drawn) = drawn(&doc, "the bars draw");
    let white = Some([255, 255, 255]);
    let (batched, drew) = r.raster_batched(&drawn, [400, 150], white, &instanced);
    assert!(
        batched == r.raster(&drawn, [400, 150], white),
        "the batched draw's pixels are the mark-by-mark draw's"
    );
    let ids = |list: &[&str]| -> Vec<String> {
        let mut out: Vec<String> = list
            .iter()
            .flat_map(|c| (0..3).map(move |i| format!("{c}.bars.{i}")))
            .collect();
        out.sort();
        out
    };
    assert_eq!(
        drew,
        vec![
            Batch {
                key: "k".into(),
                items: ids(&["c1", "c2"]),
                instances: None,
            },
            Batch {
                key: "k".into(),
                items: ids(&["c4"]),
                instances: None,
            },
        ],
        "c1 and c2 draw as one batch; c3's taller bars draw alone; c4, past `gap`, starts another; c5 and c6's ramps keep them out"
    );
}

#[test]
fn a_group_faded_out_draws_no_batch_and_leaves_the_pixels_as_without_it() {
    let faded = |opacity: f64| {
        let mut items = serde_json::Map::new();
        let mut instanced = BTreeMap::new();
        items.insert(
            "veil".into(),
            json!({"id": "veil", "kind": "group@1", "layer": "main",
            "name": "Veil", "order": "a0", "params": {"opacity": opacity}}),
        );
        for (instance, parent, x) in [("shown", None, 10.0), ("gone", Some("veil"), 60.0)] {
            let id = format!("{instance}.bar");
            let mut item = json!({"id": id, "kind": "rect@1", "layer": "main", "name": id,
                "order": "a1", "params": {"box": [x, 10, 30, 30], "paint": {"fill": {"role": "ink"}}}});
            if let Some(p) = parent {
                item["parent"] = json!(p);
            }
            items.insert(id.clone(), item);
            instanced.insert(id, (instance.to_string(), instance.to_string()));
        }
        let doc = json!({"format": 1, "id": "veil", "size": [100, 50],
            "layers": {"main": {"writer": "agent-a", "order": "a0"}}, "items": items});
        let (mut r, drawn) = drawn(&doc, "the veil draws");
        let (rgba, drew) = r.raster_batched(&drawn, [100, 50], None, &instanced);
        let alpha = |x: usize| rgba[(20 * 100 + x) * 4 + 3];
        let keys: Vec<String> = drew.into_iter().map(|b| b.key).collect();
        (alpha(20), alpha(70), keys)
    };
    let keys = |names: &[&str]| names.iter().map(|n| n.to_string()).collect::<Vec<_>>();
    let (shown, gone, drew) = faded(0.5);
    assert_eq!((shown, (127..=128).contains(&gone)), (255, true));
    assert_eq!(drew, keys(&["gone", "shown"]));
    assert_eq!(faded(0.0), (255, 0, keys(&["shown"])));
}

#[test]
fn an_animated_atlas_row_shows_the_frame_of_the_time_drawn() {
    let mut png = Vec::new();
    ::image::RgbaImage::from_fn(8, 4, |x, _| {
        if x < 4 {
            ::image::Rgba([255, 0, 0, 255])
        } else {
            ::image::Rgba([0, 0, 255, 255])
        }
    })
    .write_to(
        &mut std::io::Cursor::new(&mut png),
        ::image::ImageFormat::Png,
    )
    .unwrap();
    let store = Arc::new(deep_images::Store::memory());
    let sha: String = store.hold(png).iter().map(|b| format!("{b:02x}")).collect();
    let doc = json!({"format": 1, "id": "flame", "size": [8, 8],
        "layers": {"main": {"writer": "agent-a", "order": "a0"}},
        "assets": {&sha: {"sha256": &sha, "license": "NOASSERTION"}},
        "items": {"hearth": {"id": "hearth", "kind": "marks@1", "layer": "main", "name": "Hearth", "order": "a0",
            "at": {"pos": [2, 2, 0]},
            "params": {"mark": "image", "n": 1,
                "atlas": {"asset": &sha, "cell": [4, 4], "margin": [0, 0], "separation": [0, 0]},
                "grid": {"shape": "square", "cell": [4, 4]},
                "columns": {
                    "cx": {"dtype": "i32", "len": 1, "data": "AAAAAA=="},
                    "cy": {"dtype": "i32", "len": 1, "data": "AAAAAA=="},
                    "tile": {"dtype": "u16", "len": 1, "data": "AAA="},
                    "flip": {"dtype": "u8", "len": 1, "data": "AA=="},
                    "frames": {"dtype": "u8", "len": 1, "data": "Ag=="},
                    "frame_rate": {"dtype": "str", "len": 1, "data": ["2"]}}}}}});
    let palette: Palette = [("ground".to_string(), [255, 255, 255])].into();
    let shown = |t: i64| {
        let mut r = Renderer::new();
        let drawn = r
            .prepare(
                doc.as_object().unwrap(),
                t,
                &Look {
                    light: palette.clone(),
                    ..Look::default()
                },
                &Record::default(),
                &store,
            )
            .expect("the flame row draws");
        let rgba = r.raster(&drawn, [8, 8], Some([255, 255, 255]));
        rgba[(2 * 8 + 2) * 4..(2 * 8 + 2) * 4 + 3].to_vec()
    };
    assert_eq!(
        shown(0),
        [255, 0, 0],
        "at 0 s the row shows its first frame"
    );
    assert_eq!(
        shown(705_600_000 * 3 / 5),
        [0, 0, 255],
        "at 0.6 s, 2 frames a second, it shows its second frame"
    );
}

#[test]
fn a_note_in_the_clean_look_draws_its_arabic_run_from_the_fallback_face() {
    let def = deep_canvas_marks::look::shipped("clean").expect("the clean look ships");
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let look = deep_canvas_marks::look::resolve(&def, &bundled).expect("the clean look resolves");
    let doc = json!({"format": 1, "size": [800, 450],
        "layers": {"main": {"writer": "agent-a", "order": "a0"}},
        "items": {
        "note": {"id": "note", "kind": "text@1", "layer": "main", "name": "Note", "order": "a1",
            "params": {"text": "Paid in ريال سعودي and USD by March", "font": "body", "size": 20,
                "box": {"w": 640, "h": 100}},
            "at": {"pos": [40, 40, 0]}}}});
    let mut r = Renderer::new();
    let drawn = r
        .prepare(
            doc.as_object().unwrap(),
            0,
            &look,
            &Record::default(),
            Path::new("."),
        )
        .expect("the note draws");
    let mut shaper = Shaper::new();
    let missing: Vec<String> = drawn
        .frame
        .layers
        .iter()
        .flat_map(|l| &l.marks)
        .filter_map(|m| match &m.mark {
            Mark::Text { spec, .. } => Some(spec),
            _ => None,
        })
        .flat_map(|spec| {
            let s = spec.shaper_spec().expect("a bundled role");
            shaper.missing(&s, &spec.text)
        })
        .collect();
    assert_eq!(
        missing,
        Vec::<String>::new(),
        "no grapheme draws as a missing-glyph box"
    );
}

#[test]
fn the_arabic_run_draws_differently_once_the_look_leaves_out_its_arabic_face() {
    let def = deep_canvas_marks::look::shipped("clean").expect("the clean look ships");
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let look = deep_canvas_marks::look::resolve(&def, &bundled).expect("the clean look resolves");
    let mut no_arabic = look.clone();
    no_arabic
        .light_type
        .fallback
        .retain(|f| *f != "Noto Sans Arabic");
    let doc = json!({"format": 1, "size": [200, 40],
        "layers": {"main": {"writer": "agent-a", "order": "a0"}},
        "items": {
        "run": {"id": "run", "kind": "text@1", "layer": "main", "name": "Run", "order": "a1",
            "params": {"text": "ريال سعودي", "font": "body", "size": 20}, "at": {"pos": [10, 10, 0]}}}});
    let raster = |look: &Look| {
        let mut r = Renderer::new();
        let drawn = r
            .prepare(
                doc.as_object().unwrap(),
                0,
                look,
                &Record::default(),
                Path::new("."),
            )
            .expect("the run draws");
        r.raster(&drawn, [200, 40], Some([255, 255, 255]))
    };
    assert_ne!(
        raster(&look),
        raster(&no_arabic),
        "the run draws from the Arabic fallback face, not the body face's missing glyphs"
    );
}

#[test]
fn copy_a_logic_array_picks_shows_its_words_at_the_time_it_is_drawn() {
    let tenth = 705_600_000 / 10;
    let look = Look {
        light: [
            ("ground".to_string(), [255, 255, 255]),
            ("ink".to_string(), [0, 0, 0]),
        ]
        .into(),
        ..Look::default()
    };
    let doc = json!({"format": 1, "size": [200, 40],
        "layers": {"main": {"writer": "agent-a", "order": "a0"}},
        "data": {"copy": {"en": {"calls": {"0": "In play", "1": "Goal!"}}}},
        "arrays": {"match.shown": {"type": "i32", "count": 1, "every": tenth, "linear": false, "steps": [
            {"step": 0, "changed": [[0, 1]], "values": [[0, [0]]]},
            {"step": 3, "changed": [[0, 1]], "values": [[0, [1]]]}]}},
        "items": {
        "call": {"id": "call", "kind": "text@1", "layer": "main", "name": "Call", "order": "a1",
            "params": {"text": {"copy": "calls[match.shown]"}, "font": "body", "size": 20},
            "at": {"pos": [10, 10, 0]}}}});
    let words = |t: i64| {
        let drawn = Renderer::new()
            .prepare(
                doc.as_object().unwrap(),
                t,
                &look,
                &Record::default(),
                Path::new("."),
            )
            .expect("the call draws");
        let marks = drawn.frame.layers.iter().flat_map(|l| &l.marks);
        marks
            .filter_map(|m| match &m.mark {
                Mark::Text { spec, .. } => Some(spec.text.clone()),
                _ => None,
            })
            .collect::<Vec<_>>()
    };
    assert_eq!(words(0), ["In play"]);
    assert_eq!(words(3 * tenth), ["Goal!"]);
}

#[test]
fn a_notebook_page_is_ruled_under_an_opaque_picture_and_its_strokes_are_a_hands() {
    let def = deep_canvas_marks::look::shipped("notebook_pencil").expect("the look ships");
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    let look = deep_canvas_marks::look::resolve(&def, &bundled).expect("the look resolves");
    let doc = |named: Value| {
        json!({"format": 1, "size": [320, 180], "look": named,
        "layers": {"main": {"writer": "agent-a", "order": "a0"}},
        "items": {"line": {"id": "line", "kind": "path@1", "layer": "main", "name": "Line", "order": "a1",
            "params": {"d": "M 80 90 L 300 110", "paint": {"stroke": {"role": "ink", "width": 6}}}}}})
    };
    let mut r = Renderer::new();
    let mut prepared = |named: Value| {
        let doc = doc(named);
        let doc = doc.as_object().expect("an object");
        let drawn = r.prepare(doc, 0, &look, &Record::default(), Path::new("."));
        drawn.expect("the page draws")
    };
    let mut page = prepared(json!({"asset": "notebook_pencil@1"}));
    let plain = prepared(Value::Null);
    let ground = Some(look.light["ground"]);
    let pixel = |rgba: &[u8], x: usize, y: usize| rgba[(y * 320 + x) * 4..][..4].to_vec();
    let over = r.raster(&page, [320, 180], ground);
    let clear = r.raster(&page, [320, 180], None);
    let exact = r.raster(&plain, [320, 180], None);
    assert_ne!(pixel(&over, 200, 48), pixel(&over, 200, 47), "a rule");
    assert_eq!(pixel(&clear, 200, 48)[3], 0, "no rule with no ground");
    assert_ne!(clear, exact, "the stroke is a hand's");
    page.lay_on_page();
    assert!(
        over == r.raster(&page, [320, 180], None),
        "laid on its page"
    );
}
