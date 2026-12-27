use serde_json::{json, Value};

use super::*;

fn array(ty: &str, values: Value) -> Value {
    let count = values.as_array().map_or(0, Vec::len);
    json!({"type": ty, "count": count, "every": 100, "linear": false,
        "steps": [{"step": 0, "changed": [[0, count]], "values": [[0, values]]}]})
}

fn triangles(chunks: usize) -> (Value, Value) {
    let corner =
        |c: usize, v: usize| json!([c as f64 * 2.0 + (v == 1) as u8 as f64, 0, (v == 2) as u8]);
    let positions: Vec<Value> = (0..chunks)
        .flat_map(|c| (0..4).map(move |v| corner(c, v)))
        .collect();
    let indices: Vec<Value> = (0..chunks)
        .flat_map(|_| [0, 1, 2, 0, 0, 0])
        .map(Value::from)
        .collect();
    (
        array("vec3", json!(positions)),
        array("i32", json!(indices)),
    )
}

fn mesh(
    chunks: usize,
    counts: Value,
    more: Value,
    material: Value,
) -> (Value, Vec<Piece>, Vec<Excursion>) {
    let (positions, indices) = triangles(chunks);
    let mut arrays = json!({"l.p": positions, "l.i": indices, "l.c": array("i32", counts)});
    let mut params = json!({"logic": "l", "chunks": chunks, "max_vertices": 4, "max_indices": 6,
        "positions": "p", "indices": "i", "counts": "c"});
    for (name, held) in more.as_object().into_iter().flatten() {
        arrays[format!("l.{name}")] = held.clone();
        if name != "m" {
            params[name] = json!(name);
        }
    }
    let item = json!({"kind": KIND, "params": params, "material": material});
    let spec = Spec::read(&item).expect("a mesh from logic");
    let bakes = read_bakes(Some(&arrays), &spec).expect("its arrays fit its caps");
    let mut held = Held::default();
    let pieces = held.frame("m", &spec, &bakes, 0, (None, None));
    (item, pieces, held.hidden().copied().collect())
}

#[test]
fn a_count_past_its_cap_hides_its_chunk_and_names_the_count() {
    let (_, pieces, hidden) = mesh(2, json!([3, 3, 5, 3]), json!({}), json!("a"));
    assert_eq!(pieces.iter().map(|p| p.chunk).collect::<Vec<_>>(), [0]);
    let named = Excursion {
        chunk: 1,
        array: COUNTS,
        index: 2,
        value: 5.0,
    };
    assert_eq!(hidden, [named]);
}

#[test]
fn by_chunk_gives_each_chunk_its_material_and_one_past_the_list_hides_its_chunk() {
    let by = json!({"by_chunk": "m", "of": ["a", "b"]});
    let listed = json!({"m": array("i32", json!([1, 0, 7]))});
    let (_, pieces, hidden) = mesh(3, json!([3, 3, 3, 3, 3, 3]), listed, by);
    let drawn: Vec<_> = pieces
        .iter()
        .map(|p| (p.chunk, p.material.as_deref()))
        .collect();
    assert_eq!(drawn, [(0, Some("b")), (1, Some("a"))]);
    assert_eq!(
        (hidden[0].chunk, hidden[0].array, hidden[0].value),
        (2, BY_CHUNK, 7.0)
    );
}

#[test]
fn given_normals_and_uv0_draw_as_written_and_without_them_normals_are_the_faces() {
    let per_vertex = |v: Value| Value::Array(vec![v; 4]);
    let given = json!({"normals": array("vec3", per_vertex(json!([0, 0, 2]))),
        "uv0": array("vec2", per_vertex(json!([0.25, 0.75])))});
    let (_, written, _) = mesh(1, json!([3, 3]), given, json!("a"));
    assert_eq!(written[0].mesh.normals, vec![[0.0, 0.0, 1.0]; 3]);
    assert_eq!(written[0].mesh.uv0, vec![[0.25, 0.75]; 3]);
    let (_, smooth, _) = mesh(1, json!([3, 3]), json!({}), json!("a"));
    assert_eq!(smooth[0].mesh.normals, vec![[0.0, -1.0, 0.0]; 3]);
    assert!(smooth[0].mesh.uv0.is_empty());
}

fn skinned(skin: Value, positions: Value, more: Value) -> (Value, Skin) {
    let mut items = json!({"flag": {"kind": KIND, "layer": "main", "params": {"skin": skin}}});
    for (id, item) in more.as_object().into_iter().flatten() {
        items[id] = item.clone();
    }
    let doc = json!({"items": items, "arrays": {"l.p": array("vec3", positions)}});
    let skin = Skin::read("flag", &doc["items"]["flag"]).expect("a skin");
    (doc, skin)
}

fn grid(nu: usize, nv: usize) -> Value {
    let at = |k: usize| json!([(k % nu) as f64 * 0.5, 3.0 - (k / nu) as f64 * 0.25, 0.0]);
    Value::Array((0..nu * nv).map(at).collect())
}

#[test]
fn an_auto_skin_builds_the_plate_its_lattice_says_in_its_material() {
    let skin =
        json!({"logic": "l", "positions": "p", "material": "cloth", "lattice": {"plate": [3, 2]}});
    let (mut doc, read) = skinned(skin, grid(3, 2), json!({}));
    assert!(read
        .refusals(&doc, "flag", "at", &doc["arrays"]["l.p"])
        .is_empty());
    write_skins(&mut doc, None, 0);
    let built = &doc["items"]["flag.auto"];
    assert_eq!(built["kind"], "plate@1");
    assert_eq!(built["params"]["grid"], json!([2, 1]));
    assert_eq!(built["params"]["size"], json!([1.0, 0.25]));
    assert_eq!(
        (&built["material"], &built["layer"]),
        (&json!("cloth"), &json!("main"))
    );
    assert_eq!(built["skin"]["positions"], grid(3, 2));
}

#[test]
fn an_auto_skin_is_refused_without_a_lattice_and_with_one_of_another_count() {
    let bare = json!({"logic": "l", "positions": "p"});
    let (doc, read) = skinned(bare, grid(3, 2), json!({}));
    let refused = read.refusals(&doc, "flag", "at", &doc["arrays"]["l.p"]);
    assert_eq!(refused[0].path, "items/flag/params/skin/lattice");
    let short = json!({"logic": "l", "positions": "p", "lattice": {"plate": [3, 2]}});
    let (doc, read) = skinned(short, grid(5, 1), json!({}));
    let refused = read.refusals(&doc, "flag", "at", &doc["arrays"]["l.p"]);
    assert_eq!(
        (&refused[0].actual["count"], &refused[0].actual["lattice"]),
        (&json!(5), &json!(6))
    );
}

#[test]
fn a_tube_takes_the_arrays_points_as_its_path_and_a_ball_its_lattices_count() {
    let rope = json!({"rope": {"kind": "tube@1", "params": {"path": [[0, 0, 0], [0, 1, 0], [0, 2, 0]], "radius": 0.05}}});
    let named = json!({"logic": "l", "positions": "p", "item": "rope"});
    let moved = json!([[1, 0, 0], [1, 1, 0], [1, 2, 0]]);
    let (mut doc, read) = skinned(named.clone(), moved.clone(), rope.clone());
    assert!(read
        .refusals(&doc, "flag", "at", &doc["arrays"]["l.p"])
        .is_empty());
    write_skins(&mut doc, None, 0);
    assert_eq!(
        doc["items"]["rope"]["params"]["path"],
        json!([[1.0, 0.0, 0.0], [1.0, 1.0, 0.0], [1.0, 2.0, 0.0]])
    );
    let (doc, read) = skinned(named, grid(4, 1), rope);
    let refused = read.refusals(&doc, "flag", "at", &doc["arrays"]["l.p"]);
    assert_eq!(
        (&refused[0].actual["count"], &refused[0].actual["lattice"]),
        (&json!(4), &json!(3))
    );
    let ball = json!({"logic": "l", "positions": "p", "lattice": {"ball": 1}});
    let (doc, read) = skinned(ball, grid(5, 1), json!({}));
    let refused = read.refusals(&doc, "flag", "at", &doc["arrays"]["l.p"]);
    assert_eq!(refused[0].actual["kind"], "ball@1");
    assert!(refused[0].actual["lattice"].as_u64().is_some_and(|n| n > 5));
}

#[test]
fn a_skin_more_than_10_km_from_its_item_hides_for_that_step() {
    assert_eq!(far(&[0.0, 9_999.0, 0.0], [0.0; 3]), None);
    assert_eq!(far(&[0.0, 10_001.0, 0.0], [0.0; 3]), Some(10_001.0));
    assert_eq!(far(&[5.0, 10_001.0, 0.0], [0.0, 10_000.0, 0.0]), None);
    assert!(far(&[0.0, f64::NAN, 0.0], [0.0; 3]).is_some_and(f64::is_nan));
    let rope = json!({"rope": {"kind": "tube@1", "params": {"path": [[0, 0, 0], [0, 1, 0]], "radius": 0.05}}});
    let named = json!({"logic": "l", "positions": "p", "item": "rope"});
    let (mut doc, _) = skinned(named, json!([[0, 0, 0], [0, 10_001, 0]]), rope);
    write_skins(&mut doc, None, 0);
    assert_eq!(doc["items"]["rope"]["visible"], false);
    assert_eq!(
        doc["items"]["rope"]["params"]["path"],
        json!([[0, 0, 0], [0, 1, 0]])
    );
}

#[test]
fn a_document_whose_skins_were_drawn_at_one_time_draws_them_at_another_as_a_fresh_one_does() {
    let up_there = |y: i32| json!([[0, y, 0], [0, y + 1, 0]]);
    let rope = json!({"rope": {"kind": "tube@1", "at": {"pos": [0, 12_000, 0]}, "parent": "mast",
        "params": {"path": [[0, 0, 0], [0, 1, 0]], "radius": 0.05}}});
    let named = json!({"logic": "l", "positions": "p", "item": "rope"});
    let (mut fresh, _) = skinned(named, up_there(12_000), rope);
    let steps = fresh["arrays"]["l.p"]["steps"].as_array_mut();
    let steps = steps.expect("the array's steps");
    for (step, y) in [(1, 40_000), (2, 12_001)] {
        let rows = up_there(y);
        steps.push(json!({"step": step, "changed": [[0, 2]], "values": [[0, rows]]}));
    }
    let every = fresh["arrays"]["l.p"]["every"].as_i64().expect("a step");
    let drawn = |doc: &Value, step: i64| {
        let mut doc = doc.clone();
        write_skins(&mut doc, None, step * every);
        doc
    };
    let shown = |step: i64| drawn(&fresh, step)["items"]["rope"]["visible"] != false;
    assert_eq!([0, 1, 2].map(shown), [true, false, true]);
    for [before, step] in [[0, 2], [1, 2], [2, 1]] {
        assert_eq!(drawn(&drawn(&fresh, before), step), drawn(&fresh, step));
    }
}
