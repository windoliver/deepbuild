use deep_gpu::device::Device;
use deep_gpu::side::later;

use crate::lanes::Made;
use crate::{
    mesh_buffers, specialized, Planted, Renderer, ADD, CLEAR_NAMES, DEPTH, FADE, GLASS, IDS,
    IDS_MS, PER_PIXEL,
};

const KEPT_BY_CONSTANT: wgpu::BlendState = wgpu::BlendState {
    color: wgpu::BlendComponent {
        src_factor: wgpu::BlendFactor::Constant,
        dst_factor: wgpu::BlendFactor::One,
        operation: wgpu::BlendOperation::Add,
    },
    alpha: wgpu::BlendComponent {
        src_factor: wgpu::BlendFactor::Constant,
        dst_factor: wgpu::BlendFactor::One,
        operation: wgpu::BlendOperation::Add,
    },
};

pub(crate) fn fade_pipelines(
    d: &deep_gpu::counted::Wgpu,
    samples: u32,
    linear: wgpu::TextureFormat,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    forward_z: bool,
    fs: &str,
) -> [wgpu::RenderPipeline; 2] {
    let planted = Planted {
        forward_z,
        ..Planted::default()
    };
    [usize::from(FADE), usize::from(FADE) + 1]
        .map(|k| shaded_clear_pipeline(d, samples, linear, module, layout, &planted, k, false, fs))
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn shaded_clear_pipeline(
    d: &deep_gpu::counted::Wgpu,
    samples: u32,
    linear: wgpu::TextureFormat,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    planted: &Planted,
    kind: usize,
    after_resolve: bool,
    fs: &str,
) -> wgpu::RenderPipeline {
    let (samples, ids) = if after_resolve {
        (1, IDS)
    } else {
        (samples, IDS_MS)
    };
    let add = kind == usize::from(ADD);
    let depth_pass = kind == usize::from(FADE) || kind == usize::from(PER_PIXEL);
    let fade_color = kind == usize::from(FADE) + 1;
    let per_pixel = kind == usize::from(PER_PIXEL);
    let glass = kind == usize::from(GLASS);
    let compare = if fade_color {
        wgpu::CompareFunction::Equal
    } else if add && planted.add_without_depth_test {
        wgpu::CompareFunction::Always
    } else if planted.forward_z {
        wgpu::CompareFunction::Less
    } else {
        wgpu::CompareFunction::GreaterEqual
    };
    let depth = wgpu::DepthStencilState {
        format: DEPTH,
        depth_write_enabled: Some(
            (depth_pass && !per_pixel) || (add && planted.add_writes_depth) || glass,
        ),
        depth_compare: Some(compare),
        stencil: Default::default(),
        bias: Default::default(),
    };
    let blend = if add {
        wgpu::BlendState {
            color: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::One,
                dst_factor: wgpu::BlendFactor::One,
                operation: wgpu::BlendOperation::Add,
            },
            alpha: wgpu::BlendComponent {
                src_factor: wgpu::BlendFactor::Zero,
                dst_factor: wgpu::BlendFactor::One,
                operation: wgpu::BlendOperation::Add,
            },
        }
    } else if depth_pass && !per_pixel {
        KEPT_BY_CONSTANT
    } else {
        wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING
    };
    let targets = [
        Some(wgpu::ColorTargetState {
            format: linear,
            blend: (!glass).then_some(blend),
            write_mask: if per_pixel {
                wgpu::ColorWrites::empty()
            } else {
                wgpu::ColorWrites::ALL
            },
        }),
        Some(wgpu::ColorTargetState {
            format: ids,
            blend: None,
            write_mask: if glass {
                wgpu::ColorWrites::ALL
            } else {
                wgpu::ColorWrites::empty()
            },
        }),
    ];
    let buffers = mesh_buffers();
    let label = CLEAR_NAMES[kind];
    specialized(
        d,
        samples,
        label,
        Some(layout),
        module,
        ("mesh_vs", &buffers),
        Some((
            if per_pixel {
                "oit_fs"
            } else if glass && after_resolve && fs == "mesh_fs" {
                "glass_fs"
            } else {
                fs
            },
            &targets,
        )),
        Some(depth),
        None,
        &one_sample(samples),
    )
}

impl Renderer {
    pub(crate) fn see_through_pipeline(
        &self,
        device: &Device,
        kind: usize,
        after_resolve: bool,
    ) -> Made {
        let (d, module) = (device.device.clone(), self.families.module.clone());
        let layout = self.solid_layout.clone();
        let (samples, linear) = (self.families.samples, self.families.linear);
        let planted = self.planted;
        later(move || {
            shaded_clear_pipeline(
                &d,
                samples,
                linear,
                &module,
                &layout,
                &planted,
                kind,
                after_resolve,
                "mesh_fs",
            )
        })
    }
}

pub(crate) fn one_sample(samples: u32) -> [(&'static str, f64); 1] {
    [("ONE_SAMPLE", f64::from(u8::from(samples == 1)))]
}

const BLENDED: [&str; 5] = [
    "mesh_fs",
    "oit_fallback_fs",
    "hidden_fs",
    "op_mesh_fs",
    "op_colored_fs",
];

pub(crate) fn own_triangle(d: &deep_gpu::counted::Wgpu, source: String) -> String {
    if !d.features().contains(wgpu::Features::SHADER_BARYCENTRICS) {
        return source;
    }
    BLENDED.iter().fold(source, |source, entry| {
        let shared = format!("fn {entry}(in: MeshOut, @builtin(front_facing) front: bool");
        let Some((before, after)) = source.split_once(&shared) else {
            return source;
        };
        let own = format!(
            "fn {entry}(in: MeshOut, @builtin(front_facing) faced: bool, @builtin(barycentric) own: vec3<f32>"
        );
        let body = after.replacen("{\n", "{\n    let front = faced && own.x < 1.0e30;\n", 1);
        format!("{before}{own}{body}")
    })
}
