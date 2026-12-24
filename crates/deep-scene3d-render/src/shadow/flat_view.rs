use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::scene::{Affine3, Depth, Scene, Solid};

use super::{
    around_the_unit_cubes, clip_over, dot, light_frame, margin, stepped, with_a_margin, Cascade,
};
use crate::cull;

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
const STEPS_ACROSS_A_MAP: f64 = 16.0;
const SPARE_ON_EACH_SIDE: f64 = 0.02;

#[derive(Default)]
pub(crate) struct BoundsOfEachMesh(BTreeMap<*const Mesh, Bounds>);

impl BoundsOfEachMesh {
    pub(crate) fn of(&mut self, s: &Solid) -> Bounds {
        s.mesh.as_ref().map_or(UNIT_CUBE, |mesh| {
            *(self.0.entry(Arc::as_ptr(mesh)))
                .or_insert_with(|| mesh.reach().map(|corner| corner.map(f64::from)))
        })
    }
}

fn solids(scene: &Scene) -> impl Iterator<Item = &Solid> {
    scene.layers.iter().flat_map(|layer| &layer.solids)
}

fn is_a_casting_mesh(s: &Solid) -> bool {
    s.cast_shadow && s.mesh.is_some()
}

pub(crate) fn maps_at_most(scene: &Scene) -> u32 {
    let mut bounds = BoundsOfEachMesh::default();
    let sticks_out = |s: &Solid| is_a_casting_mesh(s) && !holds(UNIT_CUBE, bounds.of(s), 3);
    1 + u32::from(solids(scene).any(sticks_out))
}

pub(crate) fn maps(scene: &Scene, toward: Point) -> Vec<Cascade> {
    let Some(fitted) = around_the_unit_cubes(scene, toward, 0.0) else {
        return Vec::new();
    };
    let light = light_frame(toward);
    let mut bounds = BoundsOfEachMesh::default();
    let mut parts = |of: fn(&Solid) -> bool, between: &[Side]| {
        solids(scene)
            .filter(|s| of(s))
            .fold(NOWHERE, |mut held, s| {
                let corners = corners(&s.model, bounds.of(s));
                each_point_between(between, &corners, |p| {
                    held = with(held, light.map(|a| dot(a, p)))
                });
                held
            })
    };
    let near = with_a_margin(fitted);
    if holds(near, parts(is_a_casting_mesh, &[]), 3) {
        return vec![map_over(light, near)];
    }
    let near = as_deep_as(near, parts(is_a_casting_mesh, &sides(light, near)));
    let view = cull::planes(&cull::column_major(&scene.camera.clip(Depth::Reversed)));
    let seen = parts(|s| s.receive_shadow, &view[..4]);
    let beyond = parts(is_a_casting_mesh, &sides(light, seen));
    if holds(near, beyond, 2) {
        return vec![map_over(light, near)];
    }
    let wide = in_whole_texels(beyond);
    let wide = as_deep_as(wide, parts(is_a_casting_mesh, &sides(light, wide)));
    vec![
        map_over(light, near),
        map_over(light, as_deep_as(wide, near)),
    ]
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
    let widest = (hi[0] - lo[0]).max(hi[1] - lo[1]).max(1e-3);
    let side = stepped(widest / (1.0 - spared));
    let step = side / STEPS_ACROSS_A_MAP;
    let [x, y] = [0, 1].map(|k| ((lo[k] - SPARE_ON_EACH_SIDE * side) / step).floor() * step);
    [[x, y, lo[2]], [x + side, y + side, hi[2]]]
}

fn as_deep_as([mut lo, mut hi]: Bounds, parts: Bounds) -> Bounds {
    let room = margin([lo, hi]);
    lo[2] = lo[2].min(parts[0][2] - room);
    hi[2] = hi[2].max(parts[1][2] + room);
    [lo, hi]
}

fn holds([lo, hi]: Bounds, other: Bounds, axes: usize) -> bool {
    (0..axes).all(|k| lo[k] <= other[0][k] && other[1][k] <= hi[k])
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
fn corners(model: &Affine3, bounds: Bounds) -> [Point; 8] {
    std::array::from_fn(|corner| {
        let p: Point = std::array::from_fn(|k| bounds[(corner >> k) & 1][k]);
        model.map(|row| dot([row[0], row[1], row[2]], p) + row[3])
    })
}

fn with([lo, hi]: Bounds, p: Point) -> Bounds {
    [
        std::array::from_fn(|k| lo[k].min(p[k])),
        std::array::from_fn(|k| hi[k].max(p[k])),
    ]
}

fn each_point_between(sides: &[[f64; 4]], corners: &[Point; 8], mut take: impl FnMut(Point)) {
    let within = |side: &[f64; 4], p: &Point| dot([side[0], side[1], side[2]], *p) + side[3];
    if (sides.iter()).all(|side| corners.iter().all(|p| within(side, p) >= 0.0)) {
        return corners.iter().for_each(|p| take(*p));
    }
    let cut = |ring: Vec<Point>, side: &[f64; 4]| -> Vec<Point> {
        let next = ring.iter().cycle().skip(1);
        (ring.iter().zip(next))
            .flat_map(|(a, b)| {
                let (at, to) = (within(side, a), within(side, b));
                let crossing = std::array::from_fn(|k| a[k] + (b[k] - a[k]) * at / (at - to));
                [
                    (at >= 0.0).then_some(*a),
                    (at * to < 0.0).then_some(crossing),
                ]
            })
            .flatten()
            .collect()
    };
    for face in FACES_OF_A_BOX {
        let ring = face.map(|k| corners[k]).to_vec();
        sides.iter().fold(ring, cut).into_iter().for_each(&mut take);
    }
}
