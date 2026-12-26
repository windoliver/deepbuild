use std::collections::BTreeMap;

use crate::scene::{Camera, Line, Scene, Solid};
use deep_canvas::ops;

type V3 = [f64; 3];

pub const MOST_FACES: usize = 20_000;

const SAME: f64 = 1e-9;

#[derive(Clone, Debug, PartialEq)]
pub struct Face {
    pub item: String,
    pub points: Vec<[f64; 2]>,
    pub color: [u8; 3],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Piece {
    pub item: String,
    pub ends: [[f64; 2]; 2],
    pub width: f64,
    pub color: [u8; 3],
}

#[derive(Clone, Debug, PartialEq)]
pub enum Drawn {
    Face(Face),
    Piece(Piece),
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Vectors {
    pub drawn: Vec<Drawn>,
    pub pictured: Vec<(String, String)>,
    pub around: BTreeMap<String, Option<[f64; 4]>>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wrong {
    DrawsBackFaces,
    SortsWithoutSplit,
    LitAsVectors,
}

impl Wrong {
    pub fn named(name: &str) -> Option<Wrong> {
        Some(match name {
            "draws_back_faces" => Wrong::DrawsBackFaces,
            "sorts_without_split" => Wrong::SortsWithoutSplit,
            "lit_as_vectors" => Wrong::LitAsVectors,
            _ => return None,
        })
    }
}

pub fn one_color(s: &Solid) -> Result<[u8; 3], &'static str> {
    if s.skin.is_some() || s.sway.is_some() || s.strands.is_some() {
        return Err("moves on the GPU");
    }
    if s.op.is_some() {
        return Err("material operator");
    }
    if s.maps.is_some() {
        return Err("textured");
    }
    if s.alpha < 1.0 || s.per_pixel {
        return Err("see-through");
    }
    let Some(m) = &s.material else {
        return Err("lit");
    };
    if m.pattern != 0 {
        return Err("textured");
    }
    if !m.unlit {
        return Err("lit");
    }
    let encode =
        |c: f64| (deep_canvas::color::srgb_encode(c.clamp(0.0, 1.0)) * 255.0).round() as u8;
    Ok([encode(m.base[0]), encode(m.base[1]), encode(m.base[2])])
}

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn mix(a: V3, b: V3, t: f64) -> V3 {
    [
        a[0] + t * (b[0] - a[0]),
        a[1] + t * (b[1] - a[1]),
        a[2] + t * (b[2] - a[2]),
    ]
}

fn unit(a: V3) -> V3 {
    let n = ops::sqrt(dot(a, a));
    if n > 0.0 {
        [a[0] / n, a[1] / n, a[2] / n]
    } else {
        a
    }
}

#[derive(Clone, Debug)]
struct Poly {
    item: usize,
    points: Vec<V3>,
    normal: V3,
    offset: f64,
}

impl Poly {
    fn new(item: usize, points: Vec<V3>, normal: V3) -> Poly {
        let normal = unit(normal);
        let offset = dot(normal, points[0]);
        Poly {
            item,
            points,
            normal,
            offset,
        }
    }

    fn side(&self, p: V3) -> f64 {
        dot(self.normal, p) - self.offset
    }

    fn coplanar(&self, o: &Poly) -> bool {
        dot(self.normal, o.normal) > 1.0 - 1e-12 && (self.offset - o.offset).abs() <= SAME
    }

    fn turns_one_way(points: &[V3], normal: V3) -> bool {
        let n = points.len();
        (0..n).all(|k| {
            let (a, b, c) = (points[k], points[(k + 1) % n], points[(k + 2) % n]);
            dot(cross(sub(b, a), sub(c, b)), normal) >= -SAME
        })
    }

    fn merged(&self, o: &Poly) -> Option<Poly> {
        if self.item != o.item || !self.coplanar(o) {
            return None;
        }
        let near = |a: V3, b: V3| dot(sub(a, b), sub(a, b)) <= SAME * SAME;
        let (n, m) = (self.points.len(), o.points.len());
        for i in 0..n {
            let (a, b) = (self.points[i], self.points[(i + 1) % n]);
            for j in 0..m {
                let (c, d) = (o.points[j], o.points[(j + 1) % m]);
                if !(near(a, d) && near(b, c)) {
                    continue;
                }
                let mut points: Vec<V3> = Vec::with_capacity(n + m - 2);
                points.extend((0..=i).map(|k| self.points[k]));
                points.extend((2..m).map(|k| o.points[(j + k) % m]));
                points.extend((i + 1..n).map(|k| self.points[k]));
                let points = without_straight(points, self.normal);
                return Poly::turns_one_way(&points, self.normal)
                    .then(|| Poly::new(self.item, points, self.normal));
            }
        }
        None
    }

    fn split(&self, plane: &Poly) -> (Option<Poly>, Option<Poly>) {
        let sides: Vec<f64> = self.points.iter().map(|p| plane.side(*p)).collect();
        let (mut back, mut front) = (Vec::new(), Vec::new());
        let n = self.points.len();
        for k in 0..n {
            let (a, b) = (self.points[k], self.points[(k + 1) % n]);
            let (sa, sb) = (sides[k], sides[(k + 1) % n]);
            if sa >= -SAME {
                front.push(a);
            }
            if sa <= SAME {
                back.push(a);
            }
            if (sa > SAME && sb < -SAME) || (sa < -SAME && sb > SAME) {
                let p = mix(a, b, sa / (sa - sb));
                front.push(p);
                back.push(p);
            }
        }
        let part = |points: Vec<V3>| {
            (points.len() >= 3).then(|| Poly {
                points,
                ..self.clone()
            })
        };
        (part(back), part(front))
    }
}

fn without_straight(points: Vec<V3>, normal: V3) -> Vec<V3> {
    let mut out = points;
    let mut k = 0;
    while out.len() > 3 && k < out.len() {
        let n = out.len();
        let (a, b, c) = (out[(k + n - 1) % n], out[k], out[(k + 1) % n]);
        if dot(cross(sub(b, a), sub(c, b)), normal).abs() <= SAME * SAME {
            out.remove(k);
        } else {
            k += 1;
        }
    }
    out
}

type Seg = (usize, [V3; 2], f64);

enum Tree {
    Leaf(Vec<Seg>),
    Node {
        on: Vec<Poly>,
        lying: Vec<Seg>,
        back: Box<Tree>,
        front: Box<Tree>,
    },
}

fn build(mut polys: Vec<Poly>) -> Tree {
    if polys.is_empty() {
        return Tree::Leaf(Vec::new());
    }
    let plane = polys.remove(0);
    let (mut back, mut front) = (Vec::new(), Vec::new());
    let mut on = vec![plane.clone()];
    for p in polys {
        if plane.coplanar(&p) {
            on.push(p);
            continue;
        }
        let (b, f) = p.split(&plane);
        back.extend(b);
        front.extend(f);
    }
    Tree::Node {
        on,
        lying: Vec::new(),
        back: Box::new(build(back)),
        front: Box::new(build(front)),
    }
}

fn place(tree: &mut Tree, seg: Seg) {
    match tree {
        Tree::Leaf(segs) => segs.push(seg),
        Tree::Node {
            on,
            lying,
            back,
            front,
        } => {
            let (item, [a, b], w) = seg;
            let (sa, sb) = (on[0].side(a), on[0].side(b));
            if sa.abs() <= SAME && sb.abs() <= SAME {
                lying.push(seg);
            } else if sa >= -SAME && sb >= -SAME {
                place(front, seg);
            } else if sa <= SAME && sb <= SAME {
                place(back, seg);
            } else {
                let m = mix(a, b, sa / (sa - sb));
                place(tree, (item, [a, m], w));
                place(tree, (item, [m, b], w));
            }
        }
    }
}

enum Eye {
    At(V3),
    Along(V3),
}

impl Eye {
    fn sees_front_of(&self, plane: &Poly) -> bool {
        match self {
            Eye::At(e) => plane.side(*e) > 0.0,
            Eye::Along(d) => dot(plane.normal, *d) < 0.0,
        }
    }

    fn faces(&self, normal: V3, at: V3) -> bool {
        match self {
            Eye::At(e) => dot(normal, sub(at, *e)) < 0.0,
            Eye::Along(d) => dot(normal, *d) < 0.0,
        }
    }
}

enum Out<'a> {
    Poly(&'a Poly),
    Seg(&'a Seg),
}

fn walk<'a>(tree: &'a Tree, eye: &Eye, out: &mut Vec<Out<'a>>) {
    match tree {
        Tree::Leaf(segs) => out.extend(segs.iter().map(Out::Seg)),
        Tree::Node {
            on,
            lying,
            back,
            front,
        } => {
            let (far, near) = if eye.sees_front_of(&on[0]) {
                (back, front)
            } else {
                (front, back)
            };
            walk(far, eye, out);
            out.extend(on.iter().map(Out::Poly));
            out.extend(lying.iter().map(Out::Seg));
            walk(near, eye, out);
        }
    }
}

fn shut_before(s: &Solid, eye: V3) -> bool {
    let corner = |p: V3| p.map(|x| (x + 0.0).to_bits());
    let mut edges: BTreeMap<[[u64; 3]; 2], usize> = BTreeMap::new();
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for (tri, n) in crate::shore::faces(s) {
        if dot(n, n) == 0.0 {
            continue;
        }
        for k in 0..3 {
            let mut ends = [corner(tri[k]), corner(tri[(k + 1) % 3])];
            ends.sort_unstable();
            *edges.entry(ends).or_default() += 1;
            for axis in 0..3 {
                lo[axis] = lo[axis].min(tri[k][axis]);
                hi[axis] = hi[axis].max(tri[k][axis]);
            }
        }
    }
    let around = (0..3).all(|axis| (lo[axis]..=hi[axis]).contains(&eye[axis]));
    !around && edges.values().all(|count| *count == 2)
}

fn faces_toward(s: &Solid, item: usize, eye: &Eye, two_sided: bool) -> Vec<Poly> {
    let mut polys: Vec<Poly> = Vec::new();
    for (tri, n) in crate::shore::faces(s) {
        if dot(n, n) == 0.0 {
            continue;
        }
        let toward = eye.faces(n, tri[0]);
        if !toward && !two_sided {
            continue;
        }
        let normal = if toward { n } else { n.map(|x| -x) };
        let [a, b, c] = tri;
        let wound = dot(cross(sub(b, a), sub(c, a)), normal) > 0.0;
        let points = if wound { vec![a, b, c] } else { vec![a, c, b] };
        let mut poly = Poly::new(item, points, normal);
        while let Some(k) = polys.iter().position(|p| p.merged(&poly).is_some()) {
            let other = polys.remove(k);
            if let Some(m) = other.merged(&poly) {
                poly = m;
            }
        }
        polys.push(poly);
    }
    polys
}

fn around(s: &Solid, cam: &Camera) -> Option<[f64; 4]> {
    if s.skin.is_some() || s.sway.is_some() || s.strands.is_some() || s.op.is_some() {
        return None;
    }
    let grow = s.stroke.as_ref().map_or(0.0, |k| k.width);
    let mut out: Option<[f64; 4]> = None;
    for (tri, _) in crate::shore::faces(s) {
        for p in tri {
            let [x, y, depth] = cam.project(p)?;
            if cam.perspective && depth < cam.near {
                return None;
            }
            out = both(out, Some([x - grow, y - grow, x + grow, y + grow]));
        }
    }
    out
}

fn both(a: Option<[f64; 4]>, b: Option<[f64; 4]>) -> Option<[f64; 4]> {
    match (a, b) {
        (Some(a), Some(b)) => Some([
            a[0].min(b[0]),
            a[1].min(b[1]),
            a[2].max(b[2]),
            a[3].max(b[3]),
        ]),
        (a, b) => a.or(b),
    }
}

fn plain(line: &Line) -> bool {
    !line.world && line.trail.is_none() && line.edges.is_none() && line.dash == [0.0, 0.0]
}

pub fn vectors(scene: &Scene, wrong: Option<Wrong>) -> Vectors {
    let dented = crate::dent::drawn(scene);
    let scene = dented.as_ref().unwrap_or(scene);
    let cam = &scene.camera;
    let eye = if cam.perspective {
        Eye::At(cam.eye)
    } else {
        Eye::Along(cam.forward)
    };
    let mut items: Vec<(String, [u8; 3])> = Vec::new();
    let mut index: BTreeMap<String, usize> = BTreeMap::new();
    let mut pictured: BTreeMap<String, String> = BTreeMap::new();
    let mut boxes: BTreeMap<String, Option<[f64; 4]>> = BTreeMap::new();
    let mut slot = |id: &str, color: [u8; 3]| -> usize {
        *index.entry(id.to_string()).or_insert_with(|| {
            items.push((id.to_string(), color));
            items.len() - 1
        })
    };
    let mut polys = Vec::new();
    let mut segs = Vec::new();
    for layer in &scene.layers {
        for s in (layer.solids.iter()).filter(|s| !s.cast_only && cam.draws(&s.id)) {
            let color = match one_color(s) {
                Err("lit") if wrong == Some(Wrong::LitAsVectors) => Ok(s.color),
                color => color,
            };
            match color {
                Ok(color) => {
                    let double = s.material.as_ref().is_some_and(|m| m.double_sided);
                    let two_sided = match wrong {
                        Some(Wrong::DrawsBackFaces) => true,
                        _ => double && !shut_before(s, cam.eye),
                    };
                    polys.extend(faces_toward(s, slot(&s.id, color), &eye, two_sided));
                }
                Err(why) => {
                    pictured.entry(s.id.clone()).or_insert_with(|| why.into());
                    let own = around(s, cam);
                    boxes
                        .entry(s.id.clone())
                        .and_modify(|b| *b = b.and(own).and(both(*b, own)))
                        .or_insert(own);
                }
            }
        }
        for line in layer.lines.iter().filter(|l| cam.draws(&l.id)) {
            if !plain(line) {
                pictured
                    .entry(line.id.clone())
                    .or_insert_with(|| "styled line".into());
                boxes.insert(line.id.clone(), None);
                continue;
            }
            let k = slot(&line.id, line.color);
            segs.extend(
                line.segments
                    .iter()
                    .filter(|s| !s.hidden)
                    .map(|s| (k, [s.a, s.b], 0.5 * (s.wa + s.wb))),
            );
        }
        let others = layer
            .points
            .iter()
            .map(|p| (&p.id, "point"))
            .chain(layer.labels.iter().map(|l| (&l.id, "label")))
            .chain(layer.images.iter().map(|i| (&i.id, "image")))
            .chain(layer.puffs.iter().map(|p| (&p.id, "cloud")));
        for (id, what) in others.filter(|(id, _)| cam.draws(id)) {
            pictured.entry(id.clone()).or_insert_with(|| what.into());
            boxes.insert(id.clone(), None);
        }
    }
    for id in scene.held.iter().flat_map(|h| h.layer.ids()) {
        pictured.insert(id.clone(), "held".into());
        boxes.insert(id.clone(), None);
    }
    let why = match cam.mapping.bends() {
        true => Some(format!("a {} lens bends its edges", cam.mapping.name())),
        false => (polys.len() > MOST_FACES).then(|| format!("more than {MOST_FACES} faces")),
    };
    if let Some(why) = why {
        for (id, _) in &items {
            pictured.insert(id.clone(), why.clone());
        }
        return Vectors {
            drawn: Vec::new(),
            pictured: pictured.into_iter().collect(),
            around: boxes,
        };
    }
    if wrong == Some(Wrong::SortsWithoutSplit) {
        let far = |p: &Poly| {
            let sum: f64 = p
                .points
                .iter()
                .map(|q| dot(sub(*q, cam.eye), cam.forward))
                .sum();
            sum / p.points.len() as f64
        };
        polys.sort_by(|a, b| far(b).total_cmp(&far(a)));
        let drawn = polys
            .iter()
            .filter_map(|p| drawn_of(Out::Poly(p), cam, &items))
            .collect();
        return Vectors {
            drawn,
            pictured: pictured.into_iter().collect(),
            around: boxes,
        };
    }
    let mut tree = build(polys);
    for seg in segs {
        place(&mut tree, seg);
    }
    let mut out = Vec::new();
    walk(&tree, &eye, &mut out);
    let drawn = out
        .into_iter()
        .filter_map(|o| drawn_of(o, cam, &items))
        .collect();
    Vectors {
        drawn,
        pictured: pictured.into_iter().collect(),
        around: boxes,
    }
}

fn drawn_of(o: Out<'_>, cam: &Camera, items: &[(String, [u8; 3])]) -> Option<Drawn> {
    let near = cam.near.max(SAME);
    let on_screen = |p: V3| cam.project(p).map(|r| [r[0], r[1]]);
    match o {
        Out::Poly(p) => {
            let points: Vec<[f64; 2]> = in_front(&p.points, cam, near, true)
                .into_iter()
                .filter_map(on_screen)
                .collect();
            let (item, color) = items[p.item].clone();
            (points.len() >= 3).then_some(Drawn::Face(Face {
                item,
                points,
                color,
            }))
        }
        Out::Seg((k, ends, width)) => {
            let kept = in_front(ends, cam, near, false);
            let [a, b] = kept.as_slice() else {
                return None;
            };
            let (item, color) = items[*k].clone();
            Some(Drawn::Piece(Piece {
                item,
                ends: [on_screen(*a)?, on_screen(*b)?],
                width: *width,
                color,
            }))
        }
    }
}

fn in_front(points: &[V3], cam: &Camera, near: f64, closed: bool) -> Vec<V3> {
    if !cam.perspective {
        return points.to_vec();
    }
    let depth = |p: V3| cam.to_view(p)[2] - near;
    let n = points.len();
    let edges = if closed { n } else { n.saturating_sub(1) };
    let mut out = Vec::with_capacity(n + 1);
    for k in 0..edges {
        let (a, b) = (points[k], points[(k + 1) % n]);
        let (da, db) = (depth(a), depth(b));
        if da >= 0.0 {
            out.push(a);
        }
        if (da >= 0.0) != (db >= 0.0) {
            out.push(mix(a, b, da / (da - db)));
        }
        if !closed && k + 1 == edges && db >= 0.0 {
            out.push(b);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn square(item: usize, z: f64) -> Poly {
        Poly::new(
            item,
            vec![[0.0, 0.0, z], [1.0, 0.0, z], [1.0, 1.0, z], [0.0, 1.0, z]],
            [0.0, 0.0, 1.0],
        )
    }

    fn order(tree: &Tree, eye: V3) -> Vec<usize> {
        let mut out = Vec::new();
        walk(tree, &Eye::At(eye), &mut out);
        out.iter()
            .filter_map(|o| match o {
                Out::Poly(p) => Some(p.item),
                Out::Seg(_) => None,
            })
            .collect()
    }

    #[test]
    fn two_triangles_of_one_face_merge_into_its_quad() {
        let up = [0.0, 0.0, 1.0];
        let a = Poly::new(
            0,
            vec![[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [1.0, 1.0, 0.0]],
            up,
        );
        let b = Poly::new(
            0,
            vec![[0.0, 0.0, 0.0], [1.0, 1.0, 0.0], [0.0, 1.0, 0.0]],
            up,
        );
        assert_eq!(a.merged(&b).map(|m| m.points.len()), Some(4));
        let c = Poly::new(1, b.points.clone(), up);
        assert!(a.merged(&c).is_none());
    }

    #[test]
    fn a_face_crossing_a_plane_splits_on_it() {
        let wall = Poly::new(
            0,
            vec![[0.5, -1.0, -1.0], [0.5, 2.0, -1.0], [0.5, 2.0, 2.0]],
            [1.0, 0.0, 0.0],
        );
        let (back, front) = square(1, 0.0).split(&wall);
        let (back, front) = (back.expect("back"), front.expect("front"));
        assert!(back.points.iter().all(|p| p[0] <= 0.5 + SAME));
        assert!(front.points.iter().all(|p| p[0] >= 0.5 - SAME));
    }

    #[test]
    fn faces_come_back_to_front_from_the_eye() {
        let tree = build(vec![square(0, 1.0), square(1, -1.0)]);
        assert_eq!(order(&tree, [0.5, 0.5, 5.0]), vec![1, 0]);
        assert_eq!(order(&tree, [0.5, 0.5, -5.0]), vec![0, 1]);
    }

    #[test]
    fn a_segment_through_a_face_is_split_and_drawn_on_both_sides() {
        let mut tree = build(vec![square(0, 0.0)]);
        place(&mut tree, (1, [[0.5, 0.5, -1.0], [0.5, 0.5, 1.0]], 1.0));
        let mut out = Vec::new();
        walk(&tree, &Eye::At([0.5, 0.5, 5.0]), &mut out);
        let kinds: Vec<&str> = out
            .iter()
            .map(|o| match o {
                Out::Poly(_) => "face",
                Out::Seg(_) => "seg",
            })
            .collect();
        assert_eq!(kinds, vec!["seg", "face", "seg"]);
    }
}
