use deep_gpu::device::Device;

pub struct Words {
    buffer: wgpu::Buffer,
    spans: Vec<(u64, u64)>,
    last: Vec<u8>,
}

impl Words {
    fn laid_out(device: &Device, label: &str, blocks: &[&[u8]]) -> Words {
        let limits = device.device.limits();
        let align = u64::from(
            limits
                .min_uniform_buffer_offset_alignment
                .max(limits.min_storage_buffer_offset_alignment),
        );
        let mut end = 0u64;
        let spans: Vec<(u64, u64)> = blocks
            .iter()
            .map(|block| {
                let at = end.next_multiple_of(align);
                end = at + block.len() as u64;
                (at, block.len() as u64)
            })
            .collect();
        let buffer = device.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some(label),
            size: end.max(4).next_multiple_of(4),
            usage: wgpu::BufferUsages::UNIFORM
                | wgpu::BufferUsages::STORAGE
                | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Words {
            buffer,
            spans,
            last: Vec::new(),
        }
    }

    fn lays_out(&self, blocks: &[&[u8]]) -> bool {
        self.spans.len() == blocks.len()
            && (self.spans.iter().zip(blocks)).all(|(span, block)| span.1 == block.len() as u64)
    }

    fn write(&mut self, queue: &deep_gpu::counted::Queue, blocks: &[&[u8]]) {
        let fresh = self.last.is_empty();
        if fresh {
            self.last = vec![0; self.buffer.size() as usize];
        }
        let mut changed: Option<(usize, usize)> = None;
        for (&(at, len), block) in self.spans.iter().zip(blocks) {
            let at = at as usize;
            let held = &mut self.last[at..at + len as usize];
            let differs = |(a, b): (&[u8], &[u8])| fresh || a != b;
            let words = || held.chunks(4).zip(block.chunks(4));
            let Some(first) = words().position(differs) else {
                continue;
            };
            let after = words().count() - words().rev().position(differs).unwrap_or(0);
            let span = (at + first * 4, (at + after * 4).min(at + block.len()));
            changed = Some(changed.map_or(span, |(from, to)| (from.min(span.0), to.max(span.1))));
            held.copy_from_slice(block);
        }
        if let Some((from, to)) = changed {
            queue.write_buffer(&self.buffer, from as u64, &self.last[from..to]);
        }
    }

    pub fn binding(&self, block: usize) -> wgpu::BindingResource<'_> {
        let (offset, size) = self.spans[block];
        wgpu::BindingResource::Buffer(wgpu::BufferBinding {
            buffer: &self.buffer,
            offset,
            size: wgpu::BufferSize::new(size),
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Bind {
    Buffer(wgpu::Buffer),
    View(wgpu::TextureView),
    Layout(wgpu::BindGroupLayout),
    Shape(u32),
}

pub struct Slot<G> {
    words: Words,
    binds: Vec<Bind>,
    pub groups: G,
}

impl<G> Slot<G> {
    pub fn views(&self) -> Vec<wgpu::TextureView> {
        let views = self.binds.iter().filter_map(|b| match b {
            Bind::View(v) => Some(v.clone()),
            _ => None,
        });
        views.collect()
    }

    pub fn fill(
        device: &Device,
        held: Option<Slot<G>>,
        label: &str,
        blocks: &[&[u8]],
        binds: Vec<Bind>,
        group: impl FnOnce(&Words) -> G,
    ) -> Slot<G> {
        let mut slot = match held.filter(|s| s.words.lays_out(blocks)) {
            Some(s) if s.binds == binds => s,
            Some(s) => Slot {
                groups: group(&s.words),
                words: s.words,
                binds,
            },
            None => {
                let words = Words::laid_out(device, label, blocks);
                Slot {
                    groups: group(&words),
                    words,
                    binds,
                }
            }
        };
        slot.words.write(&device.queue, blocks);
        slot
    }
}

pub fn regroup(
    held: &mut Option<(Vec<Bind>, wgpu::BindGroup)>,
    binds: Vec<Bind>,
    group: impl FnOnce() -> wgpu::BindGroup,
) -> wgpu::BindGroup {
    if held.as_ref().is_none_or(|(bound, _)| *bound != binds) {
        *held = Some((binds, group()));
    }
    held.as_ref().expect("held above").1.clone()
}
