use deep_tangents::tangents_of;

fn quad(uv_scale: f32) -> (Vec<f32>, Vec<f32>, Vec<f32>) {
    let corners = [
        [0.0, 0.0, 0.0],
        [1.0, 0.0, 0.0],
        [1.0, 0.0, 1.0],
        [0.0, 0.0, 0.0],
        [1.0, 0.0, 1.0],
        [0.0, 0.0, 1.0],
    ];
    let positions = corners.iter().flatten().copied().collect();
    let normals = corners.iter().flat_map(|_| [0.0, -1.0, 0.0]).collect();
    let uvs = corners
        .iter()
        .flat_map(|c| [c[0] * uv_scale, c[2]])
        .collect();
    (positions, normals, uvs)
}

#[test]
fn a_flat_quad_takes_its_uv_frame_on_the_vendored_glam() {
    let (positions, normals, uvs) = quad(1.0);
    let tangents = tangents_of(&positions, &normals, &uvs).expect("the quad has a frame");
    for corner in tangents.chunks(4) {
        assert!(
            (corner[0] - 1.0).abs() < 1e-6 && corner[1].abs() < 1e-6 && corner[2].abs() < 1e-6,
            "tangent {corner:?} isn't +x"
        );
        assert_eq!(corner[3], 1.0, "w of {corner:?}");
    }
    let (positions, normals, uvs) = quad(-1.0);
    let mirrored = tangents_of(&positions, &normals, &uvs).expect("the mirrored quad has a frame");
    for corner in mirrored.chunks(4) {
        assert!(
            (corner[0] + 1.0).abs() < 1e-6,
            "tangent {corner:?} isn't -x"
        );
        assert_eq!(corner[3], -1.0, "w of {corner:?}");
    }
}
