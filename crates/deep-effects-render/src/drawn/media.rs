use deep_canvas_drawn::medium::{Kind, Medium};
use deep_gpu::device::Device;

use super::{bytes, encoded, Drawn, Page, WORDS};

pub struct Laid<'a> {
    pub medium: &'a Medium,
    pub cover: &'a wgpu::TextureView,
    pub soft: Option<&'a wgpu::TextureView>,
    pub resist: Option<&'a wgpu::TextureView>,
    pub rect: [u32; 4],
}

pub fn reads_past(m: &Medium) -> u32 {
    let reach = match &m.kind {
        Kind::Ink(i) => i.spread.max(4.0),
        Kind::Wash(w) => w.bleed.max(0.0),
        _ => return 0,
    };
    (reach.ceil() as u32).saturating_add(1)
}

impl Drawn {
    pub fn media(
        &mut self,
        device: &Device,
        encoder: &mut wgpu::CommandEncoder,
        page: &Page,
        laid: &[Laid<'_>],
        linear: bool,
        into: &wgpu::TextureView,
    ) {
        let d = &device.device;
        let flags = Self::tooth_flag(page) | if linear { 4 } else { 0 };
        let tile = self.tile_or_grain(device, page);
        let align = d.limits().min_uniform_buffer_offset_alignment as usize;
        let stride = (WORDS * 16).next_multiple_of(align);
        let mut contents = Vec::with_capacity(stride * laid.len());
        for l in laid {
            contents.extend(bytes(&self.medium_words(page, l.medium, flags)));
            contents.resize(contents.len().next_multiple_of(stride), 0);
        }
        let uniform = d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("drawn"),
            contents: &contents,
            usage: wgpu::BufferUsages::UNIFORM,
        });
        let group = |(i, l): (usize, &Laid<'_>)| {
            let words = wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                buffer: &uniform,
                offset: (i * stride) as u64,
                size: wgpu::BufferSize::new((WORDS * 16) as u64),
            });
            let views = [
                l.cover,
                l.soft.unwrap_or(&self.grain),
                l.resist.unwrap_or(&self.empty),
            ];
            (self.group(d, words, &tile, views), l.rect)
        };
        let groups: Vec<_> = laid.iter().enumerate().map(group).collect();
        encoded(encoder, &self.medium, &groups, into);
    }
}
