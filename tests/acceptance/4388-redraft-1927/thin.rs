use deep_canvas_scene3d::bevel::{bevel, Affect, Bevel, Limit, Miter, Plants, UvMap};
use deep_canvas_scene3d::poly::Poly;

const CRITERION: &str = "#4388.7604b288";
const LENGTH: f64 = 1e9;

fn quad_1e9_long_1_wide_narrowing_to_half_at_its_far_end_given_a_thickness_of_1() -> Poly {
    let outline = [[0.0, 0.0], [1.0, 0.0], [0.75, LENGTH], [0.25, LENGTH]];
    let points = [0.0, 1.0]
        .into_iter()
        .flat_map(|z| outline.map(|[x, y]| [x, y, z]))
        .collect();
    let faces: Vec<Vec<u32>> = vec![
        vec![0, 3, 2, 1],
        vec![4, 5, 6, 7],
        vec![0, 1, 5, 4],
        vec![1, 2, 6, 5],
        vec![2, 3, 7, 6],
        vec![3, 0, 4, 7],
    ];
    let uv = faces
        .iter()
        .map(|_| vec![[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]])
        .collect();
    Poly {
        points,
        origin: (0..faces.len() as u32).collect(),
        faces,
        uv: Some(uv),
        ..Poly::default()
    }
}

fn every_edge_rounded(width: f64, segments: usize) -> Bevel {
    Bevel {
        width,
        segments,
        shape: 0.5,
        limit: Limit::All,
        clamp: true,
        harden: true,
        profile: None,
        affect: Affect::Edges,
        miter: [Miter::Patch, Miter::Patch],
        plants: Plants::default(),
    }
}

#[test]
fn ac2_uv_map_of_and_at_give_a_finite_uv_at_every_vertex_of_a_beveled_quad_of_aspect_1e9_to_1() {
    let quad = quad_1e9_long_1_wide_narrowing_to_half_at_its_far_end_given_a_thickness_of_1();
    let beveled = bevel(&quad, &every_edge_rounded(0.1, 2), &[None; 6]).poly;
    assert!(
        beveled.points.len() > quad.points.len(),
        "{CRITERION}: the bevel made no vertex: {} points before, {} after",
        quad.points.len(),
        beveled.points.len()
    );
    let corners: usize = beveled.faces.iter().map(Vec::len).sum();
    let mut faults = Vec::new();
    for (f, face) in beveled.faces.iter().enumerate() {
        let Some(map) = UvMap::of(&beveled, f) else {
            faults.push(format!("face {f}: UvMap::of gave no map"));
            continue;
        };
        for &i in face {
            let q = beveled.points[i as usize];
            let uv = map.at(q);
            if !uv.iter().all(|c| c.is_finite()) {
                faults.push(format!("face {f}, vertex {i} at {q:?}: UvMap::at gave {uv:?}"));
            }
        }
    }
    assert!(
        faults.is_empty(),
        "{CRITERION}: UvMap::of and UvMap::at give a finite uv at every vertex of a quad {LENGTH:e} long and 1 wide once beveled, but {} of its {corners} face corners have none:\n{}",
        faults.len(),
        faults.join("\n")
    );
}
