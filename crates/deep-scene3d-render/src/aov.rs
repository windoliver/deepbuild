use deep_gpu::counted::{CountedView as _, Wgpu};
use deep_gpu::device::Device;

use crate::forward_draw::nearest;
use crate::readback::read_texture;
use crate::{bind_group, extent, mesh_buffers, specialized, target, Renderer};
use crate::{CULL_SHIFT, DEPTH, MAPS_INDEX};

const PASS: &str = "scene3d.aov";
const TEXEL: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float; // wide-target: a half float rounds a value near 1 by up to 2.4e-4, a quarter of the 1e-3 the two renderers may differ by (#4010)
const TEXEL_BYTES: u32 = 16;

pub(crate) type Texel = [[f32; 4]; 3];

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Aov {
    pub base_color: Vec<[f32; 4]>,
    pub roughness: Vec<[f32; 4]>,
    pub normal: Vec<[f32; 4]>,
    pub slab_mask: Vec<[f32; 4]>,
}

impl Aov {
    pub(crate) fn blank(pixels: usize) -> Aov {
        let blank = vec![[0.0; 4]; pixels];
        Aov {
            base_color: blank.clone(),
            roughness: blank.clone(),
            normal: blank.clone(),
            slab_mask: blank,
        }
    }

    pub(crate) fn keep(&mut self, at: usize, [base, normal, slab_mask]: Texel) {
        let [r, g, b, rough] = base;
        let drawn = normal[3];
        self.base_color[at] = [r, g, b, drawn];
        self.roughness[at] = [rough, 0.0, 0.0, drawn];
        self.normal[at] = normal;
        self.slab_mask[at] = slab_mask;
    }

    pub fn targets(&self) -> [(&'static str, &[u8]); 4] {
        [
            ("base_color", bytemuck::cast_slice(&self.base_color)),
            ("roughness", bytemuck::cast_slice(&self.roughness)),
            ("normal", bytemuck::cast_slice(&self.normal)),
            ("slab_mask", bytemuck::cast_slice(&self.slab_mask)),
        ]
    }
}

pub(crate) fn pipeline(
    d: &Wgpu,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    forward_z: bool,
    cull: Option<wgpu::Face>,
    entry: &str,
) -> wgpu::RenderPipeline {
    let targets = [(); 3].map(|()| target(TEXEL, None));
    specialized(
        d,
        1,
        PASS,
        Some(layout),
        module,
        ("mesh_vs", &mesh_buffers()),
        Some((entry, &targets)),
        Some(nearest(forward_z)),
        cull,
        &[("AOV", 1.0)],
    )
}

impl Renderer {
    pub fn read_aov(&self, device: &Device) -> Option<Aov> {
        let d = &device.device;
        let forward_z = self.planted.forward_z;
        let made = |format, usage| {
            d.create_texture(&wgpu::TextureDescriptor {
                label: Some(PASS),
                size: extent(self.size),
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT | usage,
                view_formats: &[],
            })
        };
        let texels = [(); 3].map(|()| made(TEXEL, wgpu::TextureUsages::COPY_SRC));
        let views = (texels.each_ref()).map(|t| t.counted_view(&Default::default()));
        let depth = made(DEPTH, wgpu::TextureUsages::empty()).counted_view(&Default::default());
        let colors = (views.each_ref()).map(|view| {
            Some(wgpu::RenderPassColorAttachment {
                view,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })
        });
        let frame = bind_group(
            d,
            PASS,
            &self.frame_layout,
            [self.outlines.display.as_entire_binding()],
        );
        let mut encoder = d.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(PASS),
                color_attachments: &colors,
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &depth,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(if forward_z { 1.0 } else { 0.0 }),
                        store: wgpu::StoreOp::Discard,
                    }),
                    stencil_ops: None,
                }),
                ..Default::default()
            });
            pass.set_bind_group(0, &frame, &[]);
            pass.set_bind_group(1, &self.lights_bind, &[]);
            pass.set_bind_group(2, self.ao.shade(), &[]);
            let sets = self.order.iter().flat_map(|id| &self.batches[id].solids);
            for ((shape, maps, op, _), set) in sets {
                let (Some(rows), Some(mesh)) = (&set.buffer, self.meshes.peek(shape)) else {
                    continue;
                };
                let index = *maps & MAPS_INDEX;
                match (self.materials.get(op), self.op_binds.get(&(*op, index))) {
                    (Some(Ok(m)), Some(g)) => {
                        pass.set_pipeline(&m.aov(d, forward_z));
                        pass.set_bind_group(3, g, &[]);
                    }
                    _ => {
                        let cull = match maps >> CULL_SHIFT {
                            1 => Some(wgpu::Face::Back),
                            2 => Some(wgpu::Face::Front),
                            _ => None,
                        };
                        let (module, layout) = (&self.scene_module, &self.solid_layout);
                        let plain = pipeline(d, module, layout, forward_z, cull, "aov_fs");
                        pass.set_pipeline(&plain);
                        pass.set_bind_group(3, self.maps.by_index(index), &[]);
                    }
                }
                pass.set_vertex_buffer(0, mesh.vertices.slice(..));
                pass.set_vertex_buffer(1, rows.slice(..));
                pass.set_index_buffer(mesh.indices.slice(..), wgpu::IndexFormat::Uint32);
                pass.draw_indexed(0..mesh.count, 0, 0..set.len());
            }
        }
        device.queue.submit([encoder.finish()]);
        let read = |t| read_texture(device, t, self.size, TEXEL_BYTES);
        let [base, normal, slab_mask] = [read(&texels[0])?, read(&texels[1])?, read(&texels[2])?];
        let mut aov = Aov::blank(base.len() / TEXEL_BYTES as usize);
        let at = |bytes: &[u8], k: usize| -> [f32; 4] {
            let stride = TEXEL_BYTES as usize;
            bytemuck::pod_read_unaligned(&bytes[k * stride..][..stride])
        };
        for k in 0..aov.normal.len() {
            aov.keep(k, [at(&base, k), at(&normal, k), at(&slab_mask, k)]);
        }
        Some(aov)
    }
}
