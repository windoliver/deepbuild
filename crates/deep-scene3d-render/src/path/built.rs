use super::media::Media;
use super::Mat;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct Parts {
    stacks: bool,
    media: bool,
}

impl Parts {
    pub(super) fn of(mats: &[Mat], media: &Media) -> Parts {
        Parts {
            stacks: mats.iter().any(|m| m.info[1] > 0),
            media: media.count() > 0,
        }
    }

    pub(super) fn and(self, more: Parts) -> Parts {
        Parts {
            stacks: self.stacks || more.stacks,
            media: self.media || more.media,
        }
    }

    pub(super) fn constants(self) -> [(&'static str, f64); 2] {
        let on = |part: bool| f64::from(u8::from(part));
        [("STACKS", on(self.stacks)), ("MEDIA", on(self.media))]
    }
}

pub(super) struct Built {
    pub(super) layout: wgpu::BindGroupLayout,
    pub(super) path: wgpu::ComputePipeline,
    pub(super) cells: wgpu::ComputePipeline,
    pub(super) cdf: wgpu::ComputePipeline,
    pub(super) ids: wgpu::ComputePipeline,
    pub(super) resolve: wgpu::RenderPipeline,
    pub(super) resolve_format: wgpu::TextureFormat,
    pub(super) parts: Parts,
}
