use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::scene::{Affine3, Depth, Scene, Solid};

use super::dot;
use crate::cull;

type Point = [f64; 3];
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
const STEPS_ACROSS_THE_VIEW: f64 = 8.0;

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

pub(crate) fn with_the_casting_meshes_in_view(
    fitted: Bounds,
    scene: &Scene,
    light: [Point; 3],
) -> Bounds {
    let mut bounds = BoundsOfEachMesh::default();
    let mut around = |held: Bounds, sides: &[[f64; 4]], counts: fn(&Solid) -> bool| {
        let solids = scene.layers.iter().flat_map(|layer| &layer.solids);
        solids.filter(|s| counts(s)).fold(held, |mut held, s| {
            let corners = corners(&s.model, bounds.of(s));
            each_point_between(sides, &corners, |p| {
                held = with(held, light.map(|a| dot(a, p)))
            });
            held
        })
    };
    let casts = |s: &Solid| s.cast_shadow && s.mesh.is_some();
    if around(fitted, &[], casts) == fitted {
        return fitted;
    }
    let view = cull::planes(&cull::column_major(&scene.camera.clip(Depth::Reversed)));
    let seen = around(NOWHERE, &view[..4], |_| true);
    let window = [0, 1].map(|across| {
        let [lo, hi] = seen.map(|corner| corner[across]);
        let step = ((hi - lo) / STEPS_ACROSS_THE_VIEW).log2().ceil().exp2();
        let [x, y, z] = light[across];
        [
            [x, y, z, -(lo / step).floor() * step],
            [-x, -y, -z, (hi / step).ceil() * step],
        ]
    });
    around(fitted, window.as_flattened(), casts)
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
