use mikktspace::{generate_tangents, Geometry};

pub struct Corners<'a> {
    pub positions: &'a [f32],
    pub normals: &'a [f32],
    pub uvs: &'a [f32],
    pub tangents: &'a mut [f32],
}

impl Geometry for Corners<'_> {
    fn num_faces(&self) -> usize {
        self.positions.len() / 9
    }
    fn num_vertices_of_face(&self, _face: usize) -> usize {
        3
    }
    fn position(&self, face: usize, vert: usize) -> [f32; 3] {
        let at = (face * 3 + vert) * 3;
        [
            self.positions[at],
            self.positions[at + 1],
            self.positions[at + 2],
        ]
    }
    fn normal(&self, face: usize, vert: usize) -> [f32; 3] {
        let at = (face * 3 + vert) * 3;
        [self.normals[at], self.normals[at + 1], self.normals[at + 2]]
    }
    fn tex_coord(&self, face: usize, vert: usize) -> [f32; 2] {
        let at = (face * 3 + vert) * 2;
        [self.uvs[at], self.uvs[at + 1]]
    }
    fn set_tangent_encoded(&mut self, tangent: [f32; 4], face: usize, vert: usize) {
        let at = (face * 3 + vert) * 4;
        self.tangents[at..at + 4].copy_from_slice(&tangent);
    }
}

pub fn tangents_of(positions: &[f32], normals: &[f32], uvs: &[f32]) -> Option<Vec<f32>> {
    let mut tangents = vec![0.0; positions.len() / 9 * 12];
    let mut corners = Corners {
        positions,
        normals,
        uvs,
        tangents: &mut tangents,
    };
    generate_tangents(&mut corners).then_some(tangents)
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    #[no_mangle]
    pub extern "C" fn deep_tangents_floats(count: usize) -> *mut f32 {
        Box::leak(vec![0.0f32; count].into_boxed_slice()).as_mut_ptr()
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_tangents_run(
        faces: usize,
        positions: *const f32,
        normals: *const f32,
        uvs: *const f32,
        out: *mut f32,
    ) -> i32 {
        let n = faces * 3;
        let p = std::slice::from_raw_parts(positions, n * 3);
        let nm = std::slice::from_raw_parts(normals, n * 3);
        let uv = std::slice::from_raw_parts(uvs, n * 2);
        match crate::tangents_of(p, nm, uv) {
            Some(t) => {
                std::slice::from_raw_parts_mut(out, n * 4).copy_from_slice(&t);
                0
            }
            None => 1,
        }
    }
}
