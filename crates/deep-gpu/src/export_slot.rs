use crate::device::Device;
use crate::surface::FORMAT;
use objc2_core_foundation::{CFDictionary, CFRetained, CFString, CFType};
use objc2_core_video::{
    kCVPixelBufferIOSurfacePropertiesKey, kCVPixelBufferMetalCompatibilityKey,
    kCVPixelFormatType_32BGRA, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, kCVReturnSuccess,
    CVPixelBuffer, CVPixelBufferCreate, CVPixelBufferGetIOSurface,
};
use objc2_metal::{
    MTLDevice as _, MTLPixelFormat, MTLStorageMode, MTLTextureDescriptor, MTLTextureType,
    MTLTextureUsage,
};
use std::ptr::NonNull;

type Buffer = CFRetained<CVPixelBuffer>;

fn pixel_buffer_of(size: [u32; 2], format: u32) -> Result<Buffer, String> {
    let empty = CFDictionary::<CFString, CFType>::from_slices(&[], &[]);
    let yes = objc2_core_foundation::CFBoolean::new(true);
    let (surface_key, metal_key) = unsafe {
        (
            kCVPixelBufferIOSurfacePropertiesKey,
            kCVPixelBufferMetalCompatibilityKey,
        )
    };
    let attrs = CFDictionary::<CFString, CFType>::from_slices(
        &[surface_key, metal_key],
        &[empty.as_ref(), yes.as_ref()],
    );
    let mut out = std::ptr::null_mut();
    let status = unsafe {
        CVPixelBufferCreate(
            None,
            size[0] as usize,
            size[1] as usize,
            format,
            Some(attrs.as_opaque()),
            NonNull::from(&mut out),
        )
    };
    if status != kCVReturnSuccess {
        return Err(format!("CVPixelBufferCreate failed: {status}"));
    }
    let out = NonNull::new(out).ok_or("CVPixelBufferCreate returned null")?;
    Ok(unsafe { CFRetained::from_raw(out) })
}

fn aliased(
    device: &Device,
    size: [u32; 2],
    usage: wgpu::TextureUsages,
) -> Result<(Buffer, wgpu::Texture), String> {
    let buffer = pixel_buffer_of(size, kCVPixelFormatType_32BGRA)?;
    let texture = plane(
        device,
        &buffer,
        0,
        (MTLPixelFormat::BGRA8Unorm, FORMAT),
        size,
        usage,
    )?;
    Ok((buffer, texture))
}

fn plane(
    device: &Device,
    buffer: &CVPixelBuffer,
    index: usize,
    (metal, format): (MTLPixelFormat, wgpu::TextureFormat),
    size: [u32; 2],
    usage: wgpu::TextureUsages,
) -> Result<wgpu::Texture, String> {
    let surface = CVPixelBufferGetIOSurface(Some(buffer)).ok_or("pixel buffer has no IOSurface")?;
    let texture = unsafe {
        let hal = device
            .device
            .as_hal::<wgpu::hal::api::Metal>()
            .ok_or("not a Metal device")?;
        let desc = MTLTextureDescriptor::texture2DDescriptorWithPixelFormat_width_height_mipmapped(
            metal,
            size[0] as usize,
            size[1] as usize,
            false,
        );
        desc.setUsage(MTLTextureUsage::RenderTarget | MTLTextureUsage::ShaderRead);
        desc.setStorageMode(MTLStorageMode::Shared);
        let raw = hal
            .raw_device()
            .newTextureWithDescriptor_iosurface_plane(&desc, &surface, index)
            .ok_or("Metal refused the IOSurface texture")?;
        let hal_texture = wgpu::hal::metal::Device::texture_from_raw(
            raw,
            format,
            MTLTextureType::Type2D,
            1,
            1,
            wgpu::hal::CopyExtent {
                width: size[0],
                height: size[1],
                depth: 1,
            },
            None,
        );
        device
            .device
            .create_texture_from_hal::<wgpu::hal::api::Metal>(
                hal_texture,
                &wgpu::TextureDescriptor {
                    label: Some("deep-gpu IOSurface slot"),
                    size: wgpu::Extent3d {
                        width: size[0],
                        height: size[1],
                        depth_or_array_layers: 1,
                    },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format,
                    usage,
                    view_formats: &[],
                },
                wgpu::TextureUses::UNINITIALIZED,
            )
    };
    Ok(texture)
}

pub struct PlanesSlot {
    buffer: Buffer,
    luma: wgpu::Texture,
    chroma: wgpu::Texture,
}

unsafe impl Send for PlanesSlot {}

impl PlanesSlot {
    pub fn new(device: &Device, size: [u32; 2]) -> Result<Self, String> {
        let buffer = pixel_buffer_of(size, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange)?;
        let usage = wgpu::TextureUsages::COPY_DST;
        let luma = (MTLPixelFormat::R8Unorm, wgpu::TextureFormat::R8Unorm);
        let chroma = (MTLPixelFormat::RG8Unorm, wgpu::TextureFormat::Rg8Unorm);
        Ok(Self {
            luma: plane(device, &buffer, 0, luma, size, usage)?,
            chroma: plane(device, &buffer, 1, chroma, size.map(|s| s / 2), usage)?,
            buffer,
        })
    }

    pub fn surface(&self) -> *mut std::ffi::c_void {
        CVPixelBufferGetIOSurface(Some(&self.buffer)).map_or(std::ptr::null_mut(), |s| {
            CFRetained::as_ptr(&s).as_ptr().cast()
        })
    }

    pub fn planes(&self) -> (&wgpu::Texture, &wgpu::Texture) {
        (&self.luma, &self.chroma)
    }
}

pub struct Slot {
    size: [u32; 2],
    buffer: Buffer,
    texture: wgpu::Texture,
}

unsafe impl Send for Slot {}

impl Slot {
    pub fn new(device: &Device, size: [u32; 2]) -> Result<Self, String> {
        let usage = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_DST;
        let (buffer, texture) = aliased(device, size, usage)?;
        Ok(Self {
            size,
            buffer,
            texture,
        })
    }

    pub fn surface(&self) -> *mut std::ffi::c_void {
        CVPixelBufferGetIOSurface(Some(&self.buffer)).map_or(std::ptr::null_mut(), |s| {
            CFRetained::as_ptr(&s).as_ptr().cast()
        })
    }

    pub fn take(&self, device: &Device, from: &wgpu::Buffer) {
        let [w, h] = self.size;
        let mut encoder = device.device.create_command_encoder(&Default::default());
        encoder.copy_buffer_to_texture(
            wgpu::TexelCopyBufferInfo {
                buffer: from,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(w * 4),
                    rows_per_image: Some(h),
                },
            },
            self.texture.as_image_copy(),
            wgpu::Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
        );
        let sent = device.queue.submit([encoder.finish()]);
        let _ = crate::wait::poll_until(&device.device, sent, "slot copy");
    }

    pub fn fill(&self, device: &Device, bgra: &[u8]) {
        let [w, h] = self.size;
        device.queue.write_texture(
            self.texture.as_image_copy(),
            bgra,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(w * 4),
                rows_per_image: Some(h),
            },
            wgpu::Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
        );
        let sent = device.queue.submit(std::iter::empty());
        let _ = crate::wait::poll_until(&device.device, sent, "slot fill");
    }
}
