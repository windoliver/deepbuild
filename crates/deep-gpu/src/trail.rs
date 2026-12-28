use std::time::{Duration, Instant};

use crate::degradations::Pipelined as _;
use crate::device::Device;
use crate::encode::Job;
use crate::pixel_hash::{self, Format, PixelHash};

const SUMS_STRIDE: u64 = 256;
const GROUP: u32 = 256;
const MOST_GROUPS: u32 = 65_535;

#[derive(Clone, Debug)]
pub enum Written {
    Texture(wgpu::Texture, u32),
    Buffer(wgpu::Buffer),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Row {
    pub pass: String,
    pub reads: Vec<&'static str>,
    pub writes: Vec<(&'static str, Option<[u8; 16]>)>,
}

pub struct Step {
    pub pass: String,
    pub reads: Vec<&'static str>,
    pub writes: Vec<(&'static str, Option<Written>)>,
}

#[derive(Clone)]
struct Copied {
    source: Written,
    aspect: wgpu::TextureAspect,
    height: u32,
    padded: u32,
    row_bytes: u32,
}

impl Copied {
    fn of(written: Written) -> Option<Copied> {
        match &written {
            Written::Texture(t, layer) => {
                let format = t.format();
                let copyable = t.sample_count() == 1
                    && t.dimension() == wgpu::TextureDimension::D2
                    && t.usage().contains(wgpu::TextureUsages::COPY_SRC)
                    && *layer < t.depth_or_array_layers()
                    && format.block_dimensions() == (1, 1)
                    && (format.has_depth_aspect() || !format.is_depth_stencil_format());
                if !copyable {
                    return None;
                }
                let aspect = if format.has_depth_aspect() {
                    wgpu::TextureAspect::DepthOnly
                } else {
                    wgpu::TextureAspect::All
                };
                let row_bytes = t.width() * format.block_copy_size(Some(aspect))?;
                Some(Copied {
                    aspect,
                    height: t.height(),
                    padded: row_bytes.next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT),
                    row_bytes,
                    source: written,
                })
            }
            Written::Buffer(b) => {
                let bytes = u32::try_from(b.size()).ok()?;
                let copyable = b.usage().contains(wgpu::BufferUsages::COPY_SRC)
                    && bytes > 0
                    && bytes.is_multiple_of(4);
                copyable.then(|| Copied {
                    aspect: wgpu::TextureAspect::All,
                    height: 1,
                    padded: bytes,
                    row_bytes: bytes,
                    source: written,
                })
            }
        }
    }

    fn bytes(&self) -> u64 {
        u64::from(self.padded) * u64::from(self.height)
    }

    fn words(&self) -> [u32; 2] {
        [self.row_bytes.div_ceil(4), self.height]
    }

    fn record(&self, encoder: &mut wgpu::CommandEncoder, scratch: &wgpu::Buffer) {
        match &self.source {
            Written::Texture(texture, layer) => {
                if !self.row_bytes.is_multiple_of(4) {
                    encoder.clear_buffer(scratch, 0, Some(self.bytes()));
                }
                encoder.copy_texture_to_buffer(
                    wgpu::TexelCopyTextureInfo {
                        texture,
                        mip_level: 0,
                        origin: wgpu::Origin3d {
                            x: 0,
                            y: 0,
                            z: *layer,
                        },
                        aspect: self.aspect,
                    },
                    wgpu::TexelCopyBufferInfo {
                        buffer: scratch,
                        layout: wgpu::TexelCopyBufferLayout {
                            offset: 0,
                            bytes_per_row: Some(self.padded),
                            rows_per_image: Some(self.height),
                        },
                    },
                    wgpu::Extent3d {
                        width: texture.width(),
                        height: self.height,
                        depth_or_array_layers: 1,
                    },
                );
            }
            Written::Buffer(buffer) => {
                encoder.copy_buffer_to_buffer(buffer, 0, scratch, 0, self.bytes());
            }
        }
    }
}

struct Record {
    copied: Copied,
    scratch: wgpu::Buffer,
    results: wgpu::Buffer,
    readback: wgpu::Buffer,
    pipeline: wgpu::ComputePipeline,
    group: wgpu::BindGroup,
    entry: u64,
    groups: u32,
}

impl Record {
    fn record(&self, encoder: &mut wgpu::CommandEncoder) {
        self.copied.record(encoder, &self.scratch);
        let at = self.entry * SUMS_STRIDE;
        encoder.clear_buffer(&self.results, at, Some(16));
        {
            let mut pass = encoder.begin_compute_pass(&Default::default());
            pass.uses(&self.pipeline);
            pass.set_bind_group(0, &self.group, &[]);
            pass.dispatch_workgroups(self.groups, 1, 1);
        }
        encoder.copy_buffer_to_buffer(&self.results, at, &self.readback, self.entry * 16, 16);
    }
}

pub(crate) struct Trail {
    hash: PixelHash,
    scratch: Option<wgpu::Buffer>,
}

pub(crate) struct Pending {
    rows: Vec<Row>,
    entries: Vec<(usize, usize)>,
    readback: Option<wgpu::Buffer>,
    spent: Duration,
}

impl Trail {
    pub(crate) fn new(device: &Device) -> Trail {
        Trail {
            hash: PixelHash::new(&device.device, pixel_hash::Planted::default()),
            scratch: None,
        }
    }

    pub(crate) fn wrap(
        &mut self,
        device: &Device,
        steps: Vec<Step>,
        jobs: Vec<Job>,
    ) -> (Vec<Job>, Pending) {
        let started = Instant::now();
        let mut rows = Vec::with_capacity(steps.len());
        let mut copies: Vec<Vec<Copied>> = Vec::with_capacity(steps.len());
        let mut entries = Vec::new();
        for (r, step) in steps.into_iter().enumerate() {
            let mut copied = Vec::new();
            let mut writes = Vec::with_capacity(step.writes.len());
            for (w, (target, written)) in step.writes.into_iter().enumerate() {
                if let Some(c) = written.and_then(Copied::of) {
                    entries.push((r, w));
                    copied.push(c);
                }
                writes.push((target, None));
            }
            copies.push(copied);
            rows.push(Row {
                pass: step.pass,
                reads: step.reads,
                writes,
            });
        }
        let most = copies.iter().flatten().map(Copied::bytes).max();
        let Some(most) = most else {
            let pending = Pending {
                rows,
                entries,
                readback: None,
                spent: started.elapsed(),
            };
            return (jobs, pending);
        };
        let buffer = |label, size, usage| {
            device.device.create_buffer(&wgpu::BufferDescriptor {
                label: Some(label),
                size,
                usage,
                mapped_at_creation: false,
            })
        };
        use wgpu::BufferUsages as U;
        if self.scratch.as_ref().is_none_or(|s| s.size() < most) {
            self.scratch = Some(buffer("trail copy", most, U::STORAGE | U::COPY_DST));
        }
        let scratch = self.scratch.clone().expect("made above");
        let n = entries.len() as u64;
        let results = buffer(
            "trail sums",
            n * SUMS_STRIDE,
            U::STORAGE | U::COPY_DST | U::COPY_SRC,
        );
        let readback = buffer("trail sums back", n * 16, U::COPY_DST | U::MAP_READ);
        let pipeline = self.hash.pipeline.clone();
        let layout = pipeline.get_bind_group_layout(0);
        let mut entry = 0u64;
        let mut wrapped = Vec::with_capacity(jobs.len());
        for (job, copied) in jobs.into_iter().zip(copies) {
            let records: Vec<Record> = copied
                .into_iter()
                .map(|c| {
                    let [width, height] = c.words();
                    let count = width * height;
                    let groups = count.div_ceil(GROUP).clamp(1, MOST_GROUPS);
                    let mut params = vec![count, 1, groups * GROUP, width, c.padded / 4, 0, 0, 0];
                    params.extend(pixel_hash::seeds([width, height], Format::Rgba8));
                    let words: Vec<u8> = params.iter().flat_map(|w| w.to_le_bytes()).collect();
                    let uniform =
                        device
                            .device
                            .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                                label: Some("trail params"),
                                contents: &words,
                                usage: U::UNIFORM,
                            });
                    let group = device.device.create_bind_group(&wgpu::BindGroupDescriptor {
                        label: Some("trail hash"),
                        layout: &layout,
                        entries: &[
                            wgpu::BindGroupEntry {
                                binding: 0,
                                resource: uniform.as_entire_binding(),
                            },
                            wgpu::BindGroupEntry {
                                binding: 1,
                                resource: bound(&scratch, 0, c.bytes()),
                            },
                            wgpu::BindGroupEntry {
                                binding: 2,
                                resource: bound(&results, entry * SUMS_STRIDE, 16),
                            },
                        ],
                    });
                    let record = Record {
                        copied: c,
                        scratch: scratch.clone(),
                        results: results.clone(),
                        readback: readback.clone(),
                        pipeline: pipeline.clone(),
                        group,
                        entry,
                        groups,
                    };
                    entry += 1;
                    record
                })
                .collect();
            if records.is_empty() {
                wrapped.push(job);
            } else {
                wrapped.push(Box::new(move |encoder: &mut wgpu::CommandEncoder| {
                    job(encoder);
                    for r in &records {
                        r.record(encoder);
                    }
                }) as Job);
            }
        }
        let pending = Pending {
            rows,
            entries,
            readback: Some(readback),
            spent: started.elapsed(),
        };
        (wrapped, pending)
    }
}

impl Pending {
    pub(crate) fn read(self, device: &Device) -> (Vec<Row>, Duration) {
        let started = Instant::now();
        let Pending {
            mut rows,
            entries,
            readback,
            spent,
        } = self;
        if let Some(back) = readback {
            crate::readback::submit_to_host(&device.device, &device.queue);
            back.slice(..).map_async(wgpu::MapMode::Read, |_| {});
            if crate::wait::poll(&device.device, "trail::read").is_ok() {
                if let Ok(view) = back.slice(..).get_mapped_range() {
                    for (e, (r, w)) in entries.into_iter().enumerate() {
                        rows[r].writes[w].1 = view[e * 16..e * 16 + 16].try_into().ok();
                    }
                }
                back.unmap();
            }
        }
        (rows, spent + started.elapsed())
    }
}

fn bound(buffer: &wgpu::Buffer, offset: u64, size: u64) -> wgpu::BindingResource<'_> {
    wgpu::BindingResource::Buffer(wgpu::BufferBinding {
        buffer,
        offset,
        size: std::num::NonZeroU64::new(size),
    })
}
