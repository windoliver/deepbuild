use deep_gpu::counted::Wgpu;
use deep_gpu::side::{later, Lane, Later};

use crate::casters::shadow_pipeline;
use crate::{
    culled, draw_pipeline, instance, mesh_buffers, opaque_pipeline, pipeline, row_buffers, target,
    SegmentRecord, TextRecord, DEPTH, FORMAT, LABEL_PASS, OCCLUDER_PASS, OUTLINE_PASS, SEGMENT,
    SHADOW_PASS, TEXT,
};

pub(crate) type Made = Later<wgpu::RenderPipeline>;

fn by_faces(make: impl Fn(Option<wgpu::Face>) -> wgpu::RenderPipeline + Clone + Lane) -> [Made; 3] {
    let first = later({
        let make = make.clone();
        move || make(None)
    });
    let [back, front] = [wgpu::Face::Back, wgpu::Face::Front].map(|face| {
        let (make, first) = (make.clone(), first.clone());
        later(move || {
            first.wait();
            make(Some(face))
        })
    });
    [first, back, front]
}

pub(crate) fn meshes(
    d: &Wgpu,
    samples: u32,
    linear: wgpu::TextureFormat,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    forward_z: bool,
) -> (Made, [Made; 2]) {
    let (d, module, layout) = (d.clone(), module.clone(), layout.clone());
    let [opaque, back, front] = by_faces(move |cull| {
        let buffers = mesh_buffers();
        opaque_pipeline(
            &d, samples, linear, &module, &layout, forward_z, cull, &buffers, false,
        )
    });
    (opaque, [back, front])
}

pub(crate) struct Rows {
    pub(crate) opaque: Made,
    pub(crate) culled: [Made; 2],
    pub(crate) prepass: [Made; 3],
    pub(crate) shadow: Made,
}

pub(crate) fn rows(
    d: &Wgpu,
    samples: u32,
    linear: wgpu::TextureFormat,
    module: &wgpu::ShaderModule,
    layouts: [&wgpu::PipelineLayout; 2],
    forward_z: bool,
) -> Rows {
    let [layout, shadow_layout] = layouts.map(|l| l.clone());
    let (d, module) = (d.clone(), module.clone());
    let draws = {
        let (d, module, layout) = (d.clone(), module.clone(), layout.clone());
        move |cull| {
            let buffers = row_buffers();
            let (vs, fs) = ("mesh_row_vs", "mesh_fs");
            draw_pipeline(
                &d, samples, linear, &module, &layout, forward_z, cull, vs, fs, &buffers,
            )
        }
    };
    let prepass = {
        let (d, module, layout) = (d.clone(), module.clone(), shadow_layout.clone());
        move |cull| {
            let depth = wgpu::DepthStencilState {
                format: DEPTH,
                depth_write_enabled: Some(true),
                depth_compare: Some(wgpu::CompareFunction::GreaterEqual),
                stencil: Default::default(),
                bias: Default::default(),
            };
            let (stage, buffers) = (Some(("occluder_fs", &[][..])), row_buffers());
            let vertex = ("mesh_row_vs", &buffers[..]);
            culled(
                &d,
                samples,
                OCCLUDER_PASS,
                Some(&layout),
                &module,
                vertex,
                stage,
                Some(depth),
                cull,
            )
        }
    };
    let [opaque, back, front] = by_faces(draws);
    let shadow = later(move || {
        let buffers = row_buffers();
        let vertex = ("mesh_row_vs", &buffers[..]);
        shadow_pipeline(
            &d,
            SHADOW_PASS,
            &shadow_layout,
            &module,
            vertex,
            "shadow_fs",
        )
    });
    Rows {
        opaque,
        culled: [back, front],
        prepass: by_faces(prepass),
        shadow,
    }
}

pub(crate) fn outlines(
    d: &Wgpu,
    module: &wgpu::ShaderModule,
    [output, outline, mask]: [&wgpu::BindGroupLayout; 3],
) -> (Made, Made) {
    let (output, outline, mask) = (output.clone(), outline.clone(), mask.clone());
    let make = |pass: &'static str,
                groups: Vec<wgpu::BindGroupLayout>,
                record: u64,
                attributes: &'static [wgpu::VertexAttribute],
                (vs, fs): (&'static str, &'static str)| {
        let (d, module) = (d.clone(), module.clone());
        later(move || {
            let groups: Vec<_> = groups.iter().map(Some).collect();
            let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some("scene3d"),
                bind_group_layouts: &groups,
                immediate_size: 0,
            });
            let blend = Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING);
            let vertex = (vs, &[Some(instance(record, attributes))][..]);
            let fragment = Some((fs, &[target(FORMAT, blend)][..]));
            pipeline(&d, pass, Some(&layout), &module, vertex, fragment, None)
        })
    };
    let segment = std::mem::size_of::<SegmentRecord>() as u64;
    let text = std::mem::size_of::<TextRecord>() as u64;
    (
        make(
            OUTLINE_PASS,
            vec![output.clone(), outline.clone()],
            segment,
            &SEGMENT,
            ("outline_vs", "outline_fs"),
        ),
        make(
            LABEL_PASS,
            vec![output, outline, mask],
            text,
            &TEXT,
            ("label_vs", "label_fs"),
        ),
    )
}
