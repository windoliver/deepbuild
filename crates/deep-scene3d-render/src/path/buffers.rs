use bytemuck::Pod;
use deep_gpu::counted::Wgpu;
use deep_gpu::device::Device;

pub fn unpacked<T: Pod>(bytes: &[u8]) -> Vec<T> {
    bytes
        .chunks_exact(std::mem::size_of::<T>())
        .map(bytemuck::pod_read_unaligned)
        .collect()
}

pub(crate) fn storage(
    d: &Wgpu,
    label: &str,
    bytes: &[u8],
    extra: wgpu::BufferUsages,
) -> wgpu::Buffer {
    let padded;
    let contents = if bytes.len() < 16 {
        padded = [bytes, &[0u8; 16][..16 - bytes.len()]].concat();
        &padded[..]
    } else {
        bytes
    };
    deep_gpu::alloc::outside(|| {
        d.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(label),
            contents,
            usage: wgpu::BufferUsages::STORAGE | extra,
        })
    })
}

pub(super) fn blank(d: &Wgpu, label: &str, size: u64, usage: wgpu::BufferUsages) -> wgpu::Buffer {
    deep_gpu::alloc::outside(|| {
        d.create_buffer(&wgpu::BufferDescriptor {
            label: Some(label),
            size: size.max(16),
            usage,
            mapped_at_creation: false,
        })
    })
}

pub fn read_back<T: Pod>(device: &Device, buffer: &wgpu::Buffer, offset: u64, size: u64) -> Vec<T> {
    let d = &device.device;
    let staging = blank(
        d,
        "scene3d path read back",
        size,
        wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
    );
    let mut encoder = d.create_command_encoder(&Default::default());
    encoder.copy_buffer_to_buffer(buffer, offset, &staging, 0, size);
    deep_gpu::readback::submit(d, &device.queue, encoder);
    let slice = staging.slice(..size);
    slice.map_async(wgpu::MapMode::Read, |_| {});
    let _ = deep_gpu::wait::poll(d, "scene3d path read back");
    let values = (slice.get_mapped_range())
        .map(|v| unpacked(&v))
        .unwrap_or_default();
    staging.unmap();
    values
}
