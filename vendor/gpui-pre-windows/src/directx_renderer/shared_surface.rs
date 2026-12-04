//! DeepBuild patch (windoliver/deepbuild#4155): a `PaintSurface` on Windows names a texture
//! another device shares by its NT handle. It is opened on this device and drawn through the
//! polychrome sprite shaders, in scene order, as one sprite whose tile is the whole texture.
//! Once drawn, the frame waits for the GPU to finish sampling it, and the reports say so.

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use windows::Win32::Foundation::HANDLE;
use windows::Win32::Graphics::Direct3D11::{
    ID3D11Device1, ID3D11Query, ID3D11ShaderResourceView, ID3D11Texture2D, D3D11_QUERY_DESC,
    D3D11_QUERY_EVENT, D3D11_TEXTURE2D_DESC,
};
use windows::core::Interface;

use super::DirectXRenderer;
use crate::gpu_surfaces::{emit, Event};
use gpui::{
    AtlasTextureId, AtlasTextureKind, AtlasTile, Bounds, Corners, DevicePixels, PaintSurface,
    PolychromeSprite, TileId, point, size,
};

static FRAMES: AtomicU64 = AtomicU64::new(0);
const GPU_WAIT: Duration = Duration::from_secs(2);

pub(super) fn draw(renderer: &mut DirectXRenderer, surfaces: &[PaintSurface]) -> Result<()> {
    let devices = renderer.devices.as_ref().context("devices missing")?;
    let shared: ID3D11Device1 = devices.device.cast()?;
    let mut sampled = Vec::with_capacity(surfaces.len());
    for surface in surfaces {
        let handle = HANDLE(surface.shared_handle as *mut std::ffi::c_void);
        let texture: ID3D11Texture2D =
            unsafe { shared.OpenSharedResource1(handle) }.context("opening a shared surface")?;
        let mut desc = D3D11_TEXTURE2D_DESC::default();
        unsafe { texture.GetDesc(&mut desc) };
        let mut view: Option<ID3D11ShaderResourceView> = None;
        unsafe {
            devices
                .device
                .CreateShaderResourceView(&texture, None, Some(&mut view))?
        };
        let sprite = PolychromeSprite {
            order: surface.order,
            pad: 0,
            tile: AtlasTile {
                texture_id: AtlasTextureId {
                    index: 0,
                    kind: AtlasTextureKind::Polychrome,
                },
                tile_id: TileId(0),
                padding: 0,
                bounds: Bounds {
                    origin: point(DevicePixels(0), DevicePixels(0)),
                    size: size(DevicePixels(desc.Width as i32), DevicePixels(desc.Height as i32)),
                },
            },
            grayscale: false.into(),
            opacity: 1.,
            bounds: surface.bounds,
            content_mask: surface.content_mask.clone(),
            corner_radii: Corners::default(),
        };
        let pipeline = &mut renderer.pipelines.shared_surfaces;
        pipeline.update_buffer(&devices.device, &devices.device_context, &[sprite])?;
        pipeline.draw_range_with_texture(
            &devices.device_context,
            std::slice::from_ref(&view),
            renderer
                .globals
                .batch_params_buffer
                .as_ref()
                .context("batch params buffer missing")?,
            std::slice::from_ref(&renderer.globals.sampler),
            0,
            1,
        )?;
        sampled.push(surface.shared_handle as u64);
    }
    let frame = FRAMES.fetch_add(1, Ordering::Relaxed) + 1;
    emit(Event::Encoded {
        frame,
        surfaces: sampled,
    });
    let started = Instant::now();
    let mut query: Option<ID3D11Query> = None;
    unsafe {
        devices.device.CreateQuery(
            &D3D11_QUERY_DESC {
                Query: D3D11_QUERY_EVENT,
                MiscFlags: 0,
            },
            Some(&mut query),
        )?
    };
    let query = query.context("no event query")?;
    unsafe {
        devices.device_context.End(&query);
        devices.device_context.Flush();
    }
    loop {
        let mut done = 0i32;
        let read = unsafe {
            devices.device_context.GetData(
                &query,
                Some(std::ptr::from_mut(&mut done).cast()),
                std::mem::size_of::<i32>() as u32,
                0,
            )
        };
        if read.is_err() || done != 0 || started.elapsed() > GPU_WAIT {
            break;
        }
        std::thread::yield_now();
    }
    emit(Event::Completed {
        frame,
        gpu_ns: started.elapsed().as_nanos() as u64,
    });
    Ok(())
}
