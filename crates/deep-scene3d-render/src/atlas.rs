use deep_canvas_scene3d::label::{PAGE, PAGES};
use deep_gpu::counted::CountedView as _;

use crate::bind_group;

pub(crate) struct AtlasTexture {
    pub(crate) texture: wgpu::Texture,
    pub(crate) bind: wgpu::BindGroup,
    pub(crate) generations: Vec<Option<u32>>,
}

impl AtlasTexture {
    pub(crate) fn new(
        d: &deep_gpu::counted::Wgpu,
        layout: &wgpu::BindGroupLayout,
        sampler: &wgpu::Sampler,
    ) -> AtlasTexture {
        let texture = d.create_texture(&wgpu::TextureDescriptor {
            label: Some("scene3d glyph atlas"),
            size: wgpu::Extent3d {
                width: PAGE,
                height: PAGE,
                depth_or_array_layers: PAGES as u32,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::R8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let view = texture.counted_view(&wgpu::TextureViewDescriptor {
            dimension: Some(wgpu::TextureViewDimension::D2Array),
            ..Default::default()
        });
        let bind = bind_group(
            d,
            "scene3d glyph atlas",
            layout,
            [
                wgpu::BindingResource::TextureView(&view),
                wgpu::BindingResource::Sampler(sampler),
            ],
        );
        AtlasTexture {
            texture,
            bind,
            generations: vec![None; PAGES],
        }
    }
}
