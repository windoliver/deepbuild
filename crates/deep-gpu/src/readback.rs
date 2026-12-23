pub fn to_host(device: &wgpu::Device) -> Option<wgpu::CommandBuffer> {
    host_barrier(device)
}

pub fn submit_to_host(device: &wgpu::Device, queue: &impl crate::stamps::Submits) {
    if let Some(barrier) = to_host(device) {
        queue.submit_alone(barrier);
    }
}

pub fn submit(
    device: &wgpu::Device,
    queue: &crate::counted::Queue,
    encoder: wgpu::CommandEncoder,
) -> wgpu::SubmissionIndex {
    queue.submit([encoder.finish()].into_iter().chain(to_host(device)))
}

pub fn mapped(device: &wgpu::Device, buffer: &wgpu::Buffer, wait: &str) -> Vec<u8> {
    buffer.slice(..).map_async(wgpu::MapMode::Read, |_| {});
    let _ = crate::wait::poll(device, wait);
    let bytes = buffer
        .slice(..)
        .get_mapped_range()
        .map(|view| view.to_vec())
        .unwrap_or_default();
    buffer.unmap();
    bytes
}

#[cfg(target_os = "linux")]
fn host_barrier(device: &wgpu::Device) -> Option<wgpu::CommandBuffer> {
    use ash::vk;
    let raw = unsafe { device.as_hal::<wgpu::hal::api::Vulkan>() }?
        .raw_device()
        .clone();
    let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
        label: Some("readback host barrier"),
    });
    unsafe {
        encoder.as_hal_mut::<wgpu::hal::api::Vulkan, _, _>(|hal| {
            let Some(hal) = hal else {
                return;
            };
            let writes = vk::MemoryBarrier::default()
                .src_access_mask(vk::AccessFlags::MEMORY_WRITE)
                .dst_access_mask(vk::AccessFlags::HOST_READ);
            raw.cmd_pipeline_barrier(
                hal.raw_handle(),
                vk::PipelineStageFlags::ALL_COMMANDS,
                vk::PipelineStageFlags::HOST,
                vk::DependencyFlags::empty(),
                &[writes],
                &[],
                &[],
            );
        })
    };
    Some(encoder.finish())
}

#[cfg(not(target_os = "linux"))]
fn host_barrier(_: &wgpu::Device) -> Option<wgpu::CommandBuffer> {
    None
}

#[cfg(test)]
mod tests {
    use super::to_host;
    use crate::device::open_gpu_or_blocked;
    use wgpu::util::DeviceExt;

    #[test]
    fn every_readback_reads_what_its_copy_wrote() {
        let gpu = open_gpu_or_blocked();
        let dev = gpu.device();
        let (device, queue): (&wgpu::Device, &wgpu::Queue) = (&dev.device, &dev.queue);
        let words = 262_144usize;
        let mut wrong = Vec::new();
        for run in 0..6000u32 {
            let want: Vec<u32> = (0..words as u32)
                .map(|k| run.wrapping_mul(0x9e37_79b9) ^ k)
                .collect();
            let bytes: Vec<u8> = want.iter().flat_map(|w| w.to_le_bytes()).collect();
            let src = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some("readback source"),
                contents: &bytes,
                usage: wgpu::BufferUsages::COPY_SRC,
            });
            let back = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("readback"),
                size: bytes.len() as u64,
                usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
                mapped_at_creation: false,
            });
            let mut encoder = device.create_command_encoder(&Default::default());
            encoder.copy_buffer_to_buffer(&src, 0, &back, 0, bytes.len() as u64);
            let sent = queue.submit([encoder.finish()].into_iter().chain(to_host(device)));
            back.slice(..).map_async(wgpu::MapMode::Read, |_| {});
            crate::wait::poll_until(device, sent, "readback test").expect("the copy finishes");
            let read = back
                .slice(..)
                .get_mapped_range()
                .expect("the readback maps");
            let differ = read
                .as_chunks::<4>()
                .0
                .iter()
                .zip(&want)
                .filter(|(got, want)| u32::from_le_bytes(**got) != **want)
                .count();
            drop(read);
            back.unmap();
            if differ > 0 {
                wrong.push((run, differ));
            }
        }
        assert!(
            wrong.is_empty(),
            "readbacks of 6000 copies that read other words than the copy wrote (run, words): {wrong:?}"
        );
    }
}
