use deep_canvas_scene3d::bevel::UvMap;
use deep_canvas_scene3d::poly::Poly;

const CORNER_UVS: [[f64; 2]; 3] = [[0.25, 0.5], [0.75, 0.5], [0.25, 1.0]];

fn sliver_face(angle: f64) -> Poly {
    Poly {
        points: vec![[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [angle.cos(), angle.sin(), 0.0]],
        faces: vec![vec![0, 1, 2]],
        uv: Some(vec![CORNER_UVS.to_vec()]),
        origin: vec![0],
        weak: vec![false],
        ..Poly::default()
    }
}

fn uvs_at_corners(angle: f64) -> Vec<[f64; 2]> {
    let poly = sliver_face(angle);
    let map = UvMap::of(&poly, 0).expect("a sliver wider than 1e-12 has a uv map");
    poly.points.iter().map(|&q| map.at(q)).collect()
}

fn assert_corner_uvs_match(angle: f64) {
    let found = uvs_at_corners(angle);
    for (k, (got, want)) in found.iter().zip(CORNER_UVS).enumerate() {
        assert!(
            got.iter().all(|x| x.is_finite()),
            "sliver of {angle} rad: corner {k} uv is {got:?}, not finite"
        );
        for axis in 0..2 {
            assert!(
                (got[axis] - want[axis]).abs() < 1e-6,
                "sliver of {angle} rad: corner {k} uv is {got:?}, corner uv is {want:?}"
            );
        }
    }
}

#[test]
fn a_sliver_of_1e_minus_9_rad_gives_the_corner_uvs_at_its_corners() {
    assert_corner_uvs_match(1e-9);
}

#[test]
fn a_sliver_of_1e_minus_11_rad_gives_finite_uvs_at_its_corners() {
    for got in uvs_at_corners(1e-11) {
        assert!(got.iter().all(|x| x.is_finite()), "uv is {got:?}, not finite");
    }
}

#[test]
fn the_unguarded_gram_determinant_must_not_vanish_where_the_cross_product_passes_the_face_test() {
    let angle: f64 = 1e-9;
    let (u, v) = ([1.0_f64, 0.0, 0.0], [angle.cos(), angle.sin(), 0.0]);
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let cross_z = u[0] * v[1] - u[1] * v[0];
    let unguarded = dot(u, u) * dot(v, v) - dot(u, v) * dot(u, v);
    assert!(cross_z > 1e-12, "the face passes UvMap::of's cross-product test");
    let corner_uvs = uvs_at_corners(angle);
    assert!(
        corner_uvs.iter().all(|t| t.iter().all(|x| x.is_finite())),
        "uu*vv - uv*uv is {unguarded:e} where |u x v|^2 is {:e}, and the uvs are {corner_uvs:?}",
        cross_z * cross_z
    );
}
