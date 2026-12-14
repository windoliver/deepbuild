use crate::{culled, target, DEPTH, IDS_MS, LINEAR};

#[allow(clippy::too_many_arguments)]
pub(crate) fn draw_pipeline(
    d: &deep_gpu::counted::Wgpu,
    samples: u32,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    forward_z: bool,
    cull: Option<wgpu::Face>,
    vs: &str,
    fs: &str,
    buffers: &[Option<wgpu::VertexBufferLayout<'_>>],
) -> wgpu::RenderPipeline {
    let depth = wgpu::DepthStencilState {
        format: DEPTH,
        depth_write_enabled: Some(true),
        depth_compare: Some(if forward_z {
            wgpu::CompareFunction::Less
        } else {
            wgpu::CompareFunction::GreaterEqual
        }),
        stencil: Default::default(),
        bias: Default::default(),
    };
    let targets = [
        target(LINEAR, Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING)),
        target(IDS_MS, None),
    ];
    culled(
        d,
        samples,
        vs,
        Some(layout),
        module,
        (vs, buffers),
        Some((fs, &targets)),
        Some(depth),
        cull,
    )
}
