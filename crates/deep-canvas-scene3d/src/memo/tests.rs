use super::bytes_of;
use crate::geom::Mesh;

#[test]
fn a_mesh_counts_eight_bytes_a_float_and_four_an_index_over_every_list_it_holds() {
    let mesh = Mesh {
        positions: vec![[0.0; 3]; 2],
        normals: vec![[0.0; 3]; 3],
        uv0: vec![[0.0; 2]; 5],
        uv1: vec![[0.0; 2]; 7],
        tangents: vec![[0.0; 4]; 11],
        attributes: [("wind".to_string(), vec![0.0; 13])].into(),
        indices: vec![0; 17],
        faces: vec![0; 19],
        lods: vec![(vec![0; 23], 0.5), (vec![0; 29], 1.0)],
        ..Mesh::default()
    };
    let floats = 3 * (2 + 3) + 2 * (5 + 7) + 4 * 11 + 13;
    let indices = 17 + 19 + 23 + 29;
    assert_eq!(bytes_of(&mesh), 8 * floats + 4 * indices);
    assert_eq!(bytes_of(&Mesh::default()), 0);
}
