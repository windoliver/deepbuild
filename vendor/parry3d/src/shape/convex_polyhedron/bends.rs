//! DeepBuild patch (windoliver/deepbuild#6272): `from_convex_mesh` merges two facets into one face
//! wherever they turn by less than 1.5 degrees, so a gently crowned hull became one face on its first
//! facet's plane. A face that leaves its plane by more than `BENT` of the hull's size goes back to
//! the parts that each lie in one plane; every other face stays as merged.

use super::*;

const BENT: Real = 1.0e-4;
const FLAT: Real = 1.0e-5;

fn first(firsts: &mut [usize], mut i: usize) -> usize {
    while firsts[i] != i {
        firsts[i] = firsts[firsts[i]];
        i = firsts[i];
    }
    i
}

fn joined(count: usize, edges: &[Edge], inner: impl Fn(&Edge) -> bool) -> Vec<usize> {
    let mut firsts: Vec<usize> = (0..count).collect();
    for edge in edges.iter().filter(|e| inner(e)) {
        let [a, b] = edge.faces.map(|f| first(&mut firsts, f as usize));
        firsts[a.max(b)] = a.min(b);
    }
    (0..count).map(|i| first(&mut firsts, i)).collect()
}

pub(super) fn split(points: &[Vector], triangles: &[Triangle], edges: &mut [Edge]) {
    let low = points.iter().copied().reduce(Vector::min);
    let high = points.iter().copied().reduce(Vector::max);
    let size = low.zip(high).map_or(0.0, |(a, b)| (b - a).length());
    let at = |v: u32| points[v as usize];
    let off = |plane: usize, other: usize| {
        let (plane, from) = (triangles[plane].normal, at(triangles[plane].vertices[0]));
        let corners = triangles[other].vertices.iter();
        let far = corners.map(|v| (at(*v) - from).dot(plane).abs());
        far.fold(0.0, Real::max)
    };
    let whole = |e: &Edge| {
        e.faces
            .iter()
            .all(|f| !triangles[*f as usize].is_degenerate)
    };
    let merged = joined(triangles.len(), edges, |e| e.deleted && whole(e));
    let mut bent: Vec<bool> = merged.iter().map(|_| false).collect();
    for (triangle, face) in merged.iter().enumerate() {
        bent[*face] |= off(*face, triangle) > BENT * size;
    }
    let flat = |e: &Edge| {
        let [a, b] = e.faces.map(|f| f as usize);
        off(a, b).min(off(b, a)) <= FLAT * size
    };
    let kept = joined(triangles.len(), edges, |e| e.deleted && whole(e) && flat(e));
    for edge in edges.iter_mut() {
        let [a, b] = edge.faces.map(|f| f as usize);
        if bent[merged[a]] && whole(edge) {
            edge.deleted = kept[a] == kept[b];
        }
    }
}
