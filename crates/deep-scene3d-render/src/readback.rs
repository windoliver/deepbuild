use std::sync::mpsc;

use deep_gpu::device::Device;

pub(crate) fn read_back(
    device: &Device,
    label: &str,
    size: u64,
    copy: impl FnOnce(&mut wgpu::CommandEncoder, &wgpu::Buffer),
) -> Option<wgpu::BufferView> {
    let d = &device.device;
    let staging = d.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut encoder = d.create_command_encoder(&Default::default());
    copy(&mut encoder, &staging);
    device.queue.submit([encoder.finish()]);
    let (tx, rx) = mpsc::channel();
    staging.slice(..).map_async(wgpu::MapMode::Read, move |r| {
        let _ = tx.send(r);
    });
    let _ = deep_gpu::wait::poll(d, "deep-scene3d-render::read_back");
    if !matches!(rx.try_recv(), Ok(Ok(()))) {
        return None;
    }
    staging.slice(..).get_mapped_range().ok()
}

pub(crate) fn read_back_u32(device: &Device, buffer: &wgpu::Buffer) -> u32 {
    read_back(device, "scene3d cull count", 4, |e, staging| {
        e.copy_buffer_to_buffer(buffer, 0, staging, 0, 4)
    })
    .map_or(0, |b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
}

pub(crate) fn read_texture(
    device: &Device,
    texture: &wgpu::Texture,
    size: [u32; 2],
    texel: u32,
) -> Option<Vec<u8>> {
    read_level(device, texture, 0, size, texel)
}

pub(crate) fn read_level(
    device: &Device,
    texture: &wgpu::Texture,
    level: u32,
    size: [u32; 2],
    texel: u32,
) -> Option<Vec<u8>> {
    read_layer(device, texture, [level, 0], size, texel)
}

pub(crate) fn read_layer(
    device: &Device,
    texture: &wgpu::Texture,
    [level, layer]: [u32; 2],
    size: [u32; 2],
    texel: u32,
) -> Option<Vec<u8>> {
    let row = size[0] * texel;
    let padded =
        row.div_ceil(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT) * wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
    let bytes = u64::from(padded) * u64::from(size[1]);
    let data = read_back(device, "scene3d read back", bytes, |encoder, staging| {
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture,
                mip_level: level,
                origin: wgpu::Origin3d {
                    x: 0,
                    y: 0,
                    z: layer,
                },
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: staging,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(padded),
                    rows_per_image: Some(size[1]),
                },
            },
            crate::extent(size),
        );
    })?;
    let mut out = Vec::with_capacity((row * size[1]) as usize);
    for y in 0..size[1] as usize {
        let start = y * padded as usize;
        out.extend_from_slice(&data[start..start + row as usize]);
    }
    Some(out)
}
