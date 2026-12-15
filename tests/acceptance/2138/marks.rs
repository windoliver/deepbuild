use deep_canvas::registry::{BuildSet, Registrar, Registry};
use deep_canvas::schedule::{default_view, Options, Scheduler, Session, LOCALE};
use deep_canvas_marks::modules::{data, look, marks2d, text, tokens, Drawing};
use deep_canvas_marks::scene::{self, Mark, Palette, Record};
use deep_fonts as _;
use serde_json::{json, Value};

fn f64_column(values: &[f64]) -> Value {
    let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
    json!({"dtype": "f64", "len": values.len(), "data": deep_canvas::base64::encode(&bytes)})
}

fn board(items: Value) -> Value {
    json!({"format": 1, "profile": "board", "title": "Marks", "description": "d", "size": [640, 320],
           "layers": {"main": {"writer": "agent:t", "title": "Main", "order": "a0"}},
           "items": items})
}

fn palette_of(roles: &[(&str, [u8; 3])]) -> Palette {
    let mut p: Palette = [
        ("ground".to_string(), [255, 255, 255]),
        ("ink".to_string(), [0, 0, 0]),
    ]
    .into();
    for (role, rgb) in roles {
        p.insert(role.to_string(), *rgb);
    }
    p
}

fn frame_marks(doc: &Value, palette: &Palette) -> Vec<Mark> {
    let doc = doc.as_object().unwrap();
    let frame = scene::frame(doc, scene::object_or_empty(doc.get("items")), palette, &Record::default(), 1.0)
        .unwrap_or_else(|r| panic!("the frame builds; refused {} at {}", r.code, r.path));
    frame
        .layers
        .iter()
        .flat_map(|l| l.marks.iter().map(|d| d.mark.clone()))
        .collect()
}

fn width_anchor_lengths(d: &str, widths: &[f64]) -> Vec<f64> {
    let doc = board(json!({"p": {"id": "p", "kind": "path@1", "layer": "main", "name": "P", "order": "a0",
        "params": {"d": d, "width": widths, "paint": {"stroke": {"role": "ink", "width": 2}}}}}));
    let marks = frame_marks(&doc, &palette_of(&[]));
    marks
        .iter()
        .find_map(|m| match m {
            Mark::Shape { item, stroke: Some(line), .. } if item == "p" => {
                line.profile.as_ref().map(|p| p.points.iter().map(|(at, _)| *at).collect())
            }
            _ => None,
        })
        .unwrap_or_else(|| panic!("the path draws a stroke with its width column: {marks:?}"))
}

#[test]
fn ac4_a_width_column_on_two_sub_paths_lands_at_lengths_0_10_10_20_and_one_sub_path_keeps_its_lengths() {
    assert_eq!(width_anchor_lengths("M 0 0 L 10 0 L 10 10", &[1.0, 2.0, 3.0]), [0.0, 10.0, 20.0], "an open sub-path");
    assert_eq!(width_anchor_lengths("M 0 0 L 10 0 L 10 10 Z", &[1.0, 2.0, 3.0]), [0.0, 10.0, 20.0], "a closed sub-path");
    assert_eq!(width_anchor_lengths("M 0 0 L 10 0 M 0 5 L 10 5", &[1.0, 1.0, 8.0, 8.0]), [0.0, 10.0, 10.0, 20.0]);
}

const RANK_ROLES: [(&str, [u8; 3]); 8] = [
    ("r0", [255, 0, 0]),
    ("r1", [0, 160, 0]),
    ("r2", [0, 0, 255]),
    ("r3", [200, 200, 0]),
    ("r4", [0, 200, 200]),
    ("r5", [200, 0, 200]),
    ("r6", [120, 60, 0]),
    ("r7", [90, 90, 90]),
];

fn keys_by_stepped_rank(keys: &[&str]) -> Vec<String> {
    let n = keys.len();
    let stops: Vec<Value> = (0..n)
        .map(|r| json!({"at": r as f64 / (n - 1) as f64, "role": RANK_ROLES[r].0}))
        .collect();
    let doc = board(json!({"set": {"id": "set", "kind": "marks@1", "layer": "main", "name": "Set", "order": "a0",
        "params": {"mark": "point", "n": n, "key": "k",
            "columns": {"k": {"dtype": "str", "len": n, "data": keys},
                        "x": f64_column(&vec![10.0; n]), "y": f64_column(&vec![10.0; n])},
            "encode": {"x": {"column": "x"}, "y": {"column": "y"}},
            "paint": {"fill": {"steps": {"over": "rows", "by": "key", "stops": stops}}}}}}));
    let palette = palette_of(&RANK_ROLES[..n]);
    let marks = frame_marks(&doc, &palette);
    let nearest_rank = |c: [u8; 3]| {
        (0..n)
            .min_by_key(|r| {
                let p = RANK_ROLES[*r].1;
                (0..3).map(|k| (i32::from(p[k]) - i32::from(c[k])).pow(2)).sum::<i32>()
            })
            .unwrap()
    };
    let mut ranked: Vec<(usize, String)> = marks
        .iter()
        .filter_map(|m| match m {
            Mark::Circle { item, color, .. } => {
                Some((nearest_rank(*color), item.strip_prefix("set#")?.to_string()))
            }
            _ => None,
        })
        .collect();
    assert_eq!(ranked.len(), n, "every row draws a point: {marks:?}");
    ranked.sort();
    ranked.into_iter().map(|(_, k)| k).collect()
}

#[test]
fn ac5_a_stepped_fill_by_key_ranks_9_10_5a_and_numbers_before_texts_over_a_mixed_list() {
    assert_eq!(keys_by_stepped_rank(&["5a", "10", "9"]), ["9", "10", "5a"]);
    assert_eq!(
        keys_by_stepped_rank(&["b", "10", "x2", "9", "5a", "-3", "a", "1.5"]),
        ["-3", "1.5", "9", "10", "5a", "a", "b", "x2"]
    );
}

fn counter_text_in_locale(locale: &str) -> String {
    let mut registry = Registry::new(BuildSet::R1);
    for m in [text(), look(), data(), marks2d()] {
        registry = registry.with(m);
    }
    let sealed = registry.seal().expect("seals");
    let doc = board(json!({
        "set": {"id": "set", "kind": "marks@1", "layer": "main", "name": "Set", "order": "a0",
            "params": {
                "mark": "point",
                "n": 2,
                "columns": {
                    "year": f64_column(&[1.0, 2.0]),
                    "v": f64_column(&[1000.0, 1234.5]),
                    "x": f64_column(&[10.0, 20.0]),
                    "y": f64_column(&[10.0, 10.0])
                },
                "encode": {"x": {"column": "x"}, "y": {"column": "y"}},
                "transforms": [{"reveal": {"by": "year", "to": 2}}]
            }
        },
        "head": {"id": "head", "kind": "text@1", "layer": "main", "name": "Head", "order": "a1",
            "at": {"pos": [20, 40, 0]},
            "params": {"text": {"counter": {"source": "items/set#head/v"}}, "font": "body", "size": 12,
                       "box": {"w": 160, "h": 16}}}}));
    let palette = palette_of(&[]);
    let mut s = Scheduler::new(&sealed, Options::default());
    let mut session = Session::new(0, tokens(&palette));
    session.load(&mut s, &doc);
    let mut view = default_view(&doc);
    view[LOCALE] = json!(locale);
    session.frame(&mut s, 0, &view);
    let drawing = session
        .value(&s, "marks2d.frame", None)
        .and_then(|v| v.as_typed::<Drawing>())
        .expect("a drawing");
    drawing
        .frame
        .layers
        .iter()
        .flat_map(|l| l.marks.iter())
        .find_map(|d| match &d.mark {
            Mark::Text { item, spec, .. } if item == "head" => Some(spec.text.clone()),
            _ => None,
        })
        .expect("the counter on the set's head draws a text")
}

#[test]
fn ac6_a_counter_on_a_mark_sets_head_shows_1_234_5_in_a_de_view_of_a_document_with_no_locale() {
    assert_eq!(counter_text_in_locale("en"), "1,234.5", "in an en view");
    assert_eq!(counter_text_in_locale("de"), "1.234,5", "in a de view");
}

fn help_for(code: &str) -> String {
    let mut found = Vec::new();
    for m in [text(), look(), data(), marks2d()] {
        let mut r = Registrar::default();
        (m.register)(&mut r);
        found.extend(r.catalog.into_iter().filter(|e| e.code == code).map(|e| e.fix));
    }
    assert!(!found.is_empty(), "the marks module registers {code}");
    found.join(" ")
}

#[test]
fn ac8_the_help_for_format_notation_names_clock_and_for_bad_axis_names_zero() {
    let notation = help_for("format_notation");
    assert!(notation.contains("clock"), "format_notation's help: {notation}");
    let axis = help_for("bad_axis");
    assert!(axis.contains("zero"), "bad_axis's help: {axis}");
}
