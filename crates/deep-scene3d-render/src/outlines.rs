use deep_canvas_scene3d::scene::Scene;
use deep_gpu::degradations::Pipelined as _;
use deep_gpu::device::Device;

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

pub(super) fn contour(
    mesh: &deep_canvas_scene3d::geom::Mesh,
    model: &[[f64; 4]; 3],
    cam: &deep_canvas_scene3d::scene::Camera,
) -> Vec<[[f64; 3]; 2]> {
    use std::collections::BTreeMap;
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
    let sub = |a: [f64; 3], b: [f64; 3]| [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    let mut faces_by_edge: BTreeMap<(u32, u32), Vec<bool>> = BTreeMap::new();
    for t in mesh.indices.as_chunks::<3>().0 {
        let [a, b, c] = t.map(|i| ids[i as usize]);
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
        let front = n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] > 0.0;
        for (x, y) in [(a, b), (b, c), (c, a)] {
            if x != y {
                faces_by_edge
                    .entry((x.min(y), x.max(y)))
                    .or_default()
                    .push(front);
            }
        }
    }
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
    let flat: Vec<[[f64; 2]; 3]> = mesh
        .indices
        .as_chunks::<3>()
        .0
        .iter()
        .map(|t| t.map(|i| proj(world[ids[i as usize] as usize])))
        .collect();
    let covered = |q: [f64; 2]| {
        flat.iter().any(|[a, b, c]| {
            let side = |p: [f64; 2], r: [f64; 2]| {
                (r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])
            };
            let (x, y, z) = (side(*a, *b), side(*b, *c), side(*c, *a));
            (x >= 0.0 && y >= 0.0 && z >= 0.0) || (x <= 0.0 && y <= 0.0 && z <= 0.0)
        })
    };
    let outer = |a: [f64; 3], b: [f64; 3]| {
        let (pa, pb) = (proj(a), proj(b));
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
    faces_by_edge
        .into_iter()
        .filter(|(_, f)| match f.as_slice() {
            [one] => *one,
            many => many.iter().any(|x| *x) && many.iter().any(|x| !*x),
        })
        .map(|((a, b), _)| [world[a as usize], world[b as usize]])
        .filter(|[a, b]| outer(*a, *b))
        .collect()
}

impl Renderer {
    pub(super) fn prepare_outlines(&mut self, device: &Device, scene: &Scene) {
        let cam = &scene.camera;
        let o = &mut self.outlines;
        o.strokes.begin();
        o.statuses.begin();
        for s in scene.layers.iter().flat_map(|l| &l.solids) {
            let Some(stroke) = s.stroke else { continue };
            let untested = stroke.exact && self.planted.status_without_depth;
            let exact = stroke.exact && !self.planted.status_before_tone_map;
            let flags =
                OUTLINED | if exact { EXACT } else { 0 } | if untested { UNTESTED } else { 0 };
            let set = if stroke.exact {
                &mut o.statuses
            } else {
                &mut o.strokes
            };
            let edges = match &s.mesh {
                Some(m) => contour(m, &s.model, cam),
                None => silhouette(&s.model, cam),
            };
            for [a, b] in edges {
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
