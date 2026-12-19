use crate::counted::{Queue, Wgpu};

pub trait Submits {
    fn submit_alone(&self, buffer: wgpu::CommandBuffer);
}

impl Submits for wgpu::Queue {
    fn submit_alone(&self, buffer: wgpu::CommandBuffer) {
        self.submit([buffer]);
    }
}

impl Submits for Queue {
    fn submit_alone(&self, buffer: wgpu::CommandBuffer) {
        self.submit([buffer]);
    }
}

pub fn resolve_after_passes(
    device: &wgpu::Device,
    queue: &impl Submits,
    wait: &str,
    resolve: impl FnOnce(&mut wgpu::CommandEncoder),
) {
    let _ = crate::wait::poll(device, wait);
    let mut encoder = device.create_command_encoder(&Default::default());
    resolve(&mut encoder);
    queue.submit_alone(encoder.finish());
}

pub fn span(begin: u64, end: u64) -> Option<u64> {
    (begin > 0 && end > begin).then(|| end - begin)
}

#[derive(Clone, Debug)]
pub struct Stamps {
    pub set: wgpu::QuerySet,
    resolve: wgpu::Buffer,
    read: wgpu::Buffer,
}

impl Stamps {
    pub fn new(device: &Wgpu, label: &str, count: u32) -> Stamps {
        let set = device.create_query_set(&wgpu::QuerySetDescriptor {
            label: Some(label),
            ty: wgpu::QueryType::Timestamp,
            count,
        });
        let buffer = |usage| {
            device.create_buffer(&wgpu::BufferDescriptor {
                label: Some(label),
                size: u64::from(count) * 8,
                usage,
                mapped_at_creation: false,
            })
        };
        Stamps {
            set,
            resolve: buffer(wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC),
            read: buffer(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST),
        }
    }

    pub fn read(
        &self,
        device: &wgpu::Device,
        queue: &impl Submits,
        count: u32,
        wait: &str,
    ) -> Option<Vec<u64>> {
        if count == 0 {
            return Some(Vec::new());
        }
        resolve_after_passes(device, queue, wait, |encoder| {
            self.resolve_in(encoder, count)
        });
        self.mapped(device, queue, count, wait)
    }

    pub fn planted_resolve_in_pass_encoder(&self, encoder: &mut wgpu::CommandEncoder, count: u32) {
        self.resolve_in(encoder, count);
    }

    fn resolve_in(&self, encoder: &mut wgpu::CommandEncoder, count: u32) {
        encoder.resolve_query_set(&self.set, 0..count, &self.resolve, 0);
        encoder.copy_buffer_to_buffer(&self.resolve, 0, &self.read, 0, u64::from(count) * 8);
    }

    pub fn mapped(
        &self,
        device: &wgpu::Device,
        queue: &impl Submits,
        count: u32,
        wait: &str,
    ) -> Option<Vec<u64>> {
        crate::readback::submit_to_host(device, queue);
        let slice = self.read.slice(..u64::from(count) * 8);
        slice.map_async(wgpu::MapMode::Read, |_| {});
        let _ = crate::wait::poll(device, wait);
        let ticks = slice.get_mapped_range().ok().map(|data| {
            data.as_chunks::<8>()
                .0
                .iter()
                .map(|b| u64::from_le_bytes(*b))
                .collect()
        });
        self.read.unmap();
        ticks
    }

    pub fn spans(
        &self,
        device: &wgpu::Device,
        queue: &impl Submits,
        passes: u32,
        wait: &str,
    ) -> Option<Vec<Option<[u64; 2]>>> {
        let ticks = self.read(device, queue, 2 * passes, wait)?;
        Some(
            ticks
                .as_chunks::<2>()
                .0
                .iter()
                .map(|&[begin, end]| span(begin, end).map(|_| [begin, end]))
                .collect(),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::span;

    #[test]
    fn an_unwritten_begin_or_an_end_at_or_before_its_begin_is_missing_and_never_zero() {
        assert_eq!(span(100, 100), None);
        assert_eq!(span(100, 40), None);
        assert_eq!(span(0, 0), None);
        assert_eq!(span(0, 5), None);
        assert_eq!(span(100, 101), Some(1));
    }
}
