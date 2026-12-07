use deep_canvas_marks::path::{self, Mesh, Polyline};

use super::color::Hsla;
use super::geometry::{point, px, Pixels};
use super::path::{fan, Path};
use super::window::Window;

pub fn stroke(points: Vec<[f64; 2]>, width: f64) -> Mesh {
    let mut mesh = Mesh::default();
    path::stroke(
        &[Polyline {
            points,
            closed: false,
        }],
        width,
        &mut mesh,
    );
    mesh
}

pub fn path(mesh: &Mesh, offset: [f32; 2]) -> Option<Path<Pixels>> {
    let at = |p: [f32; 2]| point(px(p[0] + offset[0]), px(p[1] + offset[1]));
    let mut triangles = Vec::with_capacity(mesh.indices.len());
    for [a, b, c] in mesh.triangles() {
        fan(&mut triangles, &[at(a), at(b), at(c)]);
    }
    Path::from_triangles(triangles).ok()
}

pub fn paint(mesh: &Mesh, offset: [f32; 2], color: Hsla, window: &mut Window) {
    if let Some(path) = path(mesh, offset) {
        window.paint_path(path, color);
    }
}

const FRINGE_PX: f64 = 1.25;
const S_PER_T: f32 = 0.05;
const SHARPEST: f64 = 0.25;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Strip {
    pub corners: Vec<([f32; 2], [f32; 2])>,
}

impl Strip {
    pub fn bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(self.corners.len() * 16);
        for (p, st) in &self.corners {
            for v in [p[0], p[1], st[0], st[1]] {
                out.extend(v.to_le_bytes());
            }
        }
        out
    }

    fn corner(&mut self, p: [f64; 2], t: f64) {
        let t = t as f32;
        self.corners
            .push(([p[0] as f32, p[1] as f32], [S_PER_T * t, t]));
    }
}

fn unit(d: [f64; 2]) -> Option<[f64; 2]> {
    let l = (d[0] * d[0] + d[1] * d[1]).sqrt();
    (l > 1e-9).then(|| [d[0] / l, d[1] / l])
}

pub fn strip(lines: &[Polyline], width: f64, u_per_px: f64) -> Strip {
    let hw = 0.5 * width;
    let reach = hw + FRINGE_PX * u_per_px;
    let mut out = Strip::default();
    for line in lines {
        let mut pts: Vec<[f64; 2]> = Vec::with_capacity(line.points.len());
        for p in &line.points {
            if pts.last() != Some(p) {
                pts.push(*p);
            }
        }
        if line.closed && pts.len() > 2 && pts.first() == pts.last() {
            pts.pop();
        }
        let n = pts.len();
        if n < 2 {
            continue;
        }
        let segments = if line.closed { n } else { n - 1 };
        let normals: Vec<[f64; 2]> = (0..segments)
            .map(|i| {
                let (a, b) = (pts[i], pts[(i + 1) % n]);
                let d = unit([b[0] - a[0], b[1] - a[1]]).unwrap_or([1.0, 0.0]);
                [-d[1], d[0]]
            })
            .collect();
        let miter = |i: usize, j: usize| -> Option<[f64; 2]> {
            let (a, b) = (normals[i], normals[j]);
            let m = unit([a[0] + b[0], a[1] + b[1]])?;
            let c = m[0] * a[0] + m[1] * a[1];
            (c >= SHARPEST).then(|| [m[0] / c, m[1] / c])
        };
        let joined = |i: usize| line.closed || i + 1 < segments;
        for i in 0..segments {
            let own = normals[i];
            let m0 = if line.closed || i > 0 {
                miter((i + segments - 1) % segments, i)
            } else {
                None
            };
            let m1 = if joined(i) {
                miter(i, (i + 1) % segments)
            } else {
                None
            };
            let (a, b) = (pts[i], pts[(i + 1) % n]);
            let (m0, m1) = (m0.unwrap_or(own), m1.unwrap_or(own));
            let edge = hw - reach;
            for side in [1.0, -1.0] {
                let oa = [a[0] + side * m0[0] * reach, a[1] + side * m0[1] * reach];
                let ob = [b[0] + side * m1[0] * reach, b[1] + side * m1[1] * reach];
                out.corner(a, hw);
                out.corner(b, hw);
                out.corner(ob, edge);
                out.corner(a, hw);
                out.corner(ob, edge);
                out.corner(oa, edge);
            }
            if joined(i) && miter(i, (i + 1) % segments).is_none() {
                let next = normals[(i + 1) % segments];
                let cross = own[0] * next[1] - own[1] * next[0];
                let s = if cross > 0.0 { -1.0 } else { 1.0 };
                out.corner(b, hw);
                out.corner([b[0] + s * own[0] * hw, b[1] + s * own[1] * hw], hw);
                out.corner([b[0] + s * next[0] * hw, b[1] + s * next[1] * hw], hw);
            }
        }
    }
    out
}

fn inside_edge(triangle: &[([f32; 2], [f32; 2]); 3]) -> ([[f32; 2]; 4], usize) {
    let mut out = ([[0.; 2]; 4], 0);
    for i in 0..3 {
        let ((p, [_, t]), (q, [_, u])) = (triangle[i], triangle[(i + 1) % 3]);
        if t >= 0. {
            out.0[out.1] = p;
            out.1 += 1;
        }
        if (t >= 0.) != (u >= 0.) {
            let ((a, ta), (b, tb)) = if t >= 0. {
                ((p, t), (q, u))
            } else {
                ((q, u), (p, t))
            };
            let k = ta / (ta - tb);
            out.0[out.1] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
            out.1 += 1;
        }
    }
    out
}

pub fn paint_strip(strip: &Strip, offset: [f32; 2], color: Hsla, window: &mut Window) {
    let at = |p: [f32; 2]| point(px(p[0] + offset[0]), px(p[1] + offset[1]));
    let mut triangles = Vec::new();
    for triangle in strip.corners.as_chunks::<3>().0 {
        let (corners, n) = inside_edge(triangle);
        let mut placed = [at([0., 0.]); 4];
        for (to, from) in placed.iter_mut().zip(&corners[..n]) {
            *to = at(*from);
        }
        fan(&mut triangles, &placed[..n]);
    }
    if let Ok(path) = Path::from_triangles(triangles) {
        window.paint_path(path, color);
    }
}
