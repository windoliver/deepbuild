use super::*;

pub(super) fn slab_parts(m: &mut Mesh) {
    let mut normal: std::collections::BTreeMap<u32, V3> = std::collections::BTreeMap::new();
    for t in 0..m.triangles() {
        let [a, b, c] = [0, 1, 2].map(|j| m.positions[m.indices[3 * t + j] as usize]);
        let e = normal.entry(m.faces[t]).or_insert([0.0; 3]);
        *e = add(*e, cross(sub(b, a), sub(c, a)));
    }
    for t in 0..m.triangles() {
        let n = normal[&m.faces[t]];
        let name = if n[1] > 0.9 * length(n) {
            "top"
        } else if n[1] < -0.9 * length(n) {
            "bottom"
        } else {
            let facing = match (n[0].abs() > n[2].abs(), n[0] > 0.0, n[2] > 0.0) {
                (true, true, _) => "right",
                (true, false, _) => "left",
                (false, _, true) => "front",
                (false, _, false) => "back",
            };
            m.parts.entry(facing.into()).or_default().push(t as u32);
            "side"
        };
        m.parts.entry(name.into()).or_default().push(t as u32);
    }
}
