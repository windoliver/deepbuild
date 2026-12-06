use super::*;
use deep_gpu::counted::CountedView as _;

pub(super) fn run(
    device: &Device,
    op: &Value,
    src: &str,
    size: [u32; 2],
    out: &str,
) -> Result<Value, String> {
    let t = 1.375;
    let module = deep_canvas_effects::source::as_written(op, src, size, t)?;
    let d = &device.device;
    let scope = deep_gpu::device::push_scope(d, wgpu::ErrorFilter::Validation);
    let shader = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("as written"),
        source: wgpu::ShaderSource::Wgsl(module.into()),
    });
    let format = wgpu::TextureFormat::Rgba32Float;
    let pipeline = d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("as written"),
        layout: None,
        vertex: wgpu::VertexState {
            module: &shader,
            entry_point: Some("vs_as_written"),
            compilation_options: Default::default(),
            buffers: &[],
        },
        fragment: Some(wgpu::FragmentState {
            module: &shader,
            entry_point: Some("fs_as_written"),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format,
                blend: None,
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        multiview_mask: None,
        cache: None,
    });
    let target = d.create_texture(&wgpu::TextureDescriptor {
        label: Some("as written target"),
        size: wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
    });
    let mut enc = d.create_command_encoder(&Default::default());
    {
        let view = target.counted_view(&Default::default());
        let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("as written"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &view,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        pass.set_pipeline(&pipeline);
        pass.draw(0..3, 0..1);
    }
    device.queue.submit([enc.finish()]);
    let _ = deep_gpu::wait::poll(d, "effects::as_written");
    if let Some(e) = pollster_block(scope.pop()) {
        return Err(e.to_string());
    }
    let raw = reference::read(device, &target, wgpu::TextureAspect::All, 16);
    let sha = write_named(out, &raw, "f32").map_err(|e| e.to_string())?;
    Ok(json!({"size": size, "gpu": sha}))
}
