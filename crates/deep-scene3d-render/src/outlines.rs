use std::collections::BTreeMap;

use deep_canvas_scene3d::scene::{Camera, Scene, Shape};
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

use crate::held_items::Seen;
use crate::planted::Planted;
use crate::records::SegmentRecord;
use crate::set::Set;
use crate::surface::{LABEL_PASS, OUTLINE_PASS};
use crate::{lanes, pack, v4, Renderer, EXACT, OPAQUE_ENDS, OUTLINED, UNTESTED};

pub struct OutlineDraw {
    pub(super) pipeline: wgpu::RenderPipeline,
    pub(super) output: wgpu::BindGroup,
    pub(super) frame: wgpu::BindGroup,
    pub(super) atlas: Option<wgpu::BindGroup>,
    pub(super) sets: Vec<(wgpu::Buffer, u32)>,
    pub(super) statuses: Vec<(wgpu::Buffer, u32)>,
}

impl OutlineDraw {
    pub fn split(mut self) -> (OutlineDraw, Option<OutlineDraw>) {
        let statuses = std::mem::take(&mut self.statuses);
        let apart = (!statuses.is_empty()).then(|| OutlineDraw {
            pipeline: self.pipeline.clone(),
            output: self.output.clone(),
            frame: self.frame.clone(),
            atlas: None,
            sets: statuses,
            statuses: Vec::new(),
        });
        (self, apart)
    }

    pub fn record(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        timestamps: Option<wgpu::RenderPassTimestampWrites<'_>>,
    ) {
        deep_gpu::alloc::outside(|| {
            let label = if self.atlas.is_some() {
                LABEL_PASS
            } else {
                OUTLINE_PASS
            };
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(label),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target,
                    resolve_target: None,
                    depth_slice: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Load,
                        store: wgpu::StoreOp::Store,
                    },
                })],
                timestamp_writes: timestamps,
                ..Default::default()
            });
            pass.uses(&self.pipeline);
            pass.set_bind_group(0, &self.output, &[]);
            pass.set_bind_group(1, &self.frame, &[]);
            if let Some(atlas) = &self.atlas {
                pass.set_bind_group(2, atlas, &[]);
            }
            for (buffer, n) in self.sets.iter().chain(&self.statuses) {
                pass.set_vertex_buffer(0, buffer.slice(..));
                pass.draw(0..6, 0..*n);
            }
        });
    }
}

pub(super) struct Outlines {
    pub(super) pipeline: lanes::Made,
    pub(super) labels: lanes::Made,
    pub(super) layout: wgpu::BindGroupLayout,
    pub(super) display: wgpu::Buffer,
    pub(super) internal: wgpu::Buffer,
    pub(super) binds: Option<[wgpu::BindGroup; 2]>,
    pub(super) strokes: Set,
    pub(super) statuses: Set,
    pub(super) contours: Vec<OutlineMesh>,
}

pub(super) fn silhouette(
    model: &[[f64; 4]; 3],
    cam: &deep_canvas_scene3d::scene::Camera,
) -> Vec<[[f64; 3]; 2]> {
    let col = |c: usize| [model[0][c], model[1][c], model[2][c]];
    let at = |l: [f64; 3]| {
        let mut p = [0.0; 3];
        for (r, v) in p.iter_mut().enumerate() {
            *v = model[r][0] * l[0] + model[r][1] * l[1] + model[r][2] * l[2] + model[r][3];
        }
        p
    };
    let cross = |a: [f64; 3], b: [f64; 3]| {
        [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0],
        ]
    };
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let det = dot(col(0), cross(col(1), col(2)));
    let facing = |axis: usize, t: usize| {
        let n = cross(col((axis + 1) % 3), col((axis + 2) % 3));
        let sign = if t == 1 { 1.0 } else { -1.0 } * det.signum();
        let mut centre = [0.0; 3];
        centre[axis] = t as f64 - 0.5;
        let toward = if cam.perspective {
            let c = at(centre);
            [cam.eye[0] - c[0], cam.eye[1] - c[1], cam.eye[2] - c[2]]
        } else {
            [-cam.forward[0], -cam.forward[1], -cam.forward[2]]
        };
        dot(n, toward) * sign > 0.0
    };
    let mut out = Vec::new();
    for axis in 0..3 {
        let (b, c) = ((axis + 1) % 3, (axis + 2) % 3);
        for tb in 0..2 {
            for tc in 0..2 {
                if facing(b, tb) == facing(c, tc) {
                    continue;
                }
                let mut p = [0.0; 3];
                p[b] = tb as f64 - 0.5;
                p[c] = tc as f64 - 0.5;
                p[axis] = -0.5;
                let start = at(p);
                p[axis] = 0.5;
                out.push([start, at(p)]);
            }
        }
    }
    out
}

pub(super) fn inside([a, b, c]: &[[f64; 2]; 3], q: [f64; 2]) -> bool {
    let side =
        |p: [f64; 2], r: [f64; 2]| (r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0]);
    let (x, y, z) = (side(*a, *b), side(*b, *c), side(*c, *a));
    (x >= 0.0 && y >= 0.0 && z >= 0.0) || (x <= 0.0 && y <= 0.0 && z <= 0.0)
}

#[derive(Default)]
pub(super) struct Cover {
    min: [f64; 2],
    max: [f64; 2],
    cell: f64,
    side: usize,
    cells: Vec<Vec<u32>>,
    everywhere: Vec<u32>,
}

impl Cover {
    #[cfg(test)]
    pub(super) fn of(flat: &[[[f64; 2]; 3]]) -> Cover {
        let mut grid = Self::default();
        grid.refit(flat);
        grid
    }

    pub(super) fn refit(&mut self, flat: &[[[f64; 2]; 3]]) {
        let bounds = |t: &[[f64; 2]; 3]| {
            let lo = [0, 1].map(|k| t.iter().map(|p| p[k]).fold(f64::INFINITY, f64::min));
            let hi = [0, 1].map(|k| t.iter().map(|p| p[k]).fold(f64::NEG_INFINITY, f64::max));
            (lo, hi)
        };
        let finite = |(lo, hi): &([f64; 2], [f64; 2])| lo.iter().chain(hi).all(|v| v.is_finite());
        let (mut min, mut max) = ([f64::INFINITY; 2], [f64::NEG_INFINITY; 2]);
        for (lo, hi) in flat.iter().map(bounds).filter(finite) {
            for k in 0..2 {
                min[k] = min[k].min(lo[k]);
                max[k] = max[k].max(hi[k]);
            }
        }
        let side = ((flat.len() as f64).sqrt().ceil() as usize).clamp(1, 256);
        let reach = (max[0] - min[0]).max(max[1] - min[1]);
        let cell = if reach.is_finite() && reach > 0.0 {
            reach / side as f64
        } else {
            1.0
        };
        self.min = min;
        self.max = max;
        self.cell = cell;
        self.side = side;
        let count = side * side;
        if self.cells.len() < count {
            self.cells.resize_with(count, Vec::new);
        }
        self.cells[..count].iter_mut().for_each(Vec::clear);
        self.everywhere.clear();
        for (i, t) in flat.iter().enumerate() {
            let b = bounds(t);
            let (lo, hi) = (self.at(b.0), self.at(b.1));
            let span = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1);
            if !finite(&b) || span > side * side / 4 + 1 {
                self.everywhere.push(i as u32);
                continue;
            }
            for y in lo[1]..=hi[1] {
                for x in lo[0]..=hi[0] {
                    self.cells[y * side + x].push(i as u32);
                }
            }
        }
    }

    fn at(&self, q: [f64; 2]) -> [usize; 2] {
        let k = |k: usize| ((q[k] - self.min[k]) / self.cell).floor().max(0.0) as usize;
        [k(0).min(self.side - 1), k(1).min(self.side - 1)]
    }

    pub(super) fn near(&self, q: [f64; 2]) -> impl Iterator<Item = u32> + '_ {
        let within = (0..2).all(|k| q[k] >= self.min[k] && q[k] <= self.max[k]);
        let [x, y] = self.at(q);
        let cell = within.then(|| &self.cells[y * self.side + x]);
        cell.into_iter().flatten().chain(&self.everywhere).copied()
    }
}

impl Outlines {
    pub(super) fn trace(&mut self, scene: &Scene, held: &[Seen], planted: Planted) {
        let own = scene.layers.iter().map(|l| (&scene.camera, l, false));
        let held = held.iter().map(|s| (&s.camera, &s.layer, true));
        let drawn = own.chain(held);
        let solids = drawn.flat_map(|(cam, l, held)| l.solids.iter().map(move |s| (cam, s, held)));
        let mut slot = 0;
        let mut grid = Cover::default();
        for (cam, s, held) in solids {
            let Some(stroke) = s.stroke.filter(|_| cam.draws(&s.id)) else {
                continue;
            };
            let untested = held || stroke.exact && planted.status_without_depth;
            let exact = stroke.exact && !planted.status_before_tone_map;
            let flags =
                OUTLINED | if exact { EXACT } else { 0 } | if untested { UNTESTED } else { 0 };
            let set = if stroke.exact {
                &mut self.statuses
            } else {
                &mut self.strokes
            };
            let edges = match &s.mesh {
                Some(m) => {
                    let key = (s.shape, s.model.map(|r| r.map(f64::to_bits)));
                    if slot == self.contours.len() {
                        self.contours.push(OutlineMesh::new(key, m, &s.model));
                    } else if self.contours[slot].key != key || !matches!(s.shape, Shape::Built(_))
                    {
                        self.contours[slot] = OutlineMesh::new(key, m, &s.model);
                    }
                    slot += 1;
                    self.contours[slot - 1].edges(cam, &mut grid)
                }
                None => silhouette(&s.model, cam),
            };
            for ends in edges {
                let [a, b] = match held {
                    true => ends.map(|p| over(&scene.camera, cam, p)),
                    false => ends,
                };
                let record = SegmentRecord {
                    a: v4(a, stroke.width),
                    b: v4(b, stroke.width),
                    color: pack(stroke.color),
                    pick: 0,
                    flags,
                    dash: 0,
                    fade: OPAQUE_ENDS,
                };
                set.push(&s.id, bytemuck::bytes_of(&record));
            }
        }
        self.contours.truncate(slot);
    }
}

fn over(camera: &Camera, held: &Camera, p: [f64; 3]) -> [f64; 3] {
    let from = [0, 1, 2].map(|k| p[k] - camera.eye[k]);
    let along = |a: [f64; 3]| from[0] * a[0] + from[1] * a[1] + from[2] * a[2];
    let wider = held.scale / camera.scale;
    let ahead = along(camera.forward);
    let clear = (2.0 * camera.near / held.near).max(1.0);
    [0, 1, 2].map(|k| {
        let aside = from[k] - camera.forward[k] * ahead;
        camera.eye[k] + (camera.forward[k] * ahead + aside * wider) * clear
    })
}

type PlacedShape = (Shape, [[u64; 4]; 3]);

pub(super) struct OutlineMesh {
    key: PlacedShape,
    world: Vec<[f64; 3]>,
    faces: Vec<[u32; 3]>,
    sides: Vec<([u32; 2], u32)>,
}

#[cfg(test)]
pub(super) fn contour(
    mesh: &deep_canvas_scene3d::geom::Mesh,
    model: &[[f64; 4]; 3],
    cam: &deep_canvas_scene3d::scene::Camera,
) -> Vec<[[f64; 3]; 2]> {
    OutlineMesh::new(
        (Shape::Box, model.map(|r| r.map(f64::to_bits))),
        mesh,
        model,
    )
    .edges(cam, &mut Cover::of(&[]))
}

impl OutlineMesh {
    fn new(
        key: PlacedShape,
        mesh: &deep_canvas_scene3d::geom::Mesh,
        model: &[[f64; 4]; 3],
    ) -> Self {
        let at = |l: [f64; 3]| {
            let mut p = [0.0; 3];
            for (r, v) in p.iter_mut().enumerate() {
                *v = model[r][0] * l[0] + model[r][1] * l[1] + model[r][2] * l[2] + model[r][3];
            }
            p
        };
        let world: Vec<[f64; 3]> = mesh.positions.iter().map(|p| at(*p)).collect();
        let mut weld: BTreeMap<[u64; 3], u32> = BTreeMap::new();
        let ids: Vec<u32> = world
            .iter()
            .enumerate()
            .map(|(i, p)| *weld.entry(p.map(f64::to_bits)).or_insert(i as u32))
            .collect();
        let faces: Vec<_> = mesh
            .indices
            .as_chunks::<3>()
            .0
            .iter()
            .map(|t| t.map(|i| ids[i as usize]))
            .collect();
        let mut sides = Vec::with_capacity(mesh.indices.len());
        for (i, &[a, b, c]) in faces.iter().enumerate() {
            for (x, y) in [(a, b), (b, c), (c, a)] {
                if x != y {
                    sides.push(([x.min(y), x.max(y)], i as u32));
                }
            }
        }
        sides.sort_unstable_by_key(|s| s.0);
        Self {
            key,
            world,
            faces,
            sides,
        }
    }

    fn edges(
        &self,
        cam: &deep_canvas_scene3d::scene::Camera,
        grid: &mut Cover,
    ) -> Vec<[[f64; 3]; 2]> {
        let world = &self.world;
        let sub = |a: [f64; 3], b: [f64; 3]| [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        let fronts: Vec<_> = self
            .faces
            .iter()
            .map(|&[a, b, c]| {
                let [pa, pb, pc] = [a, b, c].map(|i| world[i as usize]);
                let (u, v) = (sub(pb, pa), sub(pc, pa));
                let n = [
                    u[1] * v[2] - u[2] * v[1],
                    u[2] * v[0] - u[0] * v[2],
                    u[0] * v[1] - u[1] * v[0],
                ];
                let toward = if cam.perspective {
                    sub(cam.eye, pa)
                } else {
                    [-cam.forward[0], -cam.forward[1], -cam.forward[2]]
                };
                n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] > 0.0
            })
            .collect();
        let proj = |p: [f64; 3]| {
            let d = sub(p, cam.eye);
            let dot = |a: [f64; 3]| d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
            let k = if cam.perspective {
                cam.scale / dot(cam.forward).max(1e-9)
            } else {
                cam.scale
            };
            [dot(cam.right) * k, dot(cam.up) * k]
        };
        let points: Vec<_> = world.iter().copied().map(proj).collect();
        let flat: Vec<_> = self
            .faces
            .iter()
            .map(|t| t.map(|i| points[i as usize]))
            .collect();
        grid.refit(&flat);
        let covered = |q: [f64; 2]| grid.near(q).any(|t| inside(&flat[t as usize], q));
        let outer = |[pa, pb]: [[f64; 2]; 2]| {
            let (dx, dy) = (pb[0] - pa[0], pb[1] - pa[1]);
            let len = (dx * dx + dy * dy).sqrt();
            if len < 1e-9 {
                return false;
            }
            let n = [-dy / len * 1.5, dx / len * 1.5];
            [0.125, 0.375, 0.625, 0.875].iter().any(|s| {
                let m = [pa[0] + dx * s, pa[1] + dy * s];
                !covered([m[0] + n[0], m[1] + n[1]]) || !covered([m[0] - n[0], m[1] - n[1]])
            })
        };
        self.sides
            .chunk_by(|a, b| a.0 == b.0)
            .filter_map(|group| {
                let (pair, face) = group[0];
                let one = fronts[face as usize];
                let boundary = if group.len() == 1 {
                    one
                } else {
                    group[1..].iter().any(|&(_, f)| fronts[f as usize] != one)
                };
                (boundary && outer(pair.map(|i| points[i as usize])))
                    .then(|| pair.map(|i| world[i as usize]))
            })
            .collect()
    }
}

impl Renderer {
    pub(super) fn prepare_outlines(&mut self, device: &Device, scene: &Scene) {
        let o = &mut self.outlines;
        o.strokes.begin();
        o.statuses.begin();
        o.trace(scene, &self.in_hand.seen, self.planted);
        let (mut next, mut written) = (self.next_generation, 0);
        o.strokes.finish(device, &mut next, &mut written);
        o.statuses.finish(device, &mut next, &mut written);
        self.next_generation = next;
    }

    pub fn outline_draw(&self, early: bool) -> Option<OutlineDraw> {
        let o = &self.outlines;
        let t = self.targets.as_ref()?;
        let binds = o.binds.as_ref()?;
        let upscaled = self.internal() != self.size && self.upscale.is_some();
        let below = upscaled || self.history;
        let p = self.planted;
        let strokes_early =
            upscaled && p.outlines_before_upscale || self.history && p.outlines_in_history;
        let statuses_early = upscaled && p.status_before_upscale;
        let mut sets = Vec::new();
        let mut statuses = Vec::new();
        let take = |set: &Set, into: &mut Vec<(wgpu::Buffer, u32)>| {
            if let (Some(b), true) = (&set.buffer, set.len() > 0) {
                into.push((b.clone(), set.len()));
            }
        };
        if early {
            if strokes_early {
                take(&o.strokes, &mut sets);
            }
            if statuses_early {
                take(&o.statuses, &mut sets);
            }
        } else {
            if !strokes_early {
                take(&o.strokes, &mut sets);
            }
            if below {
                for id in &self.order {
                    if let Some(batch) = self.batches.get(id) {
                        take(&batch.lines, &mut sets);
                    }
                }
            }
            if !statuses_early {
                take(&o.statuses, &mut statuses);
            }
        }
        if sets.is_empty() && statuses.is_empty() {
            return None;
        }
        Some(OutlineDraw {
            pipeline: (*self.outlines.pipeline).clone(),
            output: t.output_bind.clone(),
            frame: binds[usize::from(early)].clone(),
            atlas: None,
            sets,
            statuses,
        })
    }

    pub(crate) fn tests_display_depth(&self) -> bool {
        self.outline_draw(false).is_some()
            || (self.order.iter())
                .filter_map(|id| self.batches.get(id))
                .any(|b| b.labels_on_screen)
    }

    pub fn label_draw(&self) -> Option<OutlineDraw> {
        if self.planted.labels_before_upscale {
            return None;
        }
        let t = self.targets.as_ref()?;
        let binds = self.outlines.binds.as_ref()?;
        let sets: Vec<(wgpu::Buffer, u32)> = self
            .order
            .iter()
            .filter_map(|id| {
                let set = &self.batches.get(id)?.labels;
                Some((set.buffer.clone()?, set.len())).filter(|(_, n)| *n > 0)
            })
            .collect();
        if sets.is_empty() {
            return None;
        }
        Some(OutlineDraw {
            pipeline: (*self.outlines.labels).clone(),
            output: t.output_bind.clone(),
            frame: binds[0].clone(),
            atlas: Some(self.atlas.as_ref()?.bind.clone()),
            sets,
            statuses: Vec::new(),
        })
    }
}
