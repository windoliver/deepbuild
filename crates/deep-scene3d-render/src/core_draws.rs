use bytemuck::Zeroable as _;
use deep_canvas_scene3d::scene::Solid;
use deep_gpu::device::Device;

use crate::{motion, rect, solid_record, targets, Renderer, SolidRecord};

#[allow(clippy::type_complexity)]
pub(crate) struct CoreDraws {
    velocity: Option<(motion::TargetFrame, wgpu::TextureView)>,
    emission: Option<(targets::EmissionFrame, wgpu::TextureView)>,
    normal: Option<(targets::NormalFrame, wgpu::TextureView)>,
    depth: wgpu::TextureView,
    places: Vec<rect::Place>,
}

impl CoreDraws {
    pub(crate) fn record(&self, encoder: &mut wgpu::CommandEncoder) {
        if let Some((f, view)) = &self.velocity {
            f.record(encoder, view, &self.depth);
        }
        if let Some((f, view)) = &self.emission {
            f.record(encoder, view, &self.depth);
        }
        if let Some((f, view)) = &self.normal {
            f.record(encoder, view, &self.depth, None);
        }
        for p in &self.places {
            p.record(encoder);
        }
    }
}

impl Renderer {
    pub(crate) fn normals_of<'s>(
        &mut self,
        device: &Device,
        solids: impl Iterator<Item = &'s Solid>,
        [frame, lights]: [wgpu::BindGroup; 2],
        held: bool,
    ) -> Option<targets::NormalFrame> {
        self.core.normal.as_ref()?;
        let depth = self.targets.as_ref()?.drawn.core_depth().clone();
        let skip = self.planted.instances_skip_normal;
        let winding = !self.planted.winding_ignores_determinant;
        let (mut records, mut draws) = (Vec::new(), Vec::new());
        for s in solids {
            let Some(mesh) = self.meshes.peek(&s.shape) else {
                continue;
            };
            if s.alpha < 1.0 || skip && s.id.contains('#') {
                continue;
            }
            let pick = self.picks.get(&s.id).copied().unwrap_or(0);
            records.push(solid_record(s, pick, 0, winding, false, 0));
            draws.push((mesh.vertices.clone(), mesh.indices.clone(), mesh.count));
        }
        if records.is_empty() {
            records.push(SolidRecord::zeroed());
        }
        let instances = deep_gpu::alloc::outside(|| {
            let buffer = device.device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("scene3d.normal instances"),
                size: std::mem::size_of_val(records.as_slice()) as u64,
                usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            device
                .queue
                .write_buffer(&buffer, 0, bytemuck::cast_slice(&records));
            buffer
        });
        let (module, groups) = (&self.scene_module, &self.row_groups);
        Some(targets::NormalFrame {
            pipe: self.core.normal_pipe(device, module, groups, held),
            binds: [
                frame,
                lights,
                self.core.shown_bind(&device.device, groups, &depth),
                self.maps.by_index(0).clone(),
            ],
            instances,
            draws,
        })
    }

    pub(crate) fn core_draws(&self) -> Option<CoreDraws> {
        let t = self.targets.as_ref()?;
        let [velocity, emission, normal] = self.core.drawn();
        let velocity = self.velocity_frame.clone().zip(velocity);
        let emission = self.emission_frame.clone().zip(emission);
        let normal = self.normal_frame.clone().zip(normal);
        let places = t.drawn.at.map_or(Vec::new(), |at| self.core.places(at));
        (velocity.is_some() || emission.is_some() || normal.is_some()).then(|| CoreDraws {
            velocity,
            emission,
            normal,
            depth: t.drawn.core_depth().clone(),
            places,
        })
    }
}
