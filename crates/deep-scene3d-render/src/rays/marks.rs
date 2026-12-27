use deep_gpu::degradations::Pipelined as _;

const SHADER: &str = include_str!("marks.wgsl");

#[derive(Clone)]
pub(crate) struct Marks {
    before: (wgpu::ComputePipeline, wgpu::BindGroup),
    after: wgpu::ComputePipeline,
    sink: wgpu::Buffer,
}

impl Marks {
    pub(crate) fn new(d: &deep_gpu::counted::Wgpu) -> Marks {
        let module = d.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some(super::BUILD_PASS),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let pipeline = |entry| {
            d.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some(super::BUILD_PASS),
                layout: None,
                module: &module,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                cache: None,
            })
        };
        let (before, after) = (pipeline("before"), pipeline("after"));
        let sink = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(super::BUILD_PASS),
            size: 16,
            usage: wgpu::BufferUsages::STORAGE,
            mapped_at_creation: false,
        });
        let group = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(super::BUILD_PASS),
            layout: &before.get_bind_group_layout(0),
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: sink.as_entire_binding(),
            }],
        });
        Marks {
            before: (before, group),
            after,
            sink,
        }
    }

    pub(crate) fn around(
        &self,
        d: &deep_gpu::counted::Wgpu,
        built: &wgpu::Tlas,
        before: bool,
    ) -> Around {
        let group = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(super::BUILD_PASS),
            layout: &self.after.get_bind_group_layout(0),
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: self.sink.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: built.as_binding(),
                },
            ],
        });
        let after = (self.after.clone(), group);
        Around(match before {
            true => [after.clone(), after],
            false => [self.before.clone(), after],
        })
    }
}

#[derive(Clone)]
pub(crate) struct Around([(wgpu::ComputePipeline, wgpu::BindGroup); 2]);

impl Around {
    pub(crate) fn time(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        stamps: Option<&wgpu::RenderPassTimestampWrites<'_>>,
        build: impl FnOnce(&mut wgpu::CommandEncoder),
    ) {
        let edge = |encoder: &mut wgpu::CommandEncoder, k: usize| {
            let Some(w) = stamps else { return };
            deep_gpu::counted::compute_pass();
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                label: Some(super::BUILD_PASS),
                timestamp_writes: Some(wgpu::ComputePassTimestampWrites {
                    query_set: w.query_set,
                    beginning_of_pass_write_index: w
                        .beginning_of_pass_write_index
                        .filter(|_| k == 0),
                    end_of_pass_write_index: w.end_of_pass_write_index.filter(|_| k == 1),
                }),
            });
            let (pipeline, group) = &self.0[k];
            pass.uses(pipeline);
            pass.set_bind_group(0, group, &[]);
            pass.dispatch_workgroups(1, 1, 1);
        };
        edge(encoder, 0);
        build(encoder);
        edge(encoder, 1);
    }
}
