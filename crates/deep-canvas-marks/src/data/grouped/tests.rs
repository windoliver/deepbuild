use serde_json::{json, Value};

use super::*;
use crate::scene::Marks;

fn column(values: impl Iterator<Item = f64>) -> Value {
    let bytes: Vec<u8> = values.flat_map(|v| v.to_le_bytes()).collect();
    json!({"dtype": "f64", "len": bytes.len() / 8, "data": deep_canvas::base64::encode(&bytes)})
}

fn items(rows: &[[f64; 3]], mark: &str, transform: Value) -> Map<String, Value> {
    let scale = json!({"id": "ramp", "kind": "scale@1", "params": {
        "type": "linear", "range": ["cold", "hot"]}});
    let mut encode = json!({
        "x": {"lon": "lon", "lat": "lat", "scale": "geo"},
        "y": {"lon": "lon", "lat": "lat", "scale": "geo"}});
    if transform.get("cluster").is_none() {
        let read = if transform.get("heat").is_some() {
            "density"
        } else {
            "value"
        };
        encode["role"] = json!({"column": read, "scale": "ramp"});
    }
    let set = json!({"id": "fires", "kind": "marks@1", "params": {
        "mark": mark, "n": rows.len(), "encode": encode, "transforms": [transform],
        "columns": {
            "lon": column(rows.iter().map(|r| r[0])),
            "lat": column(rows.iter().map(|r| r[1])),
            "mw": column(rows.iter().map(|r| r[2]))}}});
    let map = json!({"id": "geo", "kind": "projection@1", "params": {
        "kind": "equirectangular", "center": [0, 0], "scale": 0.05}, "at": {"pos": [1000, 500, 0]}});
    let list = json!({"fires": set, "geo": map, "ramp": scale});
    list.as_object().cloned().expect("items")
}

fn held(items: &Map<String, Value>, wrong: Option<Wrong>) -> Held {
    told(("fires", &items["fires"], items), wrong)
        .expect("the set reads")
        .expect("the set is grouped")
}

const ROWS: [[f64; 3]; 6] = [
    [179.98, 0.0, 2.0],
    [-179.98, 0.0, 6.0],
    [-179.97, 0.02, 1.0],
    [10.0, 10.0, 4.0],
    [10.01, 10.0, 8.0],
    [-60.0, -20.0, 3.0],
];

#[test]
fn clusters_reach_over_the_antimeridian_and_sum_their_weight() {
    let of = items(&ROWS, "point", json!({"cluster": {"weight": "mw"}}));
    let groups = held(&of, None).groups(3);
    let told: Vec<(u32, f64)> = groups.iter().map(|g| (g.count, g.sum)).collect();
    assert_eq!(told, [(2, 12.0), (3, 9.0), (1, 3.0)]);
    assert_eq!(held(&of, None).conserved(0), []);
}

#[test]
fn a_dropped_row_and_a_row_drawn_twice_are_named() {
    let of = items(&ROWS, "point", json!({"cluster": {"max_bucket": 4}}));
    let lost = held(&of, Some(Wrong::AntimeridianDrop)).conserved(0);
    let (first, drawn) = (&lost[0], |b: &Broken| b.actual["drawn"].as_u64());
    assert_eq!((first.code, &first.actual["bucket"]), (LOST, &json!(0)));
    assert!(
        lost.iter().all(|b| b.code == LOST && drawn(b) < Some(6)),
        "{lost:?}"
    );
    let twice = held(&of, Some(Wrong::RowDrawnTwice)).conserved(0);
    assert_eq!(twice.len(), 1, "{twice:?}");
    assert_eq!(twice[0].code, TWICE);
}

#[test]
fn a_cell_measures_its_rows_and_divides_by_its_true_area() {
    let h3 = json!({"h3": {"resolution": 2}});
    for (value, per_area) in [
        (json!("count"), false),
        (json!({"sum": "mw"}), true),
        (json!({"mean": "mw"}), false),
    ] {
        let bins = json!({"bin.hex": {"grid": h3, "value": value, "per_area": per_area}});
        let of = items(&ROWS, "area", bins);
        for g in held(&of, None).groups(0) {
            let rows = g
                .members
                .iter()
                .map(|k| ROWS[k.parse::<usize>().expect("a row")][2]);
            let (n, sum) = (g.count as f64, rows.sum::<f64>());
            let want = match (value.get("sum"), value.get("mean")) {
                (Some(_), _) => sum,
                (_, Some(_)) => sum / n,
                _ => n,
            };
            let cell = cells::named(&g.key).expect("a cell");
            let area = if per_area {
                cells::area_km2(&cells::ring(cell).expect("a ring"))
            } else {
                1.0
            };
            assert!((g.value * area / want - 1.0).abs() < 1e-9, "{g:?}");
        }
    }
}

#[test]
fn heat_keeps_its_weight_and_its_domain_is_the_same_from_every_view() {
    let of = items(
        &ROWS,
        "area",
        json!({"heat": {"sigma": {"km": 150}, "weight": "mw"}}),
    );
    let held = held(&of, None);
    assert_eq!(held.conserved(0), []);
    assert_eq!(held.unit(), "per km²");
}

#[test]
fn a_transform_it_cannot_read_is_refused_by_its_field() {
    let refused = |mark: &str, transform: Value| {
        let of = items(&ROWS, mark, transform);
        let e = told(("fires", &of["fires"], &of), None).expect_err("refused");
        (e.code, e.path.replace("items/fires/params/", ""))
    };
    let bad = |at: &str| ("bad_transform", format!("transforms/0/{at}"));
    assert_eq!(
        refused("point", json!({"cluster": {"radius": 0}})),
        bad("cluster/radius")
    );
    assert_eq!(
        refused("point", json!({"cluster": {"min_points": 1}})),
        bad("cluster/min_points")
    );
    assert_eq!(
        refused("area", json!({"bin.hex": {"grid": "h3"}})),
        bad("bin.hex/grid")
    );
    assert_eq!(
        refused("area", json!({"heat": {"sigma": {"m": 2}}})),
        bad("heat/sigma")
    );
    assert_eq!(
        refused("area", json!({"cluster": {}})),
        ("out_of_range", "mark".into())
    );
}

#[test]
fn a_count_label_says_every_row_it_counts() {
    let rows: Vec<[f64; 3]> = (0..1_049)
        .map(|_| [5.0, 5.0, 1.5])
        .chain([[90.0, 0.0, 1.0]])
        .collect();
    let of = items(&rows, "point", json!({"cluster": {"weight": "mw"}}));
    let texts = |wrong, template: &str| {
        let said = held(&of, wrong).said(template, 2, Marks::of("en"));
        said.map(|s| s.into_iter().map(|s| s.text).collect::<Vec<_>>())
    };
    assert_eq!(
        texts(None, "{count} fires, {sum} MW"),
        Some(vec!["1,049 fires, 1,573.5 MW".to_string()])
    );
    assert_eq!(
        texts(Some(Wrong::CountLabelRounds), "{count} fires"),
        Some(vec!["1k".to_string()])
    );
    assert_eq!(texts(None, "{speed} fires"), None);
    assert_eq!(texts(None, "fires"), None);
}

#[test]
fn a_gathered_set_is_priced_by_the_marks_its_first_frame_draws() {
    let crowd: Vec<[f64; 3]> = (0..20_000)
        .map(|i| {
            let turn = |step: f64| (f64::from(i) * step).fract() - 0.5;
            [
                359.0 * turn(0.754_877_666),
                179.0 * turn(0.569_840_291),
                1.0,
            ]
        })
        .collect();
    let h3 = json!({"h3": {"resolution": 1}});
    for (transform, mark, corners) in [
        (json!({"cluster": {}}), "point", 4),
        (
            json!({"bin.hex": {"size": {"px": 30}, "value": "count"}}),
            "area",
            6,
        ),
        (
            json!({"bin.hex": {"grid": h3, "value": "count"}}),
            "area",
            6,
        ),
        (json!({"heat": {"sigma": {"km": 300}}}), "area", 4),
    ] {
        let items = items(&crowd, mark, transform.clone());
        let doc = json!({"items": items});
        let priced = price::vertices(&doc, "fires", &items["fires"]);
        let palette = ["cold", "hot", "ink"].map(|role| (role.to_string(), [90; 3]));
        let set = Held {
            palette: Palette::from_iter(palette),
            ..held(&items, None)
        };
        let drawn = set.drawn(&View::from(1.0)).expect("it draws");
        let marks = drawn.marks.len();
        assert!(marks < 5_000, "{transform}: {marks}");
        assert_eq!(priced, Some((marks * corners) as f64), "{transform}");
    }
}
