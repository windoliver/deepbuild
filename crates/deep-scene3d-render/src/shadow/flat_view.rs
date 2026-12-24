use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::scene::{Depth, Scene, Solid};

use super::{
    around_the_unit_cubes, clip_over, cross, dot, light_frame, margin, stepped, with_a_margin,
    Cascade,
};
use crate::{cull, forward_draw};

type Point = [f64; 3];
type Side = [f64; 4];
pub(crate) type Bounds = [Point; 2];

const UNIT_CUBE: Bounds = [[-0.5; 3], [0.5; 3]];
const NOWHERE: Bounds = [[f64::MAX; 3], [f64::MIN; 3]];
const FACES_OF_A_BOX: [[usize; 4]; 6] = [
    [0, 2, 6, 4],
    [1, 3, 7, 5],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 1, 3, 2],
    [4, 5, 7, 6],
];
const DEPTH_WHOSE_BIAS_IS_A_TEXEL: f64 = 4.5;
const VIEWS_ACROSS_A_LOOSE_BOX: f64 = 2.0;
const STEPS_ACROSS_A_MAP: f64 = 16.0;
const SPARE_ON_EACH_SIDE: f64 = 0.005;

pub(super) fn own_bounds(s: &Solid) -> Bounds {
    match (&s.skin, &s.mesh) {
        (Some(posed), _) => posed.bounds,
        (None, Some(mesh)) => mesh.reach(),
        (None, None) => UNIT_CUBE,
    }
}

#[derive(Default)]
pub(crate) struct BoundsOfEachMesh(BTreeMap<*const Mesh, Bounds>);

impl BoundsOfEachMesh {
    pub(crate) fn of(&mut self, s: &Solid) -> Bounds {
        match &s.mesh {
            Some(mesh) if s.skin.is_none() => {
                *(self.0.entry(Arc::as_ptr(mesh))).or_insert_with(|| own_bounds(s))
            }
            _ => own_bounds(s),
        }
    }
}

fn solids(scene: &Scene) -> impl Iterator<Item = &Solid> {
    scene.layers.iter().flat_map(|layer| &layer.solids)
}

fn is_a_casting_mesh(s: &Solid) -> bool {
    s.cast_shadow && s.mesh.is_some()
}

fn is_a_mesh_in_the_light(s: &Solid) -> bool {
    s.mesh.is_some() && (s.cast_shadow || s.receive_shadow)
}

pub(crate) fn maps_at_most(scene: &Scene, bounds: &mut BoundsOfEachMesh) -> u32 {
    let sticks_out = |s: &Solid| is_a_casting_mesh(s) && !holds(UNIT_CUBE, bounds.of(s), 3);
    1 + u32::from(solids(scene).any(sticks_out))
}

pub(crate) fn maps(scene: &Scene, toward: Point, bounds: &mut BoundsOfEachMesh) -> Vec<Cascade> {
    let Some(fitted) = around_the_unit_cubes(scene, toward, 0.0) else {
        return Vec::new();
    };
    let light = light_frame(toward);
    let mut lit = Lit {
        scene,
        light,
        bounds,
    };
    let near = with_a_margin(fitted);
    if holds(near, lit.parts(is_a_casting_mesh, &[]), 3) {
        return vec![map_over(light, near)];
    }
    let near = deepened(near, lit.parts(is_a_mesh_in_the_light, &sides(light, near)));
    let view = cull::planes(&cull::column_major(&scene.camera.clip(Depth::Reversed)));
    let [across, up, eye] = [0, 2, 4].map(|k| [view[k][0], view[k][1], view[k][2]]);
    let shown = [across, up].map(|side| 2.0 / dot(side, side).sqrt());
    let too_wide = |part| longer_side(part) > VIEWS_ACROSS_A_LOOSE_BOX * shown[0].max(shown[1]);
    let seen = lit.parts_or_faces(|s| s.receive_shadow, &view[..4], too_wide, Some(eye));
    let shading = lit.parts(|s| s.cast_shadow, &sides(light, with_a_margin(seen)));
    if holds(near, shading, 3) {
        return vec![map_over(light, near)];
    }
    let wide = in_whole_texels(shading);
    let deepest = DEPTH_WHOSE_BIAS_IS_A_TEXEL * longer_side(wide);
    let too_deep = |[lo, hi]: Bounds| hi[2] - lo[2] > deepest;
    let casting = lit.parts_or_faces(|s| s.cast_shadow, &sides(light, wide), too_deep, None);
    let wide = as_deep_as(wide, casting, too_deep(casting).then_some(seen[1][2]));
    vec![map_over(light, near), map_over(light, wide)]
}

struct Lit<'a> {
    scene: &'a Scene,
    light: [Point; 3],
    bounds: &'a mut BoundsOfEachMesh,
}

impl Lit<'_> {
    fn parts(&mut self, of: fn(&Solid) -> bool, between: &[Side]) -> Bounds {
        self.parts_or_faces(of, between, |_| false, None)
    }

    fn parts_or_faces(
        &mut self,
        of: fn(&Solid) -> bool,
        between: &[Side],
        loose: impl Fn(Bounds) -> bool,
        eye: Option<Point>,
    ) -> Bounds {
        (solids(self.scene).filter(|s| of(s)))
            .map(|s| {
                let part = Block::of(s, self.bounds.of(s)).part_between(between, self.light);
                let faces = loose(part).then(|| faces_between(s, between, self.light, eye));
                faces.flatten().unwrap_or(part)
            })
            .fold(NOWHERE, around)
    }
}

fn map_over(light: [Point; 3], held: Bounds) -> Cascade {
    let [across, down, deep] = [0, 1, 2].map(|k| held[1][k] - held[0][k]);
    Cascade {
        near: 0.0,
        far: f64::MAX,
        center: [0.0; 3],
        radius: across.max(down) / 2.0,
        clip: clip_over(light, held),
        depth: deep,
    }
}

fn in_whole_texels([lo, hi]: Bounds) -> Bounds {
    let spared = 2.0 * SPARE_ON_EACH_SIDE + STEPS_ACROSS_A_MAP.recip();
    let side = stepped(longer_side([lo, hi]).max(1e-3) / (1.0 - spared));
    let step = side / STEPS_ACROSS_A_MAP;
    let [x, y] = [0, 1].map(|k| ((lo[k] - SPARE_ON_EACH_SIDE * side) / step).floor() * step);
    [[x, y, lo[2]], [x + side, y + side, hi[2]]]
}

fn as_deep_as([mut lo, mut hi]: Bounds, casting: Bounds, last_seen: Option<f64>) -> Bounds {
    let (room, step) = (margin([lo, hi]), longer_side([lo, hi]) / STEPS_ACROSS_A_MAP);
    let last_seen = last_seen.map_or(f64::MAX, |at| (at / step).ceil() * step);
    let [nearest, farthest] = casting.map(|end| end[2]);
    lo[2] = nearest - room;
    hi[2] = farthest.min(last_seen).max(nearest) + room;
    [lo, hi]
}

fn deepened([mut lo, mut hi]: Bounds, parts: Bounds) -> Bounds {
    let room = margin([lo, hi]);
    let deepest = DEPTH_WHOSE_BIAS_IS_A_TEXEL * longer_side([lo, hi]);
    let left = (deepest - (hi[2] - lo[2])).max(0.0);
    let before = (lo[2] - parts[0][2] + room).clamp(0.0, left);
    let after = (parts[1][2] + room - hi[2]).clamp(0.0, left);
    let before = before.min((left - after).max(left / 2.0));
    lo[2] -= before;
    hi[2] += after.min(left - before);
    [lo, hi]
}

fn longer_side([lo, hi]: Bounds) -> f64 {
    (hi[0] - lo[0]).max(hi[1] - lo[1])
}

fn holds([lo, hi]: Bounds, other: Bounds, axes: usize) -> bool {
    (0..axes).all(|k| lo[k] <= other[0][k] && other[1][k] <= hi[k])
}

fn around([lo, hi]: Bounds, other: Bounds) -> Bounds {
    [
        std::array::from_fn(|k| lo[k].min(other[0][k])),
        std::array::from_fn(|k| hi[k].max(other[1][k])),
    ]
}

fn sides(light: [Point; 3], [lo, hi]: Bounds) -> [Side; 4] {
    let [[a, b, c], [d, e, f], _] = light;
    [
        [a, b, c, -lo[0]],
        [-a, -b, -c, hi[0]],
        [d, e, f, -lo[1]],
        [-d, -e, -f, hi[1]],
    ]
}

struct Block {
    middle: Point,
    half_edges: [Point; 3],
}

impl Block {
    fn of(s: &Solid, [lo, hi]: Bounds) -> Block {
        let middle = [0, 1, 2].map(|k| (lo[k] + hi[k]) / 2.0);
        let half = [0, 1, 2].map(|k| (hi[k] - lo[k]) / 2.0);
        Block {
            middle: (s.model).map(|row| dot([row[0], row[1], row[2]], middle) + row[3]),
            half_edges: [0, 1, 2].map(|k| s.model.map(|row| row[k] * half[k])),
        }
    }

    fn reach(&self, along: Point) -> [f64; 2] {
        let middle = dot(along, self.middle);
        let half: f64 = (self.half_edges.iter())
            .map(|edge| dot(along, *edge).abs())
            .sum();
        [middle - half, middle + half]
    }

    fn corner(&self, which: usize) -> Point {
        (self.half_edges.iter().enumerate()).fold(self.middle, |p, (k, edge)| {
            let way = if (which >> k) & 1 == 0 { -1.0 } else { 1.0 };
            [0, 1, 2].map(|r| p[r] + way * edge[r])
        })
    }

    fn part_between(&self, sides: &[Side], light: [Point; 3]) -> Bounds {
        let reach = |[a, b, c, d]: &Side| self.reach([*a, *b, *c]).map(|at| at + d);
        if sides.iter().any(|side| reach(side)[1] < 0.0) {
            return NOWHERE;
        }
        if sides.iter().all(|side| reach(side)[0] >= 0.0) {
            let ends = light.map(|along| self.reach(along));
            return [0, 1].map(|end| ends.map(|reach| reach[end]));
        }
        (FACES_OF_A_BOX.iter())
            .flat_map(|face| {
                let ring = face.map(|which| self.corner(which)).to_vec();
                sides.iter().fold(ring, part_within)
            })
            .map(|p| light.map(|along| dot(along, p)))
            .fold(NOWHERE, |held, p| around(held, [p, p]))
    }
}

fn within(side: &Side, p: Point) -> f64 {
    dot([side[0], side[1], side[2]], p) + side[3]
}

fn stands_still(s: &Solid) -> Option<&Mesh> {
    let mesh = s.mesh.as_deref().filter(|_| s.skin.is_none())?;
    let moved = mesh.sway.is_some() || mesh.cycle.is_some() || mesh.chunk.is_some();
    (!moved).then_some(mesh)
}

fn faces_between(
    s: &Solid,
    sides: &[Side],
    light: [Point; 3],
    eye: Option<Point>,
) -> Option<Bounds> {
    let mesh = stands_still(s)?;
    let placed = |p: Point| s.model.map(|row| dot([row[0], row[1], row[2]], p) + row[3]);
    let beyond = |p: &Point| {
        let p = placed(*p);
        (sides.iter()).fold(0u8, |all, side| all << 1 | u8::from(within(side, p) < 0.0))
    };
    let beyond: Vec<u8> = mesh.positions.iter().map(beyond).collect();
    let culled = forward_draw::faces(s, true);
    let drawn = |[a, b, c]: [Point; 3]| {
        let [to_b, to_c] = [b, c].map(|p| [0, 1, 2].map(|k| p[k] - a[k]));
        let toward = |eye| dot(cross(to_b, to_c), eye) > 0.0;
        culled == 0 || eye.is_none_or(|eye| toward(eye) == (culled == 1))
    };
    let part = (mesh.indices.as_chunks::<3>().0.iter())
        .map(|face| face.map(|i| i as usize))
        .filter(|[a, b, c]| beyond[*a] & beyond[*b] & beyond[*c] == 0)
        .map(|face| face.map(|i| placed(mesh.positions[i])))
        .filter(|face| drawn(*face))
        .flat_map(|face| sides.iter().fold(face.to_vec(), part_within))
        .map(|p| light.map(|along| dot(along, p)))
        .fold(NOWHERE, |held, p| around(held, [p, p]));
    Some(part)
}

fn part_within(ring: Vec<Point>, side: &Side) -> Vec<Point> {
    let next = ring.iter().cycle().skip(1);
    (ring.iter().zip(next))
        .flat_map(|(a, b)| {
            let (at, to) = (within(side, *a), within(side, *b));
            let crossing = std::array::from_fn(|k| a[k] + (b[k] - a[k]) * at / (at - to));
            [
                (at >= 0.0).then_some(*a),
                (at * to < 0.0).then_some(crossing),
            ]
        })
        .flatten()
        .collect()
}
