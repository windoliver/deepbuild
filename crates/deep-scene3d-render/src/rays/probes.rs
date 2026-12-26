use bytemuck::{Pod, Zeroable};
use deep_gpu::counted::CountedView as _;

pub const PASS: &str = "scene3d.probe_trace";
pub(crate) const PROBING_AT: u32 = 22;
pub(crate) const OUT_AT: u32 = 25;
// wide-target: the pass is copied back over the grids' texture and passes their visibility distances through, up to
// bake.rs's OPEN, 1e4 m, where a half float steps by 8 m
pub(crate) const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;
pub(crate) const DRAWN: wgpu::TextureFormat = wgpu::TextureFormat::R8Unorm;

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

const PART_ROWS: u32 = 96;

pub(crate) fn own_entries() -> [wgpu::BindGroupLayoutEntry; 2] {
    let read = wgpu::BindingType::Texture {
        sample_type: wgpu::TextureSampleType::Float { filterable: false },
        view_dimension: wgpu::TextureViewDimension::D2,
        multisampled: false,
    };
    let written = wgpu::BindingType::StorageTexture {
        access: wgpu::StorageTextureAccess::WriteOnly,
        format: FORMAT,
        view_dimension: wgpu::TextureViewDimension::D2,
    };
    [(OUT_AT, written), (OUT_AT + 1, read)].map(|(binding, ty)| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty,
        count: None,
    })
}

#[derive(Clone)]
pub(crate) struct Scratch {
    pub(crate) sums: wgpu::Texture,
    pub(crate) parts: wgpu::Texture,
    drawn: wgpu::TextureView,
}

pub(crate) fn scratch(d: &deep_gpu::counted::Wgpu, cells: &wgpu::Texture) -> Scratch {
    let [width, rows] = [cells.width(), cells.height()];
    let made = |rows, format, usage| crate::texture2d(d, PASS, [width, rows], format, usage);
    let kept = wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::TEXTURE_BINDING;
    let copied = wgpu::TextureUsages::COPY_SRC | wgpu::TextureUsages::COPY_DST;
    let most = rows.max(PART_ROWS);
    Scratch {
        sums: made(rows, FORMAT, kept | copied),
        parts: made(most, FORMAT, kept),
        drawn: made(most, DRAWN, wgpu::TextureUsages::RENDER_ATTACHMENT)
            .counted_view(&Default::default()),
    }
}

#[derive(Clone)]
pub(crate) struct Trace {
    pub(crate) pipelines: [wgpu::RenderPipeline; 2],
    pub(crate) groups: Vec<[wgpu::BindGroup; 2]>,
    pub(crate) hits: Option<wgpu::BindGroup>,
    pub(crate) scratch: Scratch,
    pub(crate) cells: wgpu::Texture,
}

impl Trace {
    pub(crate) fn record(
        &self,
        clock: &mut dyn crate::Clock,
        encoder: &mut wgpu::CommandEncoder,
        frame: &wgpu::BindGroup,
        lights: &wgpu::BindGroup,
    ) {
        let last = self.groups.len().saturating_sub(1);
        let copy = |encoder: &mut wgpu::CommandEncoder,
                    from: &wgpu::Texture,
                    to: &wgpu::Texture| {
            encoder.copy_texture_to_texture(from.as_image_copy(), to.as_image_copy(), from.size());
        };
        clock.timed(PASS, encoder, &mut |encoder, timestamps| {
            for (i, groups) in self.groups.iter().enumerate() {
                copy(encoder, &self.cells, &self.scratch.sums);
                for (k, group) in groups.iter().enumerate() {
                    let timestamp_writes = timestamps
                        .as_ref()
                        .map(|t| wgpu::RenderPassTimestampWrites {
                            query_set: t.query_set,
                            beginning_of_pass_write_index: t
                                .beginning_of_pass_write_index
                                .filter(|_| (i, k) == (0, 0)),
                            end_of_pass_write_index: t
                                .end_of_pass_write_index
                                .filter(|_| (i, k) == (last, 1)),
                        })
                        .filter(|_| (i, k) == (0, 0) || (i, k) == (last, 1));
                    let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                        label: Some(PASS),
                        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                            view: &self.scratch.drawn,
                            resolve_target: None,
                            depth_slice: None,
                            ops: wgpu::Operations {
                                load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                                store: wgpu::StoreOp::Discard,
                            },
                        })],
                        timestamp_writes,
                        ..Default::default()
                    });
                    pass.set_pipeline(&self.pipelines[k]);
                    pass.set_bind_group(0, frame, &[]);
                    pass.set_bind_group(1, lights, &[]);
                    pass.set_bind_group(2, group, &[]);
                    if let Some(hits) = &self.hits {
                        pass.set_bind_group(3, hits, &[]);
                    }
                    pass.draw(0..3, 0..1);
                }
                copy(encoder, &self.scratch.sums, &self.cells);
            }
        });
    }
}
