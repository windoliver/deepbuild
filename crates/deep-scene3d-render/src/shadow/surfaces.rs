use std::collections::BTreeMap;
use std::ops::Range;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::scene::{Shape, Solid};
use deep_canvas_scene3d::skinning::bind;

use super::{cross, dot, normalize};
use crate::forward_draw;

pub(super) type Point = [f64; 3];
pub(super) type Side = [f64; 4];
pub(crate) type Bounds = [Point; 2];

const LETS_ALL_THROUGH: Side = [0.0, 0.0, 0.0, 1.0];
pub(super) const EVERYWHERE: [Side; 4] = [LETS_ALL_THROUGH; 4];
pub(super) const ENDLESS: [Side; 2] = [LETS_ALL_THROUGH; 2];
const NOWHERE: Bounds = [[f64::MAX; 3], [f64::MIN; 3]];
pub(super) const UNIT_CUBE: Bounds = [[-0.5; 3], [0.5; 3]];
const FACES_OF_A_BOX: [[usize; 4]; 6] = [
    [0, 2, 6, 4],
    [1, 3, 7, 5],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 1, 3, 2],
    [4, 5, 7, 6],
];
const FACES_IN_A_PATCH: usize = 64;
const BITS_OF_A_CELL: u32 = 9;
const SHARE_OF_A_PART_THAT_ROUNDS_AWAY: f64 = 1e-6;

pub(super) fn own_bounds(s: &Solid) -> Bounds {
    let at_rest = match (&s.skin, &s.mesh) {
        (Some(posed), _) => posed.bounds,
        (None, Some(mesh)) => mesh.reach(),
        (None, None) => UNIT_CUBE,
    };
    with_room_for_its_effect(s, at_rest)
}

fn with_room_for_its_effect(s: &Solid, [lo, hi]: Bounds) -> Bounds {
    let moves = (s.op.as_ref())
        .filter(|op| s.skin.is_none() || !bind::in_bind_space(op))
        .map_or(0.0, bind::reach);
    let room = [0, 1, 2].map(|k| {
        let edge = [0, 1, 2].map(|r| s.model[r][k]);
        moves / dot(edge, edge).sqrt().max(1e-9)
    });
    [
        [0, 1, 2].map(|k| lo[k] - room[k]),
        [0, 1, 2].map(|k| hi[k] + room[k]),
    ]
}

pub(super) fn holds([lo, hi]: Bounds, part: Bounds) -> bool {
    (0..3).all(|k| {
        let rounded = SHARE_OF_A_PART_THAT_ROUNDS_AWAY * (part[1][k] - part[0][k]).max(0.0);
        lo[k] <= part[0][k] + rounded && part[1][k] - rounded <= hi[k]
    })
}

fn around([lo, hi]: Bounds, other: Bounds) -> Bounds {
    [
        [0, 1, 2].map(|k| lo[k].min(other[0][k])),
        [0, 1, 2].map(|k| hi[k].max(other[1][k])),
    ]
}

pub(super) fn around_points(points: impl IntoIterator<Item = Point>) -> Bounds {
    (points.into_iter()).fold(NOWHERE, |held, p| around(held, [p, p]))
}

fn grown<T>(
    held: Bounds,
    parts: &[(Bounds, T)],
    mut read: impl FnMut(Bounds, &T) -> Bounds,
) -> Bounds {
    let reach = |part: usize, way: usize| {
        let [lo, hi] = parts[part].0;
        [-lo[way % 3], hi[way % 3]][way / 3]
    };
    let farthest = (0..6).filter_map(|way| {
        (0..parts.len()).max_by(|a, b| reach(*a, way).total_cmp(&reach(*b, way)))
    });
    let mut unread = vec![true; parts.len()];
    (farthest.chain(0..parts.len())).fold(held, |held, k| {
        let (part, of) = &parts[k];
        match std::mem::take(&mut unread[k]) && !holds(held, *part) {
            true => read(held, of),
            false => held,
        }
    })
}

fn at(side: &Side, p: Point) -> f64 {
    dot([side[0], side[1], side[2]], p) + side[3]
}

fn reach(side: &Side, [lo, hi]: Bounds) -> [f64; 2] {
    let ends = [0, 1, 2].map(|k| [side[k] * lo[k], side[k] * hi[k]]);
    let nearest: f64 = ends.iter().map(|[a, b]| a.min(*b)).sum();
    let farthest: f64 = ends.iter().map(|[a, b]| a.max(*b)).sum();
    [nearest + side[3], farthest + side[3]]
}

pub(super) struct Asked {
    pub(super) between: [Side; 4],
    pub(super) ends: [Side; 2],
    pub(super) along: [Point; 3],
    pub(super) seen_from: Option<Point>,
}

struct Own {
    between: [Side; 4],
    ends: [Side; 2],
    along: [Side; 3],
    seen_from: Option<Point>,
}

impl Asked {
    fn of(&self, s: &Solid) -> Own {
        let [a, b, c, moved] = [0, 1, 2, 3].map(|k| [0, 1, 2].map(|r| s.model[r][k]));
        let own = |way: Point, off: f64| {
            let [x, y, z] = [a, b, c].map(|edge| dot(way, edge));
            [x, y, z, dot(way, moved) + off]
        };
        let one_sided = forward_draw::faces(s, true) != 0 && !s.cut;
        let ends = if s.cut { ENDLESS } else { self.ends };
        let turned = dot(cross(a, b), c).signum();
        Own {
            between: self.between.map(|[x, y, z, off]| own([x, y, z], off)),
            ends: ends.map(|[x, y, z, off]| own([x, y, z], off)),
            along: self.along.map(|way| own(way, 0.0)),
            seen_from: self.seen_from.filter(|_| one_sided).map(|eye| {
                [cross(b, c), cross(c, a), cross(a, b)].map(|normal| turned * dot(normal, eye))
            }),
        }
    }
}

impl Own {
    fn shows_one_of(&self, normals: Bounds) -> bool {
        (self.seen_from).is_none_or(|[x, y, z]| reach(&[x, y, z, 0.0], normals)[1] > 0.0)
    }

    fn part_of_a_box(&self, held: Bounds) -> Bounds {
        let sides = self.between.map(|side| reach(&side, held));
        let ends = self.ends.map(|side| reach(&side, held));
        if (sides.iter().chain(&ends)).any(|[_, farthest]| *farthest < 0.0) {
            return NOWHERE;
        }
        if sides.iter().all(|[nearest, _]| *nearest >= 0.0) {
            let spans = self.along.map(|way| reach(&way, held));
            return [0, 1].map(|end| spans.map(|span| span[end]));
        }
        let corner = |which: usize| [0, 1, 2].map(|k| held[(which >> k) & 1][k]);
        (FACES_OF_A_BOX.iter())
            .map(|face| self.part_of_a_ring(face.map(corner).to_vec(), &self.between))
            .fold(NOWHERE, around)
    }

    fn part_of_a_face(&self, face: [Point; 3]) -> Bounds {
        self.part_of_a_ring(face.to_vec(), self.between.iter().chain(&self.ends))
    }

    fn part_of_a_ring<'a>(
        &self,
        ring: Vec<Point>,
        sides: impl IntoIterator<Item = &'a Side>,
    ) -> Bounds {
        let ring = sides.into_iter().fold(ring, part_within);
        around_points((ring.iter()).map(|p| self.along.map(|way| at(&way, *p))))
    }
}

fn part_within(ring: Vec<Point>, side: &Side) -> Vec<Point> {
    if ring.iter().all(|p| at(side, *p) >= 0.0) {
        return ring;
    }
    let next = ring.iter().cycle().skip(1);
    (ring.iter().zip(next))
        .flat_map(|(a, b)| {
            let (from, to) = (at(side, *a), at(side, *b));
            let crossing = [0, 1, 2].map(|k| a[k] + (b[k] - a[k]) * from / (from - to));
            [
                (from >= 0.0).then_some(*a),
                (from * to < 0.0).then_some(crossing),
            ]
        })
        .flatten()
        .collect()
}

struct Patch {
    held: Bounds,
    normals: Bounds,
    faces: Range<usize>,
}

struct Patches {
    order: Vec<u32>,
    list: Vec<Patch>,
}

fn corners(mesh: &Mesh, face: u32) -> [Point; 3] {
    let first = 3 * face as usize;
    [0, 1, 2].map(|k| mesh.positions[mesh.indices[first + k] as usize])
}

fn normal([a, b, c]: [Point; 3]) -> Point {
    let [to_b, to_c] = [b, c].map(|p| [0, 1, 2].map(|k| p[k] - a[k]));
    normalize(cross(to_b, to_c))
}

fn beside_those_like_it(mesh: &Mesh, [lo, hi]: Bounds, face: u32) -> u64 {
    let [a, b, c] = corners(mesh, face);
    let cells = f64::from(1u32 << BITS_OF_A_CELL);
    let cell = [0, 1, 2].map(|k| {
        let middle = (a[k] + b[k] + c[k]) / 3.0;
        ((middle - lo[k]) / (hi[k] - lo[k]) * cells).min(cells - 1.0) as u64
    });
    let [x, y, z] = normal([a, b, c]);
    let most = x.abs().max(y.abs()).max(z.abs());
    let ways = [x, -x, y, -y, z, -z];
    let way = ways.iter().position(|along| *along == most).unwrap_or(0) as u64;
    let place = (0..BITS_OF_A_CELL).rev().fold(way, |key, bit| {
        cell.iter()
            .fold(key, |key, along| key << 1 | (along >> bit & 1))
    });
    place << u32::BITS | u64::from(face)
}

fn patches(mesh: &Mesh, held: Bounds) -> Patches {
    let mut places: Vec<u64> = (0..mesh.triangles() as u32)
        .map(|face| beside_those_like_it(mesh, held, face))
        .collect();
    places.sort_unstable();
    let order: Vec<u32> = places.iter().map(|place| *place as u32).collect();
    let list = (order.chunks(FACES_IN_A_PATCH).enumerate())
        .map(|(k, faces)| {
            let first = k * FACES_IN_A_PATCH;
            Patch {
                held: around_points(faces.iter().flat_map(|face| corners(mesh, *face))),
                normals: around_points(faces.iter().map(|face| normal(corners(mesh, *face)))),
                faces: first..first + faces.len(),
            }
        })
        .collect();
    Patches { order, list }
}

struct Surface {
    held: Bounds,
    patches: Option<Patches>,
    stays: bool,
}

#[derive(Default)]
pub(crate) struct Surfaces(BTreeMap<Shape, Surface>);

fn standing_still(s: &Solid) -> Option<&Mesh> {
    let mesh = s.mesh.as_deref()?;
    let moved_where_it_is_drawn = s.skin.is_some()
        || s.strands.is_some()
        || s.op.as_ref().is_some_and(|op| bind::reach(op) != 0.0)
        || mesh.sway.is_some()
        || mesh.cycle.is_some()
        || mesh.chunk.is_some();
    (!moved_where_it_is_drawn).then_some(mesh)
}

impl Surfaces {
    pub(crate) fn drop_those_gone(&mut self) {
        self.0
            .retain(|_, surface| std::mem::take(&mut surface.stays));
    }

    fn of(&mut self, s: &Solid, mesh: &Mesh) -> &mut Surface {
        let surface = (self.0.entry(s.shape)).or_insert_with(|| Surface {
            held: mesh.reach(),
            patches: None,
            stays: false,
        });
        surface.stays |= standing_still(s).is_some();
        surface
    }

    pub(super) fn bounds(&mut self, s: &Solid) -> Bounds {
        match &s.mesh {
            Some(mesh) if s.skin.is_none() => with_room_for_its_effect(s, self.of(s, mesh).held),
            _ => own_bounds(s),
        }
    }

    pub(super) fn leaves_its_unit_cube(&mut self, s: &Solid) -> bool {
        !holds(UNIT_CUBE, self.bounds(s))
    }

    pub(super) fn box_of(&mut self, s: &Solid, asked: &Asked) -> Bounds {
        asked.of(s).part_of_a_box(self.bounds(s))
    }

    pub(super) fn part_of<'a>(
        &mut self,
        solids: impl Iterator<Item = &'a Solid>,
        asked: &Asked,
    ) -> Bounds {
        let mut loose = Vec::new();
        let mut held = NOWHERE;
        for s in solids {
            let part = self.box_of(s, asked);
            match standing_still(s) {
                _ if holds(held, part) => {}
                Some(mesh) => loose.push((part, (s, mesh))),
                None => held = around(held, part),
            }
        }
        grown(held, &loose, |held, (s, mesh)| {
            self.with_the_faces_of(s, mesh, held, &asked.of(s))
        })
    }

    fn with_the_faces_of(&mut self, s: &Solid, mesh: &Mesh, held: Bounds, asked: &Own) -> Bounds {
        let surface = self.of(s, mesh);
        let whole = surface.held;
        let Patches { order, list } = (surface.patches).get_or_insert_with(|| patches(mesh, whole));
        let shown: Vec<(Bounds, &Range<usize>)> = (list.iter())
            .filter(|patch| asked.shows_one_of(patch.normals))
            .map(|patch| (asked.part_of_a_box(patch.held), &patch.faces))
            .collect();
        grown(held, &shown, |held, faces| {
            (order[(*faces).clone()].iter())
                .map(|face| corners(mesh, *face))
                .filter(|face| asked.shows_one_of([normal(*face); 2]))
                .map(|face| asked.part_of_a_face(face))
                .fold(held, around)
        })
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use deep_canvas_scene3d::geom::Chunk;
    use deep_canvas_scene3d::look::Look3;
    use deep_canvas_scene3d::scene::{evaluate, Labels, SolidOp};
    use deep_canvas_scene3d::stack::Sway;
    use deep_canvas_scene3d::strands::{self, Bound, Strands};
    use serde_json::json;

    use super::*;

    struct Random(u64);

    impl Random {
        fn between(&mut self, low: f64, high: f64) -> f64 {
            self.0 =
                (self.0.wrapping_mul(0x5851_f42d_4c95_7f2d)).wrapping_add(0x1405_7b7e_f767_814f);
            low + (high - low) * (self.0 >> 32) as f64 / f64::from(u32::MAX)
        }

        fn point(&mut self, reach: f64) -> Point {
            [0; 3].map(|_| self.between(-reach, reach))
        }

        fn axes(&mut self) -> [Point; 3] {
            let [x, other] = [0; 2].map(|_| normalize(self.point(1.0)));
            let y = normalize(cross(x, other));
            [x, y, cross(x, y)]
        }
    }

    fn balls_whose_faces_show_one_side_and_both() -> [Solid; 2] {
        let look = Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff"}}));
        let mut items = json!({
            "cam": {"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 10], "fov": 40}},
            "clay": {"kind": "material@1", "params": {"roughness": 1}},
            "cloth": {"kind": "material@1", "params": {"roughness": 1, "double_sided": true}},
            "one": {"kind": "ball@1", "params": {"radius": 1}, "material": "clay"},
            "both": {"kind": "ball@1", "params": {"radius": 1}, "material": "cloth"},
        });
        for (id, item) in items.as_object_mut().expect("the items") {
            item["id"] = json!(id);
            item["name"] = json!(id);
            item["layer"] = json!("main");
            item["order"] = json!("a0");
        }
        let doc = json!({
            "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [320, 240], "camera": "cam",
            "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}}, "items": items,
        });
        let look = look.expect("the look reads");
        let scene = evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates");
        ["one", "both"].map(|id| {
            let ball = scene.layers[0].solids.iter().find(|s| s.id == id);
            ball.expect("the ball").clone()
        })
    }

    fn ground(random: &mut Random) -> Mesh {
        let across = random.between(2.0, 30.0) as u32;
        let place = |k: u32| f64::from(k) / f64::from(across) - 0.5;
        let [bumps, slope] = [0; 2].map(|_| random.between(1.0, 20.0));
        let points = (0..(across + 1) * (across + 1)).map(|k| {
            let [x, z] = [k % (across + 1), k / (across + 1)].map(place);
            [x, 0.2 * (bumps * x + slope * z).sin(), z]
        });
        let faces = (0..across * across).flat_map(|k| {
            let a = k / across * (across + 1) + k % across;
            let b = a + across + 1;
            [a, b, a + 1, a + 1, b, b + 1]
        });
        Mesh {
            positions: points.collect(),
            indices: faces.collect(),
            ..Mesh::default()
        }
    }

    fn placed(random: &mut Random, solid: &Solid, mesh: &Arc<Mesh>) -> Solid {
        let (axes, at) = (random.axes(), random.point(4.0));
        let sizes = [0; 3].map(|_| {
            let mirrored = random.between(0.0, 1.0) < 0.3;
            random.between(2.0, 20.0) * if mirrored { -1.0 } else { 1.0 }
        });
        Solid {
            mesh: Some(mesh.clone()),
            model: [0, 1, 2].map(|r| {
                let [x, y, z] = [0, 1, 2].map(|k| axes[k][r] * sizes[k]);
                [x, y, z, at[r]]
            }),
            ..solid.clone()
        }
    }

    fn a_view(random: &mut Random) -> Asked {
        let [x, y, toward_the_eye] = random.axes();
        let middle = random.point(6.0);
        let [wide, high, deep] = [0; 3].map(|_| random.between(0.2, 12.0));
        let endless = random.between(0.0, 1.0) < 0.5;
        let side = |[a, b, c]: Point, half: f64| [a, b, c, half - dot([a, b, c], middle)];
        let away = |way: Point| way.map(|v| -v);
        Asked {
            between: [
                side(x, wide),
                side(away(x), wide),
                side(y, high),
                side(away(y), high),
            ],
            ends: match endless {
                true => ENDLESS,
                false => [toward_the_eye, away(toward_the_eye)].map(|way| side(way, deep)),
            },
            along: random.axes(),
            seen_from: (random.between(0.0, 1.0) < 0.6).then_some(toward_the_eye),
        }
    }

    fn part_of_a_face_by_its_corners([a, b, c]: [Point; 3], asked: &Asked) -> Bounds {
        let [to_b, to_c] = [b, c].map(|p| [0, 1, 2].map(|k| p[k] - a[k]));
        let sides = [&asked.between[..], &asked.ends[..]].concat();
        let sides: Vec<[f64; 3]> = (sides.iter())
            .map(|side| {
                let [x, y, z, _] = *side;
                [at(side, a), dot([x, y, z], to_b), dot([x, y, z], to_c)]
            })
            .collect();
        let edges = [[0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [1.0, -1.0, -1.0]];
        let limits = [&edges[..], &sides[..]].concat();
        let pairs = (0..limits.len()).flat_map(|i| (0..i).map(move |j| (i, j)));
        let corners = pairs.filter_map(|(i, j)| {
            let ([p, q, r], [s, t, u]) = (limits[i], limits[j]);
            let turned = q * u - r * t;
            let [v, w] = [(r * s - p * u) / turned, (p * t - q * s) / turned];
            let holds = |[d, e, f]: &[f64; 3]| d + e * v + f * w >= -1e-9;
            let point = [0, 1, 2].map(|k| a[k] + v * to_b[k] + w * to_c[k]);
            (turned.abs() > 1e-12 && limits.iter().all(holds)).then_some(point)
        });
        around_points(corners.map(|p| asked.along.map(|way| dot(way, p))))
    }

    fn part_by_every_face(s: &Solid, asked: &Asked) -> Bounds {
        let mesh = s.mesh.as_ref().expect("a mesh");
        let side_drawn = match forward_draw::faces(s, true) {
            0 => None,
            1 => Some(1.0),
            _ => Some(-1.0),
        };
        (0..mesh.triangles() as u32)
            .map(|face| {
                corners(mesh, face)
                    .map(|p| s.model.map(|row| dot([row[0], row[1], row[2]], p) + row[3]))
            })
            .filter(|face| match (asked.seen_from, side_drawn) {
                (Some(eye), Some(side)) => side * dot(normal(*face), eye) > 0.0,
                _ => true,
            })
            .map(|face| part_of_a_face_by_its_corners(face, asked))
            .fold(NOWHERE, around)
    }

    #[test]
    fn the_part_of_solids_in_a_view_reaches_as_far_as_their_faces_there() {
        let random = &mut Random(1391);
        let balls = balls_whose_faces_show_one_side_and_both();
        let mut parts_in_view = 0;
        for _ in 0..100 {
            let mesh = Arc::new(ground(random));
            let solids = [&balls[0], &balls[1], &balls[0]].map(|s| placed(random, s, &mesh));
            let mut surfaces = Surfaces::default();
            for asked in [0; 3].map(|_| a_view(random)) {
                let part = surfaces.part_of(solids.iter(), &asked);
                let faces = solids.iter().map(|s| part_by_every_face(s, &asked));
                let by_every_face = faces.fold(NOWHERE, around);
                parts_in_view += usize::from(by_every_face != NOWHERE);
                let apart = (part.as_flattened().iter().zip(by_every_face.as_flattened()))
                    .map(|(a, b)| (a - b).abs())
                    .fold(0.0, f64::max);
                assert!(
                    apart < 1e-3,
                    "{part:?} by patches, {by_every_face:?} by every face"
                );
            }
        }
        assert!(parts_in_view > 150, "{parts_in_view} views show something");
    }

    #[test]
    fn a_solid_that_moves_where_it_is_drawn_counts_as_its_whole_box() {
        let [solid, _] = balls_whose_faces_show_one_side_and_both();
        let a_sliver = Mesh {
            positions: vec![[-1.0; 3], [1.0; 3], [-1.0, -0.9, -1.0]],
            indices: vec![0, 1, 2],
            ..Mesh::default()
        };
        let of = |mesh: Mesh| Solid {
            mesh: Some(Arc::new(mesh)),
            ..solid.clone()
        };
        let swaying = Mesh {
            sway: Some(Sway::default()),
            ..a_sliver.clone()
        };
        let a_tile = Mesh {
            chunk: Some(Chunk {
                item: "ground".into(),
                index: 0,
                slot: 0,
                caps: [3, 3],
                revision: 0,
                bounds: [[-1.0; 3], [1.0; 3]],
                whole: true,
            }),
            ..a_sliver.clone()
        };
        let moved_by_an_effect = Solid {
            op: Some(SolidOp {
                id: "waves".into(),
                item: Arc::new(json!({"params": {"offset_max": 0.5}})),
                t: 0.0,
                doc_seed: 0,
                lobe_inputs: false,
                wide_fetches: false,
            }),
            ..of(a_sliver.clone())
        };
        let hair = Solid {
            strands: Some(Arc::new(Strands {
                item: "head".into(),
                asked: strands::Asked {
                    from: "hair".into(),
                    root: "scalp".into(),
                    width: 0.001,
                },
                bound: Arc::new(Bound {
                    root_node: 0,
                    root_primitive: 0,
                    tris: Vec::new(),
                    bary: Vec::new(),
                    offsets: vec![0],
                    sources: Vec::new(),
                    local: Vec::new(),
                    by_root: Vec::new(),
                    material: None,
                    reach: 0.0,
                }),
                scalp: solid.shape,
                bounds: [[-1.0; 3], [1.0; 3]],
                moved: 0,
            })),
            ..of(a_sliver.clone())
        };
        let half = 0.5f64.sqrt();
        let asked = Asked {
            between: EVERYWHERE,
            ends: ENDLESS,
            along: [[half, half, 0.0], [half, -half, 0.0], [0.0, 0.0, 1.0]],
            seen_from: None,
        };
        let across = |s: &Solid| {
            let [lo, hi] = Surfaces::default().part_of([s].into_iter(), &asked);
            hi[1] - lo[1]
        };
        assert!(across(&of(a_sliver)) < 0.1);
        for whole in [of(swaying), of(a_tile), moved_by_an_effect, hair] {
            assert!(across(&whole) > 2.8, "{} across", across(&whole));
        }
    }
}
