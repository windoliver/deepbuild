use bytemuck::{Pod, Zeroable};
use deep_gpu::counted::CountedView as _;

pub const PASS: &str = "scene3d.probe_trace";
pub(crate) const PROBING_AT: u32 = 22;
// wide-target: the pass is copied back over the grids' texture and passes their visibility distances through, up to
// bake.rs's OPEN, 1e4 m, where a half float steps by 8 m
pub(crate) const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;

deep_gpu::paired! { probing_layout: "rays/light.wgsl", Probing;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
pub(crate) struct Probing {
    grid: [u32; 4],
}
}

pub(crate) fn steps(traced: &[(u32, String, u32, u32)]) -> Vec<Probing> {
    traced
        .iter()
        .flat_map(|&(slot, _, rays, bounces)| {
            (1..=bounces.clamp(1, 2)).map(move |b| Probing {
                grid: [slot, rays.max(1), b, 0],
            })
        })
        .collect()
}

pub(crate) fn uniform(d: &deep_gpu::counted::Wgpu, p: &Probing) -> wgpu::Buffer {
    d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some(PASS),
        contents: bytemuck::bytes_of(p),
        usage: wgpu::BufferUsages::UNIFORM,
    })
}

pub(crate) fn scratch(d: &deep_gpu::counted::Wgpu, cells: &wgpu::Texture) -> wgpu::Texture {
    let s = cells.size();
    crate::texture2d(
        d,
        PASS,
        [s.width, s.height],
        FORMAT,
        wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
    )
}

#[derive(Clone)]
pub(crate) struct Trace {
    pub(crate) pipeline: wgpu::RenderPipeline,
    pub(crate) groups: Vec<wgpu::BindGroup>,
    pub(crate) hits: Option<wgpu::BindGroup>,
    pub(crate) scratch: wgpu::Texture,
    pub(crate) cells: wgpu::Texture,
}

impl Trace {
    pub(crate) fn record(
        &self,
        profiler: &Option<crate::Profiler>,
        encoder: &mut wgpu::CommandEncoder,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
    ) {
        let view = self.scratch.counted_view(&Default::default());
        let last = self.groups.len().saturating_sub(1);
        crate::timed(profiler, PASS, encoder, |encoder, timestamps| {
            for (i, group) in self.groups.iter().enumerate() {
                let timestamp_writes =
                    timestamps
                        .as_ref()
                        .map(|t| wgpu::RenderPassTimestampWrites {
                            query_set: t.query_set,
                            beginning_of_pass_write_index: t
                                .beginning_of_pass_write_index
                                .filter(|_| i == 0),
                            end_of_pass_write_index: t
                                .end_of_pass_write_index
                                .filter(|_| i == last),
                        });
                {
                    let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                        label: Some(PASS),
                        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                            view: &view,
                            resolve_target: None,
                            depth_slice: None,
                            ops: wgpu::Operations {
                                load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                                store: wgpu::StoreOp::Store,
                            },
                        })],
                        timestamp_writes,
                        ..Default::default()
                    });
                    pass.set_pipeline(&self.pipeline);
                    pass.set_bind_group(0, frame, &[]);
                    pass.set_bind_group(1, lights, &[]);
                    pass.set_bind_group(2, group, &[]);
                    if let Some(hits) = &self.hits {
                        pass.set_bind_group(3, hits, &[]);
                    }
                    pass.draw(0..3, 0..1);
                }
                encoder.copy_texture_to_texture(
                    self.scratch.as_image_copy(),
                    self.cells.as_image_copy(),
                    self.scratch.size(),
                );
            }
        });
    }
}
