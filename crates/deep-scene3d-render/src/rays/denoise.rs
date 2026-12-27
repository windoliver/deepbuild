use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;

use super::light::FORMAT;
use crate::{pipeline, target, texture2d, PassSet, Renderer};

type Reading<'a> = (usize, &'a wgpu::Texture, u32, [u32; 2], Option<f64>);

pub const FILTER_PASS: &str = "scene3d.rays_filter";
pub const HISTORY_PASS: &str = "scene3d.gi_history";
const SUM_PASS: &str = "scene3d gi sum";
const SHADER: &str = include_str!("denoise.wgsl");
// wide-target: each pass blends its light onto a running sum; a half float rounds every add by up to 4.9e-4 of the
// sum, so 64 passes can drift the mean by 1.6%, and its count of passes stops growing at 2,048
const SUM: wgpu::TextureFormat = wgpu::TextureFormat::Rgba32Float;
const TEXEL_STRIDE: u64 = 256;

struct Kit {
    layout: wgpu::BindGroupLayout,
    filters: [wgpu::RenderPipeline; 2],
    sum: wgpu::RenderPipeline,
    held: wgpu::RenderPipeline,
    store: wgpu::RenderPipeline,
}

fn kit(d: &deep_gpu::counted::Wgpu) -> Kit {
    let tex = |binding, sample_type| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture {
            sample_type,
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    };
    let float = wgpu::TextureSampleType::Float { filterable: false };
    let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(FILTER_PASS),
        entries: &[
            tex(0, wgpu::TextureSampleType::Depth),
            tex(1, float),
            tex(2, float),
            tex(3, float),
            tex(4, float),
        ],
    });
    let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some(FILTER_PASS),
        bind_group_layouts: &[Some(&layout)],
        immediate_size: 0,
    });
    let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(FILTER_PASS),
        source: wgpu::ShaderSource::Wgsl(SHADER.into()),
    });
    let make = |label: &str, fs: &str, targets: &[Option<wgpu::ColorTargetState>]| {
        pipeline(
            d,
            label,
            Some(&pipeline_layout),
            &module,
            ("denoise_vs", &[]),
            Some((fs, targets)),
            None,
        )
    };
    let add = wgpu::BlendComponent {
        src_factor: wgpu::BlendFactor::One,
        dst_factor: wgpu::BlendFactor::One,
        operation: wgpu::BlendOperation::Add,
    };
    let added = wgpu::BlendState {
        color: add,
        alpha: add,
    };
    Kit {
        filters: ["across_fs", "down_fs"].map(|fs| {
            make(
                FILTER_PASS,
                fs,
                &[target(FORMAT, None), target(FORMAT, None)],
            )
        }),
        sum: make(SUM_PASS, "sum_fs", &[target(SUM, Some(added))]),
        held: make(HISTORY_PASS, "held_fs", &[target(FORMAT, None)]),
        store: make(HISTORY_PASS, "store_fs", &[target(FORMAT, None)]),
        layout,
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Keeps {
    Window,
    Held,
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Readout {
    Sum,
    Window(Vec<u32>),
}

#[derive(Default)]
pub(crate) struct Denoise {
    kit: Option<Kit>,
    scratch: [Option<wgpu::Texture>; 2],
    held: Option<wgpu::Texture>,
    sum: Option<wgpu::Texture>,
    layers: Option<wgpu::Texture>,
    open: bool,
    pub(crate) first: bool,
    pub(crate) readout: Option<Readout>,
}

#[derive(Clone)]
struct Pass {
    pipeline: wgpu::RenderPipeline,
    group: wgpu::BindGroup,
    outputs: Vec<wgpu::TextureView>,
    load: wgpu::LoadOp<wgpu::Color>,
    copies: Vec<(wgpu::Texture, wgpu::Texture)>,
}

impl Pass {
    fn record(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        label: &str,
        timestamp_writes: Option<wgpu::RenderPassTimestampWrites<'_>>,
    ) {
        {
            let attachments: Vec<Option<wgpu::RenderPassColorAttachment>> = (self.outputs.iter())
                .map(|view| {
                    Some(wgpu::RenderPassColorAttachment {
                        view,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: self.load,
                            store: wgpu::StoreOp::Store,
                        },
                    })
                })
                .collect();
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some(label),
                color_attachments: &attachments,
                timestamp_writes,
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.group, &[]);
            pass.draw(0..3, 0..1);
        }
        for (from, to) in &self.copies {
            encoder.copy_texture_to_texture(from.as_image_copy(), to.as_image_copy(), from.size());
        }
    }
}

#[derive(Clone, Default)]
pub(crate) struct Jobs {
    filters: Option<[Pass; 2]>,
    history: Option<Pass>,
    sum: Option<Pass>,
}

impl Jobs {
    pub(crate) fn record(&self, clock: &mut dyn crate::Clock, encoder: &mut wgpu::CommandEncoder) {
        for p in self.filters.iter().flatten() {
            clock.timed(FILTER_PASS, encoder, &mut |e, t| {
                p.record(e, FILTER_PASS, t)
            });
        }
        if let Some(p) = &self.history {
            clock.timed(HISTORY_PASS, encoder, &mut |e, t| {
                p.record(e, HISTORY_PASS, t)
            });
        }
        if let Some(p) = &self.sum {
            p.record(encoder, SUM_PASS, None);
        }
    }
}

fn plain(
    d: &deep_gpu::counted::Wgpu,
    label: &str,
    size: [u32; 2],
    format: wgpu::TextureFormat,
) -> wgpu::Texture {
    let usage = wgpu::TextureUsages::RENDER_ATTACHMENT
        | wgpu::TextureUsages::TEXTURE_BINDING
        | wgpu::TextureUsages::COPY_SRC
        | wgpu::TextureUsages::COPY_DST;
    texture2d(d, label, size, format, usage)
}

fn same(t: &Option<wgpu::Texture>, size: [u32; 2], layers: u32) -> bool {
    t.as_ref().is_some_and(|t| {
        let s = t.size();
        [s.width, s.height] == size && s.depth_or_array_layers == layers
    })
}

impl Renderer {
    pub(crate) fn prepare_denoise(&mut self, device: &Device) {
        let lit = &self.rays.lit;
        let Some([reflect, _]) = self
            .ao
            .prepass_views()
            .map(|[_, _, r, i]| [r.texture().size(), i.texture().size()])
        else {
            return;
        };
        let size = [reflect.width, reflect.height];
        let (filtering, keeps, window, closes) = (lit.filtering, lit.keeps, lit.window, lit.closes);
        let checked = self.recorded.has(PassSet::READ_BACK);
        let gi = lit.gathers() && checked;
        let lent = self.idle_until_geometry(size).map(|t| t.is_some());
        let d = &device.device;
        let den = &mut self.rays.lit.denoise;
        if den.kit.is_none() && (filtering || keeps.is_some() || gi) {
            den.kit = Some(kit(d));
            self.compiled += 5;
            self.names.extend([
                FILTER_PASS,
                FILTER_PASS,
                SUM_PASS,
                HISTORY_PASS,
                HISTORY_PASS,
            ]);
        }
        let labels = [
            "scene3d rays filtered reflections",
            "scene3d rays filtered indirect",
        ];
        for (own, (lent, label)) in den.scratch.iter_mut().zip(lent.into_iter().zip(labels)) {
            if lent {
                *own = None;
            } else if (filtering || keeps.is_some()) && !same(own, size, 1) {
                *own = Some(plain(d, label, size, FORMAT));
            }
        }
        if keeps == Some(Keeps::Held) && !same(&den.held, size, 1) {
            den.held = Some(plain(d, "scene3d gi held", size, FORMAT));
        }
        if let (Some(Keeps::Window), Some(w), true) = (keeps, window, checked) {
            if !same(&den.layers, size, w.1) {
                den.layers = Some(d.create_texture(&wgpu::TextureDescriptor {
                    label: Some(HISTORY_PASS),
                    size: wgpu::Extent3d {
                        width: size[0],
                        height: size[1],
                        depth_or_array_layers: w.1,
                    },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format: FORMAT,
                    usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                        | wgpu::TextureUsages::TEXTURE_BINDING
                        | wgpu::TextureUsages::COPY_SRC,
                    view_formats: &[],
                }));
            }
        }
        if !gi {
            (den.readout, den.sum) = (None, None);
            return;
        }
        if !same(&den.sum, size, 1) {
            den.sum = Some(plain(d, "scene3d gi sum", size, SUM));
        }
        den.first = !den.open;
        den.open = !closes;
        den.readout = Some(match (keeps, window) {
            (Some(Keeps::Window), Some(_)) => Readout::Window(
                (self.frame_history.frame.as_ref())
                    .and_then(|f| f.resolve.as_ref())
                    .map_or_else(Vec::new, |(_, entries)| {
                        entries.iter().map(|e| e.layer).collect()
                    }),
            ),
            _ => Readout::Sum,
        });
    }

    fn idle_until_geometry(&self, size: [u32; 2]) -> [Option<&wgpu::Texture>; 2] {
        if self.recorded.has(PassSet::READ_BACK) || self.rect.is_some() {
            return [None; 2];
        }
        let linear = self.targets.as_ref().map(|t| &t.linear_view);
        let share = self.subsurface.as_ref().map(|s| s.idle_until_shared()[0]);
        [linear, share].map(|v| {
            v.map(wgpu::TextureView::texture)
                .filter(|t| [t.width(), t.height()] == size && t.format() == FORMAT)
        })
    }

    pub(crate) fn denoise_jobs(&self, device: &Device) -> Jobs {
        let lit = &self.rays.lit;
        let den = &lit.denoise;
        let (Some(kit), Some([depth, normal, reflect, indirect])) =
            (&den.kit, self.ao.prepass_views())
        else {
            return Jobs::default();
        };
        let d = &device.device;
        let group = |held: &wgpu::TextureView| {
            crate::bind_group(
                d,
                FILTER_PASS,
                &kit.layout,
                [depth, normal, reflect, indirect, held].map(wgpu::BindingResource::TextureView),
            )
        };
        let size = [reflect.texture().width(), reflect.texture().height()];
        let [a, b] = self.idle_until_geometry(size);
        let [own_a, own_b] = &den.scratch;
        let scratch = a.or(own_a.as_ref()).zip(b.or(own_b.as_ref()));
        let clear = wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT);
        let filters = (lit.filtering).then_some(scratch).flatten().map(|(a, b)| {
            kit.filters.each_ref().map(|pipeline| Pass {
                pipeline: pipeline.clone(),
                group: group(indirect),
                outputs: [a, b].map(|t| t.counted_view(&Default::default())).to_vec(),
                load: clear,
                copies: vec![
                    (a.clone(), reflect.texture().clone()),
                    (b.clone(), indirect.texture().clone()),
                ],
            })
        });
        let history = match (lit.keeps, lit.window) {
            (Some(Keeps::Window), Some((layer, ..))) => den.layers.as_ref().map(|layers| Pass {
                pipeline: kit.store.clone(),
                group: group(indirect),
                outputs: vec![layers.counted_view(&wgpu::TextureViewDescriptor {
                    dimension: Some(wgpu::TextureViewDimension::D2),
                    base_array_layer: layer,
                    array_layer_count: Some(1),
                    ..Default::default()
                })],
                load: clear,
                copies: Vec::new(),
            }),
            (Some(Keeps::Held), _) => (den.held.as_ref()).zip(scratch).map(|(held, (_, s))| Pass {
                pipeline: kit.held.clone(),
                group: group(&held.counted_view(&Default::default())),
                outputs: vec![s.counted_view(&Default::default())],
                load: clear,
                copies: vec![
                    (s.clone(), indirect.texture().clone()),
                    (indirect.texture().clone(), held.clone()),
                ],
            }),
            _ => None,
        };
        let sum = (den.readout.is_some())
            .then_some(())
            .and(den.sum.as_ref())
            .map(|sum| Pass {
                pipeline: kit.sum.clone(),
                group: group(indirect),
                outputs: vec![sum.counted_view(&Default::default())],
                load: if den.first { clear } else { wgpu::LoadOp::Load },
                copies: Vec::new(),
            });
        Jobs {
            filters,
            history,
            sum,
        }
    }

    pub fn gi_points(
        &self,
        device: &Device,
        at: &[([f64; 3], [f64; 2])],
        display: [u32; 2],
    ) -> Option<Vec<[f64; 3]>> {
        let lit = &self.rays.lit;
        let den = &lit.denoise;
        let mut reads: Vec<Reading> = Vec::new();
        match den.readout.as_ref()? {
            Readout::Sum => {
                let sum = den.sum.as_ref()?;
                let s = sum.size();
                for (i, (_, px)) in at.iter().enumerate() {
                    let x = px[0] * f64::from(s.width) / f64::from(display[0].max(1));
                    let y = px[1] * f64::from(s.height) / f64::from(display[1].max(1));
                    if x >= 0.0 && y >= 0.0 && x < f64::from(s.width) && y < f64::from(s.height) {
                        reads.push((i, sum, 0, [x as u32, y as u32], None));
                    }
                }
            }
            Readout::Window(layers) => {
                let array = den.layers.as_ref()?;
                let window = self.frame_history.window.as_ref()?;
                let s = array.size();
                for (i, (p, _)) in at.iter().enumerate() {
                    for &layer in layers {
                        let (clip, lights) = window.held_at(layer);
                        if lights != lit.key {
                            continue;
                        }
                        let q: [f64; 4] = std::array::from_fn(|r| {
                            clip[r][0] * p[0] + clip[r][1] * p[1] + clip[r][2] * p[2] + clip[r][3]
                        });
                        if q[3] <= 0.0 {
                            continue;
                        }
                        let x = (q[0] / q[3] * 0.5 + 0.5) * f64::from(s.width);
                        let y = (0.5 - q[1] / q[3] * 0.5) * f64::from(s.height);
                        if x >= 0.0 && y >= 0.0 && x < f64::from(s.width) && y < f64::from(s.height)
                        {
                            reads.push((i, array, layer, [x as u32, y as u32], Some(q[2] / q[3])));
                        }
                    }
                }
            }
        }
        let bytes = (reads.len().max(1) as u64) * TEXEL_STRIDE;
        let read = crate::readback::read_back(device, SUM_PASS, bytes, |encoder, staging| {
            for (k, (_, texture, layer, [x, y], _)) in reads.iter().enumerate() {
                encoder.copy_texture_to_buffer(
                    wgpu::TexelCopyTextureInfo {
                        texture,
                        mip_level: 0,
                        origin: wgpu::Origin3d {
                            x: *x,
                            y: *y,
                            z: *layer,
                        },
                        aspect: wgpu::TextureAspect::All,
                    },
                    wgpu::TexelCopyBufferInfo {
                        buffer: staging,
                        layout: wgpu::TexelCopyBufferLayout {
                            offset: k as u64 * TEXEL_STRIDE,
                            bytes_per_row: None,
                            rows_per_image: None,
                        },
                    },
                    wgpu::Extent3d {
                        width: 1,
                        height: 1,
                        depth_or_array_layers: 1,
                    },
                );
            }
        })?;
        let mut sums = vec![([0.0f64; 3], 0.0f64); at.len()];
        for (k, (i, texture, _, _, z)) in reads.iter().enumerate() {
            let at = k * TEXEL_STRIDE as usize;
            let v: [f64; 4] = if texture.format() == SUM {
                std::array::from_fn(|c| {
                    f64::from(f32::from_le_bytes(
                        read[at + 4 * c..at + 4 * c + 4]
                            .try_into()
                            .unwrap_or([0; 4]),
                    ))
                })
            } else {
                std::array::from_fn(|c| {
                    f64::from(crate::env::f16_to_f32(u16::from_le_bytes([
                        read[at + 2 * c],
                        read[at + 2 * c + 1],
                    ])))
                })
            };
            let (rgb, n) = &mut sums[*i];
            match z {
                None => {
                    *rgb = [v[0], v[1], v[2]];
                    *n = v[3];
                }
                Some(z) if v[3] > 0.5 && (v[3] - 1.0 - z).abs() <= 0.003 * z + 2e-3 => {
                    (0..3).for_each(|c| rgb[c] += v[c]);
                    *n += 1.0;
                }
                Some(_) => {}
            }
        }
        Some(
            sums.into_iter()
                .map(|(rgb, n)| match n > 0.0 {
                    true => rgb.map(|c| std::f64::consts::PI * c / n),
                    false => [0.0; 3],
                })
                .collect(),
        )
    }
}
