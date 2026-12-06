use crate::counted::CountedView as _;
use std::sync::{Arc, Mutex};

use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, GENERIC_ALL, HANDLE};
use windows::Win32::Graphics::Direct3D12::{
    ID3D12Resource, D3D12_HEAP_FLAG_SHARED, D3D12_HEAP_PROPERTIES, D3D12_HEAP_TYPE_DEFAULT,
    D3D12_RESOURCE_DESC, D3D12_RESOURCE_DIMENSION_TEXTURE2D,
    D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET, D3D12_RESOURCE_FLAG_ALLOW_SIMULTANEOUS_ACCESS,
    D3D12_RESOURCE_STATE_COMMON, D3D12_TEXTURE_LAYOUT_UNKNOWN,
};
use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_SAMPLE_DESC};

use super::{padded_row, Device, Handoff, Shown, FORMAT};

pub struct Shared {
    size: [u32; 2],
    held: Held,
}

enum Held {
    Texture(Texture),
    Memory(Mutex<Vec<u8>>),
}

struct Texture {
    handle: HANDLE,
    texture: wgpu::Texture,
    device: wgpu::Device,
    queue: wgpu::Queue,
}

unsafe impl Send for Shared {}
unsafe impl Sync for Shared {}

impl Drop for Texture {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.handle) };
    }
}

impl Shared {
    pub fn copied(device: &Device, size: [u32; 2]) -> Result<Arc<Shared>, String> {
        if unsafe { device.device.as_hal::<wgpu::hal::api::Dx12>() }.is_some() {
            return Shared::new(device, size);
        }
        Ok(Arc::new(Shared {
            size,
            held: Held::Memory(Mutex::new(vec![0; (size[0] * size[1] * 4) as usize])),
        }))
    }

    pub fn new(device: &Device, size: [u32; 2]) -> Result<Arc<Shared>, String> {
        let resource = committed(device, size)?;
        let hal = unsafe { device.device.as_hal::<wgpu::hal::api::Dx12>() }
            .ok_or("the GPU device isn't a Direct3D 12 device")?;
        let handle = unsafe {
            hal.raw_device()
                .CreateSharedHandle(&resource, None, GENERIC_ALL.0, PCWSTR::null())
        }
        .map_err(|e| format!("no shared handle for a slot: {e}"))?;
        drop(hal);
        let extent = wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        };
        let raw = unsafe {
            wgpu::hal::dx12::Device::texture_from_raw(
                resource,
                FORMAT,
                wgpu::TextureDimension::D2,
                extent,
                1,
                1,
            )
        };
        let texture = unsafe {
            device
                .device
                .create_texture_from_hal::<wgpu::hal::api::Dx12>(
                    raw,
                    &wgpu::TextureDescriptor {
                        label: Some("deep-gpu shared slot"),
                        size: extent,
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: FORMAT,
                        usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                            | wgpu::TextureUsages::TEXTURE_BINDING
                            | wgpu::TextureUsages::COPY_SRC
                            | wgpu::TextureUsages::COPY_DST,
                        view_formats: &[],
                    },
                    wgpu::TextureUses::UNINITIALIZED,
                )
        };
        Ok(Arc::new(Shared {
            size,
            held: Held::Texture(Texture {
                handle,
                texture,
                device: (*device.device).clone(),
                queue: (*device.queue).clone(),
            }),
        }))
    }

    pub fn handle(&self) -> Option<isize> {
        match &self.held {
            Held::Texture(t) => Some(t.handle.0 as isize),
            Held::Memory(_) => None,
        }
    }

    pub fn write(&self, bgra: &[u8]) {
        match &self.held {
            Held::Texture(t) => t.write(self.size, bgra),
            Held::Memory(m) => m
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .copy_from_slice(bgra),
        }
    }

    pub fn read(&self) -> Vec<u8> {
        match &self.held {
            Held::Texture(t) => t.read(self.size),
            Held::Memory(m) => m.lock().unwrap_or_else(|e| e.into_inner()).clone(),
        }
    }
}

impl Texture {
    fn write(&self, size: [u32; 2], bgra: &[u8]) {
        self.queue.write_texture(
            self.texture.as_image_copy(),
            bgra,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(size[0] * 4),
                rows_per_image: Some(size[1]),
            },
            self.texture.size(),
        );
        self.queue.submit([]);
        let _ = crate::wait::poll(&self.device, "surface::windows::write");
    }

    fn read(&self, size: [u32; 2]) -> Vec<u8> {
        let padded = padded_row(size[0]);
        let buffer = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("deep-gpu shared slot read back"),
            size: u64::from(padded) * u64::from(size[1]),
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        encoder.copy_texture_to_buffer(
            self.texture.as_image_copy(),
            wgpu::TexelCopyBufferInfo {
                buffer: &buffer,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(padded),
                    rows_per_image: Some(size[1]),
                },
            },
            self.texture.size(),
        );
        self.queue.submit([encoder.finish()]);
        let slice = buffer.slice(..);
        slice.map_async(wgpu::MapMode::Read, |_| {});
        if crate::wait::poll(&self.device, "surface::windows::read").is_err() {
            return Vec::new();
        }
        let Ok(data) = slice.get_mapped_range() else {
            return Vec::new();
        };
        let row = (size[0] * 4) as usize;
        data.chunks_exact(padded as usize)
            .take(size[1] as usize)
            .flat_map(|r| r[..row].iter().copied())
            .collect()
    }
}

fn committed(device: &Device, size: [u32; 2]) -> Result<ID3D12Resource, String> {
    let hal = unsafe { device.device.as_hal::<wgpu::hal::api::Dx12>() }
        .ok_or("the GPU device isn't a Direct3D 12 device")?;
    let heap = D3D12_HEAP_PROPERTIES {
        Type: D3D12_HEAP_TYPE_DEFAULT,
        ..Default::default()
    };
    let desc = D3D12_RESOURCE_DESC {
        Dimension: D3D12_RESOURCE_DIMENSION_TEXTURE2D,
        Alignment: 0,
        Width: u64::from(size[0]),
        Height: size[1],
        DepthOrArraySize: 1,
        MipLevels: 1,
        Format: DXGI_FORMAT_B8G8R8A8_UNORM,
        SampleDesc: DXGI_SAMPLE_DESC {
            Count: 1,
            Quality: 0,
        },
        Layout: D3D12_TEXTURE_LAYOUT_UNKNOWN,
        Flags: D3D12_RESOURCE_FLAG_ALLOW_RENDER_TARGET
            | D3D12_RESOURCE_FLAG_ALLOW_SIMULTANEOUS_ACCESS,
    };
    let mut resource: Option<ID3D12Resource> = None;
    unsafe {
        hal.raw_device().CreateCommittedResource(
            &heap,
            D3D12_HEAP_FLAG_SHARED,
            &desc,
            D3D12_RESOURCE_STATE_COMMON,
            None,
            &mut resource,
        )
    }
    .map_err(|e| format!("no shared slot of {size:?}: {e}"))?;
    resource.ok_or_else(|| format!("no shared slot of {size:?}"))
}

pub struct ZeroCopy {
    shared: Arc<Shared>,
    view: wgpu::TextureView,
}

impl ZeroCopy {
    pub fn new(device: &Device, size: [u32; 2]) -> Result<Self, String> {
        let shared = Shared::new(device, size)?;
        let Held::Texture(t) = &shared.held else {
            return Err("no zero-copy handoff on this device".into());
        };
        let view = t.texture.counted_view(&Default::default());
        Ok(Self { shared, view })
    }
}

impl Handoff for ZeroCopy {
    fn size(&self) -> [u32; 2] {
        self.shared.size
    }

    fn target(&self) -> &wgpu::TextureView {
        &self.view
    }

    fn needs_after_render(&self) -> bool {
        false
    }

    fn after_render(&self, _: &mut wgpu::CommandEncoder) {}

    fn finish(&self, _: &Device) -> Result<(), String> {
        Ok(())
    }

    fn shown(&self) -> Shown {
        self.shared.clone()
    }

    fn read(&self) -> Vec<u8> {
        self.shared.read()
    }
}
