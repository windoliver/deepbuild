//! Ambient occlusion (issue #418; canvas primitives: Look `look@1`: ao): a depth and normal
//! prepass of the opaque solids, drawn only while the look has ao on, then the occlusion and one
//! edge-aware blur at half or full size (ao.wgsl). The mesh shader reads the result through its
//! group 2 and scales only its ambient term. Nothing here keeps history: every frame draws all
//! three passes again from that frame's depth alone.

use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::light::Contact;
use deep_canvas_scene3d::look::Ao;
use deep_gpu::counted::CountedView as _;
use deep_gpu::counted::Written;
use deep_gpu::device::Device;

use crate::rays::{traced_target, SHADOWS, TINTS};
use crate::{bind_group, buffer_entry, pipeline, target, texture2d, DEPTH};
use deep_gpu::degradations::Pipelined as _;

pub const PREPASS: &str = "scene3d.ao_prepass";
pub const OCCLUSION: &str = deep_canvas_scene3d::module::AO_PASS;
pub const BLUR: &str = "scene3d.ao_blur";

const SHADER: &str = include_str!("ao.wgsl");

deep_gpu::named! {
    /// #2516's wrong estimators and #2706's wrong blurs, selected only by the binary's --planted.
    #[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
    pub enum Planted {
        #[default]
        None,
        Main = "ao_main_loop",
        Uniform = "ao_uniform_hemisphere",
        FullRadius = "ao_full_radius" | "ao_points_at_radius",
        MainPattern = "ao_main_pattern",
        NoSampleIndex = "ao_no_sample_index",
        ContactBlur = "ao_contact_blur",
        StaleBlur = "ao_stale_blur",
        ContactSkipsBlur = "ao_contact_skips_blur",
        ContactCountsReceiver = "contact_counts_receiver",
        ScalesByTarget([u32; 2]),
        WithoutNormalOffset = "ao_without_normal_offset",
        CountsBehindSilhouette = "ao_counts_behind_silhouette",
    }
}

fn shader(planted: Planted) -> String {
    let swap = |from: &str, to: &str| {
        let start = SHADER.find(from).expect("the pattern's line");
        let mut source = SHADER.to_string();
        source.replace_range(start..start + from.len(), to);
        source
    };
    match planted {
        Planted::MainPattern => swap(
            "let k = ao.steps.y * ao.opts.x + i;\n    let u = k * R2_STEP + h * PIXEL_SHIFT + vec2<u32>(0x80000000u);\n    return vec2<f32>(u >> vec2<u32>(8u)) / 16777216.0;",
            "let r2 = vec2<f32>(0.7548776662, 0.5698402910);\n    return fract(fract(vec2<f32>(0.5) + f32(h) * r2) + f32(i) * r2);",
        ),
        Planted::ContactCountsReceiver => swap("dot(q - p, n) > lift && ", ""),
        Planted::WithoutNormalOffset => swap("let start = p + n * bias;", "let start = p;")
            .replacen("if dot(q - p, n) <= bias {", "if dot(q - p, n) <= 0.0 {", 1),
        Planted::CountsBehindSilhouette => swap(
            "if sample.w <= 0.0 || sample.w <= sample.z {",
            "if sample.w <= 0.0 && sample.z > 0.0 {\n            return true;\n        }\n        if sample.w <= 0.0 || sample.w <= sample.z {",
        ),
        Planted::NoSampleIndex => swap("let k = ao.steps.y * ao.opts.x + i;", "let k = i;"),
        Planted::Uniform => swap("let cos_t = sqrt(1.0 - b);", "let cos_t = 1.0 - b;"),
        Planted::Main | Planted::FullRadius => {
            let start = SHADER.find("fn visibility(").expect("visibility function");
            let end = start + SHADER[start..].find("@fragment").expect("ao fragment");
            let mut source = SHADER.to_string();
            source.replace_range(start..end, include_str!("ao_main.wgsl"));
            if planted == Planted::FullRadius {
                let length = "let len = radius * mix(0.15, 1.0, k * k);";
                let start = source.find(length).expect("main's point length");
                source.replace_range(start..start + length.len(), "let len = radius;");
            }
            source
        }
        _ => SHADER.into(),
    }
}

pub(crate) const NORMAL: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
/// Occlusion in r; the key light's contact shadow in g (#446).
pub(crate) const VISIBILITY: wgpu::TextureFormat = wgpu::TextureFormat::Rg16Float;
const RAY_SHADOWS: u32 = 5;
pub(crate) const SHADE_BINDINGS: [u32; 7] = [0, 1, 2, RAY_SHADOWS, 6, 7, 8];
const WITHOUT_RAYS: [usize; 4] = [0, 1, 2, 5];

deep_gpu::paired! { ao_uniform: "ao.wgsl", Ao; "ao_shade.wgsl", Ao;
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct AoUniform {
    clip: [[f32; 4]; 4],
    inv: [[f32; 4]; 4],
    size: [f32; 4],
    opts: [u32; 4],
    scale: [f32; 4],
    /// Toward the key light and the contact shadow's length in m, and its samples in `steps`.
    contact: [f32; 4],
    steps: [u32; 4],
}
}

struct Pipes {
    prepass: wgpu::RenderPipeline,
    occlusion: wgpu::RenderPipeline,
    blur: wgpu::RenderPipeline,
}

struct Targets {
    size: [u32; 2],
    depth: wgpu::TextureView,
    normal: wgpu::TextureView,
    raw: wgpu::TextureView,
    blurred: wgpu::TextureView,
    occlusion_bind: wgpu::BindGroup,
    blur_bind: wgpu::BindGroup,
    shade: wgpu::BindGroup,
    shade_raw: wgpu::BindGroup,
    blurs: bool,
    lent: Option<wgpu::TextureView>,
    shadows: Option<(wgpu::TextureFormat, wgpu::TextureView)>,
    traced: Option<[wgpu::TextureView; 2]>,
    tints: Option<wgpu::TextureView>,
    sdf: Option<wgpu::TextureView>,
}

pub struct Passes {
    pub(crate) lent: Option<wgpu::TextureView>,
    pub(crate) shadows_format: wgpu::TextureFormat,
    /// The mesh shader's group 2: the blurred visibility and the uniform.
    pub shade_layout: wgpu::BindGroupLayout,
    pub shade_and_records_layout: wgpu::BindGroupLayout,
    pub(crate) binds_rays: bool,
    layout: wgpu::BindGroupLayout,
    uniform: wgpu::Buffer,
    /// What the uniform last uploaded (#1903).
    written: Written,
    white: wgpu::TextureView,
    white_rays: wgpu::TextureView,
    dark: wgpu::TextureView,
    untinted: wgpu::TextureView,
    off_depth: wgpu::TextureView,
    off: wgpu::BindGroup,
    pipes: Option<Pipes>,
    targets: Option<Targets>,
    /// The look's ao this frame, with its targets' size.
    on: Option<(Ao, [u32; 2])>,
    draws_blur: bool,
    reads_blur: bool,
    blurred_once: bool,
    rays: bool,
    lit: bool,
    /// Changes whenever the bind group the solids draw with changes, so their batches encode
    /// again.
    pub generation: u64,
}

fn tex(binding: u32, sample_type: wgpu::TextureSampleType) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    }
}

pub(crate) fn invert(m: &[f64; 16]) -> [f64; 16] {
    // Column-major 4 × 4; cofactor expansion.
    let a = |c: usize, r: usize| m[c * 4 + r];
    let mut out = [0.0; 16];
    let minor = |skip_c: usize, skip_r: usize| {
        let pick = |skip: usize| {
            let mut out = [0usize; 3];
            for (n, i) in (0..4).filter(|i| *i != skip).enumerate() {
                out[n] = i;
            }
            out
        };
        let (cs, rs) = (pick(skip_c), pick(skip_r));
        let e = |i: usize, j: usize| a(cs[i], rs[j]);
        e(0, 0) * (e(1, 1) * e(2, 2) - e(2, 1) * e(1, 2))
            - e(1, 0) * (e(0, 1) * e(2, 2) - e(2, 1) * e(0, 2))
            + e(2, 0) * (e(0, 1) * e(1, 2) - e(1, 1) * e(0, 2))
    };
    let mut det = 0.0;
    for c in 0..4 {
        let sign = if c % 2 == 0 { 1.0 } else { -1.0 };
        det += sign * a(c, 0) * minor(c, 0);
    }
    for c in 0..4 {
        for r in 0..4 {
            let sign = if (c + r) % 2 == 0 { 1.0 } else { -1.0 };
            // The inverse's (row c, column r) is the cofactor of (row r, column c) over det.
            out[r * 4 + c] = sign * minor(c, r) / det;
        }
    }
    out
}

fn mat(m: &[f64; 16]) -> [[f32; 4]; 4] {
    let mut out = [[0f32; 4]; 4];
    for c in 0..4 {
        for r in 0..4 {
            out[c][r] = m[c * 4 + r] as f32;
        }
    }
    out
}

impl Passes {
    pub fn new(device: &Device) -> Passes {
        let d = &device.device;
        let float = wgpu::TextureSampleType::Float { filterable: false };
        let uniform = |binding| {
            buffer_entry(
                binding,
                wgpu::ShaderStages::FRAGMENT,
                wgpu::BufferBindingType::Uniform,
            )
        };
        let binds_rays = crate::rays::supported(device);
        let shade = [
            tex(0, float),
            uniform(1),
            tex(2, wgpu::TextureSampleType::Depth),
            tex(RAY_SHADOWS, float),
            tex(6, float),
            tex(7, float),
            tex(8, wgpu::TextureSampleType::Uint),
        ];
        let shade: &[wgpu::BindGroupLayoutEntry] = &match binds_rays {
            true => shade.to_vec(),
            false => WITHOUT_RAYS.map(|k| shade[k]).to_vec(),
        };
        let shade_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("scene3d ao shade"),
            entries: shade,
        });
        let shade_and_records_layout =
            d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some("scene3d ao shade and records"),
                entries: &[shade, &crate::cull::record_entries()].concat(),
            });
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(OCCLUSION),
            entries: &[
                tex(0, wgpu::TextureSampleType::Depth),
                tex(1, float),
                uniform(2),
                tex(3, float),
            ],
        });
        let buffer = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(OCCLUSION),
            size: std::mem::size_of::<AoUniform>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let white = texture2d(
            d,
            "scene3d ao white",
            [1, 1],
            VISIBILITY,
            wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        );
        // 1.0 as an f16, twice.
        let one = [0x00, 0x3c, 0x00, 0x3c];
        crate::write_texture(&device.queue, &white, 0, &one, 4, [1, 1]);
        let white = white.counted_view(&Default::default());
        let white_rays = texture2d(
            d,
            "scene3d rays white",
            [1, 1],
            SHADOWS,
            wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        );
        crate::write_texture(
            &device.queue,
            &white_rays,
            0,
            &1.0f32.to_le_bytes().repeat(4),
            16,
            [1, 1],
        );
        let white_rays = white_rays.counted_view(&Default::default());
        let dark = texture2d(
            d,
            "scene3d ray light dark",
            [1, 1],
            crate::rays::light::FORMAT,
            wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        );
        crate::write_texture(&device.queue, &dark, 0, &[0; 8], 8, [1, 1]);
        let dark = dark.counted_view(&Default::default());
        let untinted = texture2d(
            d,
            "scene3d rays untinted",
            [1, 1],
            TINTS,
            wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        );
        crate::write_texture(&device.queue, &untinted, 0, &[0; 16], 16, [1, 1]);
        let untinted = untinted.counted_view(&Default::default());
        let empty_depth = texture2d(
            d,
            "scene3d ao off depth",
            [1, 1],
            DEPTH,
            wgpu::TextureUsages::TEXTURE_BINDING,
        )
        .counted_view(&Default::default());
        let off = shade_group(
            d,
            binds_rays,
            "scene3d ao off",
            &shade_layout,
            [
                wgpu::BindingResource::TextureView(&white),
                buffer.as_entire_binding(),
                wgpu::BindingResource::TextureView(&empty_depth),
                wgpu::BindingResource::TextureView(&white_rays),
                wgpu::BindingResource::TextureView(&dark),
                wgpu::BindingResource::TextureView(&dark),
                wgpu::BindingResource::TextureView(&untinted),
            ],
        );
        Passes {
            lent: None,
            shadows_format: SHADOWS,
            shade_layout,
            shade_and_records_layout,
            binds_rays,
            layout,
            uniform: buffer,
            written: Written::default(),
            white,
            white_rays,
            dark,
            untinted,
            off_depth: empty_depth,
            off,
            pipes: None,
            targets: None,
            on: None,
            draws_blur: false,
            reads_blur: false,
            blurred_once: false,
            rays: false,
            lit: false,
            generation: 0,
        }
    }

    pub fn is_on(&self) -> bool {
        self.on.is_some()
    }

    pub(crate) fn free_targets(&mut self) {
        self.targets = None;
        self.generation += 1;
    }

    fn shading(&self) -> (&wgpu::BindGroup, [&wgpu::TextureView; 6]) {
        match (&self.on, &self.targets) {
            (Some(_), Some(t)) => {
                let shadows = t.shadows.as_ref().map_or(&self.white_rays, |(_, s)| s);
                let [reflect, indirect] =
                    t.traced.as_ref().map_or([&self.dark; 2], |[r, i]| [r, i]);
                let indirect = t.sdf.as_ref().unwrap_or(indirect);
                let tints = t.tints.as_ref().unwrap_or(&self.untinted);
                let (shade, seen) = if self.reads_blur {
                    (&t.shade, &t.blurred)
                } else {
                    (&t.shade_raw, &t.raw)
                };
                (shade, [seen, &t.depth, shadows, reflect, indirect, tints])
            }
            _ => (
                &self.off,
                [
                    &self.white,
                    &self.off_depth,
                    &self.white_rays,
                    &self.dark,
                    &self.dark,
                    &self.untinted,
                ],
            ),
        }
    }

    pub(crate) fn prepass_views(&self) -> Option<[&wgpu::TextureView; 4]> {
        let t = self
            .targets
            .as_ref()
            .filter(|_| self.on.is_some() && self.lit)?;
        let [reflect, indirect] = t.traced.as_ref()?;
        Some([&t.depth, &t.normal, reflect, indirect])
    }

    pub(crate) fn lit_views(
        &self,
    ) -> Option<(crate::rays::light::Shade<'_>, [&wgpu::TextureView; 2])> {
        let t = self
            .targets
            .as_ref()
            .filter(|_| self.on.is_some() && self.lit)?;
        let (_, [seen, depth, shadows, ..]) = self.shading();
        let [reflect, indirect] = t.traced.as_ref()?;
        Some((
            [
                wgpu::BindingResource::TextureView(seen),
                self.uniform.as_entire_binding(),
                wgpu::BindingResource::TextureView(depth),
                wgpu::BindingResource::TextureView(shadows),
                wgpu::BindingResource::TextureView(&self.dark),
                wgpu::BindingResource::TextureView(&self.dark),
                wgpu::BindingResource::TextureView(&self.untinted),
            ],
            [reflect, indirect],
        ))
    }

    pub(crate) fn read_seen(&self, device: &Device) -> Option<Vec<u8>> {
        let ((_, size), t) = self
            .on
            .as_ref()
            .zip(self.targets.as_ref())
            .filter(|_| self.rays)?;
        let seen = if self.reads_blur { &t.blurred } else { &t.raw };
        let texels = crate::readback::read_texture(device, seen.texture(), *size, 4)?;
        Some(
            (texels.as_chunks::<4>().0.iter())
                .flat_map(|p| {
                    crate::env::f16_to_f32(u16::from_le_bytes([p[0], p[1]])).to_le_bytes()
                })
                .collect(),
        )
    }

    pub(crate) fn sdf_views(
        &self,
    ) -> Option<(
        &wgpu::TextureView,
        &wgpu::TextureView,
        &wgpu::TextureView,
        [u32; 2],
    )> {
        let t = self.targets.as_ref().filter(|_| self.on.is_some())?;
        Some((&t.depth, &t.normal, t.sdf.as_ref()?, t.size))
    }

    pub(crate) fn ray_views(&self) -> Option<RayViews<'_>> {
        let t = self
            .targets
            .as_ref()
            .filter(|_| self.on.is_some() && self.rays)?;
        Some((
            &t.depth,
            &t.normal,
            &t.raw,
            &t.shadows.as_ref()?.1,
            t.tints.as_ref(),
        ))
    }

    /// The bind group the solids draw with this frame.
    pub fn shade(&self) -> &wgpu::BindGroup {
        self.shading().0
    }

    pub fn unshaded(&self, d: &deep_gpu::counted::Wgpu) -> wgpu::BindGroup {
        let zeroed = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("scene3d ao off"),
            size: std::mem::size_of::<AoUniform>() as u64,
            usage: wgpu::BufferUsages::UNIFORM,
            mapped_at_creation: false,
        });
        shade_group(
            d,
            self.binds_rays,
            "scene3d ao off",
            &self.shade_layout,
            [
                wgpu::BindingResource::TextureView(&self.white),
                zeroed.as_entire_binding(),
                wgpu::BindingResource::TextureView(&self.off_depth),
                wgpu::BindingResource::TextureView(&self.white_rays),
                wgpu::BindingResource::TextureView(&self.dark),
                wgpu::BindingResource::TextureView(&self.dark),
                wgpu::BindingResource::TextureView(&self.untinted),
            ],
        )
    }

    pub fn shade_and_records(
        &self,
        d: &deep_gpu::counted::Wgpu,
        [elements, cycle]: [wgpu::BindGroupEntry<'_>; 2],
    ) -> wgpu::BindGroup {
        let (_, [seen, depth, shadows, reflect, indirect, tints]) = self.shading();
        let entry = |binding, resource| wgpu::BindGroupEntry { binding, resource };
        d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("scene3d ao shade and records"),
            layout: &self.shade_and_records_layout,
            entries: &[
                entry(0, wgpu::BindingResource::TextureView(seen)),
                entry(1, self.uniform.as_entire_binding()),
                entry(2, wgpu::BindingResource::TextureView(depth)),
                elements,
                cycle,
            ]
            .into_iter()
            .chain(
                SHADE_BINDINGS[3..]
                    .iter()
                    .zip([shadows, reflect, indirect, tints])
                    .filter(|(b, _)| self.binds_rays || **b == SHADE_BINDINGS[WITHOUT_RAYS[3]])
                    .map(|(&b, view)| entry(b, wgpu::BindingResource::TextureView(view))),
            )
            .collect::<Vec<_>>(),
        })
    }

    /// Readies this frame's ao for a frame of `size` (the targets' size) under `clip`
    /// (column-major), compiling its pipelines the first time a look turns it on.
    #[allow(clippy::too_many_arguments)]
    pub fn prepare(
        &mut self,
        device: &Device,
        scene_module: &wgpu::ShaderModule,
        draw_layout: &wgpu::PipelineLayout,
        mesh_buffers: &[Option<wgpu::VertexBufferLayout<'_>>],
        names: &mut Vec<&'static str>,
        ao: Option<Ao>,
        size: [u32; 2],
        clip: &[f64; 16],
        contact: Option<(Contact, [f64; 3])>,
        light_sample: u32,
        planted: Planted,
        rays: Option<(bool, u32, bool)>,
        sdf: bool,
    ) -> u32 {
        let was = self.on.map(|(_, s)| s);
        let (lit, tints) = rays.map_or((0, false), |(_, l, t)| (l, t));
        let rays = rays.map(|(ao, ..)| ao);
        let mut compiled = 0;
        let contact = contact.filter(|_| rays.is_none());
        // A contact shadow marches the prepass's depth at full size; without ao it reads the
        // prepass alone, an occlusion of strength 0.
        let ao = match (ao, contact) {
            (Some(a), Some(_)) => Some(Ao { half: false, ..a }),
            (None, Some(_)) => Some(Ao {
                strength: 0.0,
                half: false,
                ..Ao::default()
            }),
            (a, None) if rays.is_some() || sdf => Some(Ao {
                half: false,
                ..a.unwrap_or(Ao {
                    strength: 0.0,
                    ..Ao::default()
                })
            }),
            (a, None) => a,
        };
        let Some(ao) = ao else {
            if was.is_some() {
                self.generation += 1;
            }
            self.on = None;
            deep_gpu::alloc::outside(|| {
                device.queue.write_changed(
                    &self.uniform,
                    &self.written,
                    bytemuck::bytes_of(&AoUniform::zeroed()),
                )
            });
            return 0;
        };
        let d = &device.device;
        if self.pipes.is_none() {
            let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some(OCCLUSION),
                source: wgpu::ShaderSource::Wgsl(shader(planted).into()),
            });
            let layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(OCCLUSION),
                bind_group_layouts: &[Some(&self.layout)],
                immediate_size: 0,
            });
            let prepass = pipeline(
                d,
                PREPASS,
                Some(draw_layout),
                scene_module,
                ("mesh_vs", mesh_buffers),
                Some(("ao_normal_fs", &[target(NORMAL, None)])),
                Some(wgpu::DepthStencilState {
                    format: DEPTH,
                    depth_write_enabled: Some(true),
                    depth_compare: Some(wgpu::CompareFunction::GreaterEqual),
                    stencil: Default::default(),
                    bias: Default::default(),
                }),
            );
            let full = |label, fs| {
                pipeline(
                    d,
                    label,
                    Some(&layout),
                    &module,
                    ("ao_vs", &[]),
                    Some((fs, &[target(VISIBILITY, None)])),
                    None,
                )
            };
            self.pipes = Some(Pipes {
                prepass,
                occlusion: full(OCCLUSION, "ao_fs"),
                blur: full(BLUR, "blur_fs"),
            });
            names.extend([PREPASS, OCCLUSION, BLUR]);
            compiled = 3;
        }
        let blurs = ao.strength > 0.0;
        let (draws, reads) = match planted {
            Planted::ContactBlur => (true, true),
            Planted::StaleBlur => (blurs || !self.blurred_once, true),
            Planted::ContactSkipsBlur => (blurs && contact.is_none(), blurs && contact.is_none()),
            _ if rays == Some(true) => (false, false),
            _ => (blurs, blurs),
        };
        let ao_size = if ao.half {
            [size[0].div_ceil(2), size[1].div_ceil(2)]
        } else {
            size
        };
        let lent = self.lent.take().filter(|_| ao_size == size);
        if self.targets.as_ref().is_none_or(|t| {
            t.size != ao_size
                || t.lent != lent
                || t.shadows.as_ref().map(|(f, _)| *f) != rays.map(|_| self.shadows_format)
                || t.traced.is_some() != (lit != 0)
                || t.tints.is_some() != tints
                || t.blurs != (draws || reads)
                || t.sdf.is_some() != sdf
        }) {
            self.targets = Some(deep_gpu::alloc::outside(|| {
                let traced = (rays.is_some(), lit != 0, tints);
                self.targets_at(d, ao_size, traced, (draws || reads, sdf), lent)
            }));
            self.generation += 1;
        } else if was.is_none() || reads != self.reads_blur {
            self.generation += 1;
        }
        self.on = Some((ao, ao_size));
        self.rays = rays.is_some();
        self.lit = lit != 0;
        self.draws_blur = draws;
        self.reads_blur = reads;
        self.blurred_once |= draws;
        let by = match planted {
            Planted::ScalesByTarget(target) => target,
            _ => size,
        };
        let u = AoUniform {
            clip: mat(clip),
            inv: mat(&invert(clip)),
            size: [
                ao_size[0] as f32,
                ao_size[1] as f32,
                ao.radius as f32,
                ao.strength as f32,
            ],
            opts: [
                ao.samples,
                u32::from(ao.multi_bounce),
                u32::from(ao.specular),
                u32::from(ao.strength > 0.0),
            ],
            scale: [
                ao_size[0] as f32 / by[0].max(1) as f32,
                ao_size[1] as f32 / by[1].max(1) as f32,
                0.0,
                0.0,
            ],
            contact: contact.map_or([0.0; 4], |(c, l)| {
                [l[0] as f32, l[1] as f32, l[2] as f32, c.length as f32]
            }),
            steps: [
                contact.map_or(0, |(c, _)| c.samples),
                light_sample,
                lit >> 1,
                0,
            ],
        };
        deep_gpu::alloc::outside(|| {
            device
                .queue
                .write_changed(&self.uniform, &self.written, bytemuck::bytes_of(&u))
        });
        compiled
    }

    fn targets_at(
        &self,
        d: &deep_gpu::counted::Wgpu,
        size: [u32; 2],
        (rays, lit, tints): (bool, bool, bool),
        (blurs, sdf): (bool, bool),
        lent: Option<wgpu::TextureView>,
    ) -> Targets {
        let usage = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING;
        let view = |label, format| {
            texture2d(d, label, size, format, usage).counted_view(&Default::default())
        };
        let depth = view(PREPASS, DEPTH);
        let normal = (lent.clone()).unwrap_or_else(|| view("scene3d ao normal", NORMAL));
        let read = |label, written| {
            let usage = usage | wgpu::TextureUsages::COPY_SRC | written;
            texture2d(d, label, size, VISIBILITY, usage).counted_view(&Default::default())
        };
        let none = wgpu::TextureUsages::empty();
        let by_rays = if rays {
            wgpu::TextureUsages::STORAGE_BINDING
        } else {
            none
        };
        let raw = read("scene3d ao raw", by_rays);
        let blurred = match blurs {
            true => read("scene3d ao blurred", none),
            false => raw.clone(),
        };
        let group = |label, last: &wgpu::TextureView| {
            bind_group(
                d,
                label,
                &self.layout,
                [
                    wgpu::BindingResource::TextureView(&depth),
                    wgpu::BindingResource::TextureView(&normal),
                    self.uniform.as_entire_binding(),
                    wgpu::BindingResource::TextureView(last),
                ],
            )
        };
        let occlusion_bind = group(OCCLUSION, &self.white);
        let blur_bind = group(BLUR, &raw);
        let format = self.shadows_format;
        let shadows = rays.then(|| {
            (
                format,
                traced_target(d, "scene3d rays shadows", size, format),
            )
        });
        let traced = lit.then(|| crate::rays::light::targets(d, size));
        let sdf = sdf.then(|| traced_target(d, crate::sdf::PASS, size, crate::rays::light::FORMAT));
        let [reflect, indirect] = traced.as_ref().map_or([&self.dark; 2], |[r, i]| [r, i]);
        let indirect = sdf.as_ref().unwrap_or(indirect);
        let tints = tints.then(|| traced_target(d, "scene3d rays tints", size, TINTS));
        let tint = tints.as_ref().unwrap_or(&self.untinted);
        let shade_of = |seen: &wgpu::TextureView, shadows: &wgpu::TextureView| {
            shade_group(
                d,
                self.binds_rays,
                "scene3d ao shade",
                &self.shade_layout,
                [
                    wgpu::BindingResource::TextureView(seen),
                    self.uniform.as_entire_binding(),
                    wgpu::BindingResource::TextureView(&depth),
                    wgpu::BindingResource::TextureView(shadows),
                    wgpu::BindingResource::TextureView(reflect),
                    wgpu::BindingResource::TextureView(indirect),
                    wgpu::BindingResource::TextureView(tint),
                ],
            )
        };
        let seen = shadows.as_ref().map_or(&self.white_rays, |(_, s)| s);
        let shade = shade_of(&blurred, seen);
        let shade_raw = shade_of(&raw, seen);
        Targets {
            size,
            depth,
            normal,
            raw,
            blurred,
            occlusion_bind,
            blur_bind,
            shade,
            shade_raw,
            blurs,
            lent,
            shadows,
            traced,
            tints,
            sdf,
        }
    }

    /// This frame's passes, ready to record on any thread; `None` with ao off.
    pub fn frame(
        &self,
        frame: &wgpu::BindGroup,
        solids: Vec<Solids>,
        rays: Option<crate::rays::Frame>,
        sdf: Option<crate::sdf::Frame>,
    ) -> Option<Frame> {
        let (Some(_), Some(t), Some(p)) = (&self.on, &self.targets, &self.pipes) else {
            return None;
        };
        Some(Frame {
            prepass: p.prepass.clone(),
            occlusion: p.occlusion.clone(),
            blur: self.draws_blur.then(|| p.blur.clone()),
            depth: t.depth.clone(),
            normal: t.normal.clone(),
            raw: t.raw.clone(),
            blurred: t.blurred.clone(),
            occlusion_bind: t.occlusion_bind.clone(),
            blur_bind: t.blur_bind.clone(),
            frame: frame.clone(),
            solids,
            ssao: rays
                .as_ref()
                .is_none_or(|r| !r.traces_ao() && self.on.is_some_and(|(a, _)| a.strength > 0.0)),
            rays,
            sdf,
        })
    }
}

/// One opaque solid set the prepass draws: its mesh's vertices, indices and index count, and the
/// set's instance buffer and count.
pub type Solids = (wgpu::Buffer, wgpu::Buffer, u32, wgpu::Buffer, u32);

pub(crate) type RayViews<'a> = (
    &'a wgpu::TextureView,
    &'a wgpu::TextureView,
    &'a wgpu::TextureView,
    &'a wgpu::TextureView,
    Option<&'a wgpu::TextureView>,
);

/// One frame's ao passes.
pub struct Frame {
    prepass: wgpu::RenderPipeline,
    occlusion: wgpu::RenderPipeline,
    blur: Option<wgpu::RenderPipeline>,
    depth: wgpu::TextureView,
    normal: wgpu::TextureView,
    raw: wgpu::TextureView,
    blurred: wgpu::TextureView,
    occlusion_bind: wgpu::BindGroup,
    blur_bind: wgpu::BindGroup,
    frame: wgpu::BindGroup,
    solids: Vec<Solids>,
    rays: Option<crate::rays::Frame>,
    sdf: Option<crate::sdf::Frame>,
    ssao: bool,
}

impl Frame {
    /// Records the prepass (the opaque solids' depth and normals), the occlusion and the blur,
    /// each under its own name, so the cost includes three measured passes (#2516).
    pub fn record(&self, clock: &mut dyn crate::Clock, encoder: &mut wgpu::CommandEncoder) {
        clock.timed(PREPASS, encoder, &mut |encoder, timestamp_writes| {
            deep_gpu::alloc::outside(|| {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(PREPASS),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &self.normal,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(wgpu::Color {
                                r: 0.0,
                                g: 1.0,
                                b: 0.0,
                                a: 0.0,
                            }),
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                        view: &self.depth,
                        depth_ops: Some(wgpu::Operations {
                            load: wgpu::LoadOp::Clear(0.0),
                            store: wgpu::StoreOp::Store,
                        }),
                        stencil_ops: None,
                    }),
                    timestamp_writes,
                    ..Default::default()
                });
                pass.uses(&self.prepass);
                pass.set_bind_group(0, &self.frame, &[]);
                for (vertices, indices, count, instances, n) in &self.solids {
                    pass.set_vertex_buffer(0, vertices.slice(..));
                    pass.set_vertex_buffer(1, instances.slice(..));
                    pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                    pass.draw_indexed(0..*count, 0, 0..*n);
                }
            })
        });
        let white = wgpu::LoadOp::Clear(wgpu::Color::WHITE);
        if self.ssao {
            clock.timed(OCCLUSION, encoder, &mut |encoder, timestamp_writes| {
                crate::full_pass(
                    encoder,
                    OCCLUSION,
                    &self.raw,
                    white,
                    &self.occlusion,
                    &self.occlusion_bind,
                    timestamp_writes,
                );
            });
            if let Some(blur) = &self.blur {
                clock.timed(BLUR, encoder, &mut |encoder, timestamp_writes| {
                    crate::full_pass(
                        encoder,
                        BLUR,
                        &self.blurred,
                        white,
                        blur,
                        &self.blur_bind,
                        timestamp_writes,
                    );
                });
            }
        }
        if let Some(sdf) = &self.sdf {
            sdf.record(clock, encoder);
        }
        if let Some(rays) = &self.rays {
            rays.record(clock, encoder);
            if let Some((lit, lights)) = rays.lit_pass() {
                lit.record_all(clock, encoder, &self.frame, lights);
            }
        }
    }
}

impl crate::Renderer {
    /// This frame's ao passes over every batch's solids, in layer order; `None` with ao off.
    pub(crate) fn ao_frame(&self) -> Option<Frame> {
        if !self.ao.is_on() {
            return None;
        }
        let solids = self
            .order
            .iter()
            .filter_map(|id| self.batches.get(id))
            .flat_map(|b| &b.solids)
            .filter_map(|((shape, ..), set)| {
                let (buffer, mesh) = (set.buffer.as_ref()?, self.meshes.peek(shape)?);
                Some((
                    mesh.vertices.clone(),
                    mesh.indices.clone(),
                    mesh.count,
                    buffer.clone(),
                    set.len(),
                ))
            })
            .collect();
        let rays = (self.rays.frame.clone()).map(|f| f.lit_by(&self.lights_bind));
        self.ao
            .frame(&self.frame_bind, solids, rays, self.sdf.frame.clone())
    }
}

fn shade_group(
    d: &deep_gpu::counted::Wgpu,
    binds_rays: bool,
    label: &str,
    layout: &wgpu::BindGroupLayout,
    resources: [wgpu::BindingResource<'_>; 7],
) -> wgpu::BindGroup {
    let entries = resources
        .into_iter()
        .zip(SHADE_BINDINGS)
        .enumerate()
        .filter(|(k, _)| binds_rays || WITHOUT_RAYS.contains(k))
        .map(|(_, (resource, binding))| wgpu::BindGroupEntry { binding, resource })
        .collect::<Vec<_>>();
    d.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some(label),
        layout,
        entries: &entries,
    })
}
