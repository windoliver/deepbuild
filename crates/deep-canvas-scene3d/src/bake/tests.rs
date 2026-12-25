use serde_json::json;

use super::*;
use crate::label::Labels;
use crate::look::Look3;
use crate::scene::evaluate;

fn rooms(crate_size: [f64; 3]) -> Scene {
    let item = |id: &str, kind: &str, order: &str, params: Value, pos: [f64; 3]| json!({"id": id, "kind": kind, "layer": "main", "name": id, "order": order, "params": params, "at": {"pos": pos}});
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "collections": {"statics": {"members": ["floor", "wall", "crate"]}},
        "items": {
            "cam": item("cam", "camera@1", "a0", json!({"projection": "perspective", "target": [0, 0, 0], "position": [0, 14, 3], "fov": 55}), [0.0, 0.0, 0.0]),
            "floor": item("floor", "mark.box@1", "a1", json!({"paint": {"fill": {"role": "accent"}}, "size": [8.6, 0.2, 4.4]}), [0.1, -0.1, 0.0]),
            "wall": item("wall", "mark.box@1", "a2", json!({"paint": {"fill": {"role": "accent"}}, "size": [0.2, 3, 4.4]}), [0.1, 1.5, 0.0]),
            "crate": item("crate", "mark.box@1", "a3", json!({"paint": {"fill": {"role": "accent"}}, "size": crate_size}), [-3.0, 0.4, -1.0]),
            "stray": item("stray", "mark.box@1", "a4", json!({"paint": {"fill": {"role": "accent"}}, "size": [1, 1, 1]}), [2.0, 0.5, 1.0]),
            "lamp": item("lamp", "light.point@1", "a5", json!({"power": 2000, "color": [1, 1, 1], "range": 60}), [-2.0, 2.2, 0.0]),
            "grid": item("grid", "light.probe@1", "a6", json!({"type": "irradiance", "size": [8, 3, 4],
                "irradiance": {"spacing": 0.5, "rays": 256, "include": "statics", "bake": "bake.rooms"}}), [0.1, 1.5, 0.0]),
        }
    });
    let look = Look3::read(
        &json!({"roles": {"accent": "#1aa3c8", "ink": "#202020", "ground": "#000000"}}),
    )
    .expect("the look reads");
    evaluate(&doc, 0, &look, &mut Labels::new()).expect("the rooms evaluate")
}

fn probe(s: &Scene) -> (&Probe, &Irradiance) {
    let p = s
        .probes
        .iter()
        .find(|p| p.id == "grid")
        .expect("the grid probe");
    (p, p.irradiance.as_ref().expect("its irradiance"))
}

#[test]
fn a_grid_holds_its_size_over_its_spacing_and_its_cells_see_up_to_the_wall_from_outside_it() {
    let s = rooms([0.8, 0.8, 0.8]);
    let (p, g) = probe(&s);
    let grid = grid(p, g);
    assert_eq!(grid.cells, [16, 6, 8]);
    let vis = visibility(&s, p, g);
    assert_eq!(vis.len(), 16 * 6 * 8);
    let at = |x: usize, y: usize, z: usize| vis[(z * 6 + y) * 16 + x];
    let beside = at(7, 1, 4);
    assert!((beside[0] - 0.15).abs() < 1e-4, "{beside:?}");
    assert_eq!(beside[2], OPEN);
    assert!((at(8, 0, 4)[3] - 0.25).abs() < 1e-4, "{:?}", at(8, 0, 4));
    let invalid: Vec<usize> = (0..vis.len()).filter(|&i| vis[i][6] == 0.0).collect();
    let mut inside_the_crate: Vec<usize> = [1, 2]
        .iter()
        .flat_map(|&z| [0, 1].map(|y| (z * 6 + y) * 16))
        .flat_map(|row| [row + 1, row + 2])
        .collect();
    inside_the_crate.sort();
    assert_eq!(
        invalid, inside_the_crate,
        "only the cells inside the crate read invalid"
    );
}

#[test]
fn growing_an_included_item_changes_the_key_unless_the_key_omits_content_and_the_stray_box_stays_out(
) {
    let small = rooms([0.8, 0.8, 0.8]);
    let grown = rooms([0.8, 1.6, 0.8]);
    let (p, g) = probe(&small);
    let (q, h) = probe(&grown);
    assert_eq!(key(&small, p, g, false), key(&small, p, g, false));
    assert_ne!(key(&small, p, g, false), key(&grown, q, h, false));
    assert_eq!(key(&small, p, g, true), key(&grown, q, h, true));
    let inputs = inputs(&small, p, g, false);
    assert_eq!(&inputs.scene[..4], b"glTF");
    let text = String::from_utf8_lossy(&inputs.scene);
    assert!(
        text.contains("\"crate\"")
            && text.contains("KHR_lights_punctual")
            && !text.contains("\"stray\"")
    );
    assert_eq!(inputs.params["rays"], 256);
}

#[test]
fn a_bake_sees_the_walls_a_documents_cutaway_keeps_and_every_wall_under_a_views() {
    let cut = |document: bool, intersect: bool| {
        let mut s = rooms([0.8, 0.8, 0.8]);
        s.set_cutaway(Some(crate::cut::Cutaway {
            id: "section".into(),
            planes: vec![([0.0, 1.0, 0.0], 1.0), ([1.0, 0.0, 0.0], 0.1)],
            intersect,
            applies_to: None,
            cap: None,
            cap_lit: false,
            shadows_whole: false,
            document,
        }));
        s
    };
    let read = |s: &Scene| {
        let (p, g) = probe(s);
        let wall = (seen(s, p, g).into_iter())
            .find(|w| w.solid.id == "wall")
            .map_or(Vec::new(), |w| w.triangles);
        let area: f64 = (wall.iter())
            .map(|t| {
                let n = cross(sub(t[1], t[0]), sub(t[2], t[0]));
                deep_canvas::ops::sqrt(dot(n, n)) * 0.5
            })
            .sum();
        let above_the_cut = visibility(s, p, g)[(4 * 6 + 2) * 16 + 7][0];
        (key(s, p, g, false), area, above_the_cut)
    };
    let (whole, all, blocked) = read(&rooms([0.8, 0.8, 0.8]));
    assert!((all - 29.36).abs() < 1e-9 && (blocked - 0.15).abs() < 1e-4);
    assert_eq!(read(&cut(false, false)), (whole.clone(), all, blocked));
    for (intersect, kept) in [(false, 5.04), (true, 19.72)] {
        let (key, area, sees) = read(&cut(true, intersect));
        assert_ne!(key, whole);
        assert!((area - kept).abs() < 1e-9, "{area}, not {kept}");
        assert_eq!(sees > 1.0, !intersect, "{sees}");
    }
}
