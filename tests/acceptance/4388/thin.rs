use deep_canvas_scene3d::bevel::{bevel, Bevel, Limit, UvMap};
use deep_canvas_scene3d::poly::Poly;

const LONG: f64 = 1e9;

fn thin_box() -> Poly {
    let (x, y, z) = (LONG, 1.0, 1.0);
    let points = vec![
        [0.0, 0.0, 0.0],
        [x, 0.0, 0.0],
        [x, y, 0.0],
        [0.0, y, 0.0],
        [0.0, 0.0, z],
        [x, 0.0, z],
        [x, y, z],
        [0.0, y, z],
    ];
    let faces: Vec<Vec<u32>> = vec![
        vec![0, 3, 2, 1],
        vec![4, 5, 6, 7],
        vec![0, 1, 5, 4],
        vec![1, 2, 6, 5],
        vec![2, 3, 7, 6],
        vec![3, 0, 4, 7],
    ];
    let square = vec![[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
    Poly {
        points,
        uv: Some(vec![square; faces.len()]),
        origin: (0..faces.len() as u32).collect(),
        weak: vec![false; faces.len()],
        faces,
        ..Poly::default()
    }
}

fn beveled_thin_box() -> Poly {
    let p = thin_box();
    let b = Bevel {
        width: 0.1,
        segments: 2,
        shape: 0.5,
        limit: Limit::All,
        clamp: true,
        harden: false,
    };
    bevel(&p, &b, &vec![None; p.faces.len()]).poly
}

#[test]
fn a_box_of_aspect_1e9_to_1_beveled_all_round_has_finite_uvs_at_every_corner() {
    let out = beveled_thin_box();
    let uv = out.uv.as_ref().expect("the bevel keeps uv");
    assert!(out.faces.len() > 6, "the bevel made faces");
    for (f, face) in uv.iter().enumerate() {
        for (k, t) in face.iter().enumerate() {
            assert!(
                t.iter().all(|x| x.is_finite()),
                "face {f} corner {k} uv is {t:?}, not finite"
            );
        }
    }
}

#[test]
fn a_box_of_aspect_1e9_to_1_beveled_all_round_maps_every_bevel_vertex_to_a_finite_uv() {
    let out = beveled_thin_box();
    let mut mapped = 0;
    for f in 0..out.faces.len() {
        let Some(map) = UvMap::of(&out, f) else { continue };
        for &i in &out.faces[f] {
            let t = map.at(out.points[i as usize]);
            assert!(
                t.iter().all(|x| x.is_finite()),
                "face {f} point {i} maps to {t:?}, not finite"
            );
            mapped += 1;
        }
    }
    assert!(mapped > 0, "some face has a uv map");
}
