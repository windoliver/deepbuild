use deep_canvas_scene3d::label::{PAGE, PAGES};
use deep_canvas_scene3d::scene::Scene;
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use crate::{bind_group, write_texture, PassSet, Renderer};

const FEWEST_PAGES: usize = 2;

pub(crate) fn pages(scene: &Scene, recorded: PassSet) -> usize {
    match recorded.has(PassSet::READ_BACK) {
        true => PAGES,
        false => scene.pages.len().clamp(FEWEST_PAGES, PAGES),
    }
}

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
        pages: usize,
    ) -> AtlasTexture {
        let texture = d.create_texture(&wgpu::TextureDescriptor {
            label: Some("scene3d glyph atlas"),
            size: wgpu::Extent3d {
                width: PAGE,
                height: PAGE,
                depth_or_array_layers: pages as u32,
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
            generations: vec![None; pages],
        }
    }
}

impl Renderer {
    pub(crate) fn upload_pages(&mut self, device: &Device, scene: &Scene) {
        if (scene.layers.iter().chain(self.in_hand.layers())).all(|l| l.labels.is_empty()) {
            self.atlas = None;
            return;
        }
        let pages = pages(scene, self.recorded);
        if (self.atlas.as_ref()).is_some_and(|a| a.generations.len() < pages) {
            self.atlas = None;
            self.forget_encodings();
        }
        let (layout, sampler) = &self.mask;
        let atlas = self
            .atlas
            .get_or_insert_with(|| AtlasTexture::new(&device.device, layout, sampler, pages));
        for (i, page) in scene.pages.iter().enumerate().take(PAGES) {
            if atlas.generations[i] == Some(page.generation) {
                continue;
            }
            write_texture(
                &device.queue,
                &atlas.texture,
                i as u32,
                &page.bytes,
                PAGE,
                [PAGE, PAGE],
            );
            atlas.generations[i] = Some(page.generation);
        }
    }
}
