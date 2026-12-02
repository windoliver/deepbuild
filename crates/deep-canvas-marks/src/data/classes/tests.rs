use super::*;

fn read(params: Value, items: &Map<String, Value>) -> Result<Scale, Refused> {
    Scale::read("s", &json!({"kind": "scale@1", "params": params}), items)
}

fn missing() -> Value {
    json!({"role": "nodata", "label": "No data"})
}

fn grid(n: usize) -> Value {
    json!(vec![vec!["r"; n]; n])
}

fn breaks(n: usize) -> Value {
    json!((1..n).collect::<Vec<_>>())
}

#[test]
fn a_matrix_up_to_five_by_five_reads_and_one_past_it_is_refused() {
    for n in 2..=5 {
        let p = json!({"type": "matrix", "x": {"breaks": breaks(n)}, "y": {"breaks": breaks(n)},
            "roles": grid(n), "missing": missing()});
        assert!(read(p, &Map::new()).is_ok(), "{n}×{n}");
    }
    let p = json!({"type": "matrix", "x": {"breaks": breaks(6)}, "y": {"breaks": breaks(6)},
        "roles": grid(6), "missing": missing()});
    assert_eq!(read(p, &Map::new()).unwrap_err().code, "out_of_range");
}

#[test]
fn a_matrix_is_indexed_by_y_then_x() {
    let p = json!({"type": "matrix", "x": {"breaks": [10]}, "y": {"breaks": [1, 2]},
        "roles": [["y0x0", "y0x1"], ["y1x0", "y1x1"], ["y2x0", "y2x1"]], "missing": missing()});
    let c = read(p, &Map::new()).unwrap().classing.unwrap();
    assert_eq!(c.assign(15.0, 0.5), (json!([0, 1]), "y0x1".to_string()));
    assert_eq!(c.assign(5.0, 2.5), (json!([2, 0]), "y2x0".to_string()));
}

#[test]
fn n_breaks_take_exactly_n_plus_one_roles() {
    let roles = |n: usize| json!(vec!["r"; n]);
    for (n, ok) in [(3, false), (4, true), (5, false)] {
        let p = json!({"type": "classes", "breaks": [1, 2, 3], "roles": roles(n), "missing": missing()});
        match read(p, &Map::new()) {
            Ok(_) => assert!(ok, "{n} roles"),
            Err(r) => assert!(
                !ok && r.code == "bad_scale" && r.path.ends_with("/roles"),
                "{n} roles"
            ),
        }
    }
    let p = json!({"type": "matrix", "x": {"breaks": [1]}, "y": {"breaks": [1]},
        "roles": [["a", "b"], ["c"]], "missing": missing()});
    assert_eq!(read(p, &Map::new()).unwrap_err().code, "bad_scale");
}

#[test]
fn k_above_the_distinct_values_is_refused() {
    let items = |values: &[f64]| {
        let mut m = Map::new();
        m.insert("s".into(), json!({"kind": "scale@1"}));
        let n = values.len();
        let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
        let values = deep_canvas::base64::encode(&bytes);
        m.insert(
            "map".into(),
            json!({"kind": "marks@1", "params": {
            "n": n,
            "columns": {"v": {"dtype": "f64", "len": n, "data": values}},
            "encode": {"role": {"column": "v", "scale": "s"}}}}),
        );
        m
    };
    let p = |kind: &str, k: usize| json!({"type": kind, "k": k, "roles": vec!["r"; k], "missing": missing()});
    let repeated = items(&[1.0, 1.0, 2.0, 2.0, 3.0, 3.0]);
    for kind in ["quantile", "natural"] {
        assert!(read(p(kind, 3), &repeated).is_ok(), "{kind} k=3");
        let r = read(p(kind, 4), &repeated).unwrap_err();
        assert_eq!(
            (r.code, r.path.ends_with("/k")),
            ("out_of_range", true),
            "{kind} k=4"
        );
    }
}

#[test]
fn every_class_reads_its_interval_and_the_unit() {
    let b = [50.0, 150.0, 300.0, 600.0];
    let left: Vec<String> = (0..5)
        .map(|k| interval(&b, false, k, Some("people")))
        .collect();
    assert_eq!(
        left,
        [
            "< 50 people",
            "50 ≤ x < 150 people",
            "150 ≤ x < 300 people",
            "300 ≤ x < 600 people",
            "≥ 600 people"
        ]
    );
    let right: Vec<String> = (0..5).map(|k| interval(&b, true, k, None)).collect();
    assert_eq!(
        right,
        [
            "≤ 50",
            "50 < x ≤ 150",
            "150 < x ≤ 300",
            "300 < x ≤ 600",
            "> 600"
        ]
    );
    assert_eq!(interval(&[0.25], false, 1, None), "≥ 0.25");
}
