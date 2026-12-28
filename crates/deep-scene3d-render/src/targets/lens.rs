use deep_canvas_scene3d::reading::Lens;
use deep_gpu::counted::CountedView as _;
use deep_gpu::device::Device;
use deep_gpu::encode::Job;
use deep_gpu::surface::FORMAT;

use crate::{
    bind_group, buffer_entry, full_pass, pipeline, target, texture2d, texture_entry, timed,
    write_texture, After, Post, Profiler, Renderer,
};

const SOURCE: &str = include_str!("../lens.wgsl");
pub const LENS_PASS: &str = "scene3d.lens";
const RIM_PX: f32 = 1.5;

struct Built {
    layout: wgpu::BindGroupLayout,
    pipeline: wgpu::RenderPipeline,
    params: wgpu::Buffer,
}

#[derive(Default)]
pub struct Stage {
    pub open: Option<Lens>,
    built: Option<Built>,
    source: Option<(wgpu::TextureView, [u32; 2])>,
    card: Option<(String, wgpu::TextureView, [u32; 2])>,
    bound: Option<(wgpu::TextureView, String, wgpu::BindGroup)>,
}

impl Built {
    fn new(device: &Device) -> Built {
        let d = &device.device;
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(LENS_PASS),
            source: wgpu::ShaderSource::Wgsl(SOURCE.into()),
        });
        let mut card = texture_entry();
        card.binding = 1;
        let uniform = wgpu::BufferBindingType::Uniform;
        let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some(LENS_PASS),
            entries: &[
                texture_entry(),
                card,
                buffer_entry(2, wgpu::ShaderStages::FRAGMENT, uniform),
            ],
        });
        let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some(LENS_PASS),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = pipeline(
            d,
            LENS_PASS,
            Some(&pipeline_layout),
            &module,
            ("lens_vs", &[]),
            Some(("lens_fs", &[target(FORMAT, None)])),
            None,
        );
        let params = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(LENS_PASS),
            size: 48,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Built {
            layout,
            pipeline,
            params,
        }
    }
}

impl Stage {
    fn source(&mut self, device: &Device, size: [u32; 2]) -> Option<wgpu::TextureView> {
        self.open.as_ref()?;
        if self.source.as_ref().is_none_or(|(_, s)| *s != size) {
            let usage =
                wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING;
            let texture = deep_gpu::alloc::outside(|| {
                texture2d(&device.device, "scene3d lens source", size, FORMAT, usage)
            });
            self.source = Some((texture.counted_view(&Default::default()), size));
        }
        self.source.as_ref().map(|(view, _)| view.clone())
    }

    fn card(&mut self, device: &Device, lens: &Lens) -> (wgpu::TextureView, [u32; 2]) {
        if self.card.as_ref().is_none_or(|(key, ..)| *key != lens.key) {
            let clear = [0u8; 4];
            let (size, bytes) = match &lens.texels {
                Some(t) => (t.size, t.data.as_slice()),
                None => ([1, 1], &clear[..]),
            };
            let usage = wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST;
            let format = wgpu::TextureFormat::Rgba8Unorm;
            let texture = deep_gpu::alloc::outside(|| {
                texture2d(&device.device, "scene3d lens card", size, format, usage)
            });
            write_texture(&device.queue, &texture, 0, bytes, size[0] * 4, size);
            let view = texture.counted_view(&Default::default());
            self.card = Some((lens.key.clone(), view, size));
        }
        let (_, view, size) = self.card.as_ref().expect("made above");
        (view.clone(), *size)
    }

    fn job(
        &mut self,
        device: &Device,
        slot: &wgpu::TextureView,
        profiler: Option<Profiler>,
    ) -> Option<Job> {
        let lens = self.open.clone()?;
        let source = self.source.as_ref()?.0.clone();
        let (card, card_size) = self.card(device, &lens);
        let built = self.built.get_or_insert_with(|| Built::new(device));
        let params: [f32; 12] = [
            lens.at[0] as f32,
            lens.at[1] as f32,
            lens.radius as f32,
            lens.zoom as f32,
            lens.card[0] as f32,
            lens.card[1] as f32,
            lens.card[2] as f32,
            lens.card[3] as f32,
            card_size[0] as f32,
            card_size[1] as f32,
            RIM_PX,
            0.0,
        ];
        device
            .queue
            .write_buffer(&built.params, 0, bytemuck::cast_slice(&params));
        let kept = self
            .bound
            .as_ref()
            .filter(|(s, key, _)| *s == source && *key == lens.key);
        let bind = match kept {
            Some((.., bind)) => bind.clone(),
            None => {
                let resources = [
                    wgpu::BindingResource::TextureView(&source),
                    wgpu::BindingResource::TextureView(&card),
                    built.params.as_entire_binding(),
                ];
                let bind = bind_group(&device.device, LENS_PASS, &built.layout, resources);
                self.bound = Some((source, lens.key.clone(), bind.clone()));
                bind
            }
        };
        let (pipeline, slot) = (built.pipeline.clone(), slot.clone());
        Some(Box::new(move |encoder| {
            timed(&profiler, LENS_PASS, encoder, |encoder, timestamps| {
                let black = wgpu::LoadOp::Clear(wgpu::Color::BLACK);
                full_pass(
                    encoder, LENS_PASS, &slot, black, &pipeline, &bind, timestamps,
                );
            });
        }))
    }
}

pub(crate) fn jobs(
    renderer: &mut Renderer,
    device: &Device,
    slot: &wgpu::TextureView,
    size: [u32; 2],
    post: Option<&mut dyn Post>,
    after: Option<&mut dyn After>,
) -> Vec<(String, Job)> {
    let Some(source) = renderer.core.lens.source(device, size) else {
        return renderer.jobs(device, slot, post, after);
    };
    let mut jobs = renderer.jobs(device, &source, post, after);
    let profiler = renderer.profiler.clone();
    let drawn = renderer
        .core
        .lens
        .job(device, slot, profiler)
        .filter(|_| !jobs.is_empty());
    jobs.extend(drawn.map(|job| (LENS_PASS.to_string(), job)));
    jobs
}
