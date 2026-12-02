use super::*;

fn items(grid: Value) -> Map<String, Value> {
    let mut m = Map::new();
    m.insert(
        "bi".into(),
        json!({"kind": "scale@1", "params": {"type": "matrix",
        "x": {"breaks": [10]}, "y": {"breaks": [1]}, "roles": grid,
        "missing": {"role": "nodata", "label": "No data"}}}),
    );
    m
}

fn look() -> Look {
    let mut look = Look::default();
    for (name, rgb) in [
        ("plain", [235, 235, 235]),
        ("blue", [0, 115, 193]),
        ("orange", [200, 100, 40]),
        ("green", [0, 160, 0]),
        ("dark", [80, 34, 85]),
    ] {
        look.light.insert(name.into(), rgb);
    }
    look
}

fn close(grid: Value) -> Vec<Value> {
    matrices(&items(grid), &look())
        .into_iter()
        .filter(|i| i.code == "roles_too_close")
        .map(|i| i.actual["roles"].clone())
        .collect()
}

#[test]
fn neighbouring_matrix_cells_apart_to_the_eye_but_close_under_deuteranopia_are_refused() {
    assert!(look::distance([200, 100, 40], [0, 160, 0]) > 0.2);
    assert_eq!(
        close(json!([["orange", "green"], ["blue", "dark"]])),
        [json!(["orange", "green"])]
    );
    assert_eq!(
        close(json!([["orange", "blue"], ["green", "dark"]])),
        [json!(["orange", "green"])]
    );
    assert!(close(json!([["plain", "blue"], ["orange", "dark"]])).is_empty());
}

#[test]
fn diagonal_matrix_cells_are_not_neighbours() {
    assert!(close(json!([["orange", "blue"], ["plain", "green"]])).is_empty());
}
