//! A slot's storage on the app's one device (canvas primitives: GPU surface, `path: zero_copy |
//! copy`). Both hold premultiplied BGRA8, tagged sRGB, in a texture the shell samples in place in
//! its own frame: zero copy renders straight into it; the copy path also reads each frame back
//! through memory, for checks that read every frame's bytes.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use crate::counted::CountedView as _;
use crate::device::Device;

/// The format every slot holds: BGRA8, premultiplied, its values sRGB-encoded.
pub const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Bgra8Unorm;

/// #231: each four-byte pixel's red and blue bytes swapped in place, RGBA8 to BGRA8 or back. An
/// export does it to every frame it draws through memory, so it lives where every profile
/// builds at release speed.
pub fn swap_red_blue(px: &mut [u8]) {
    for p in px.as_chunks_mut::<4>().0 {
        p.swap(0, 2);
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Path {
    ZeroCopy,
    Copy,
}

impl Path {
    pub fn name(self) -> &'static str {
        match self {
            Path::ZeroCopy => "zero_copy",
            Path::Copy => "copy",
        }
    }
}

/// What the shell samples for a slot: its texture on the app's device, and the identity the
/// shell's frame report names it by.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Shown {
    id: u64,
    view: wgpu::TextureView,
}

impl Shown {
    pub fn new(texture: &wgpu::Texture) -> Shown {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        Shown {
            id: NEXT.fetch_add(1, Ordering::Relaxed),
            view: texture.counted_view(&Default::default()),
        }
    }

    pub fn id(&self) -> u64 {
        self.id
    }

    pub fn view(&self) -> &wgpu::TextureView {
        &self.view
    }
}

/// One slot's storage on one path: the surface seam each platform fills (#140).
pub trait Handoff: Send {
    fn size(&self) -> [u32; 2];
    /// The view a frame renders into.
    fn target(&self) -> &wgpu::TextureView;
    /// Whether `after_render` encodes GPU work (the copy path's read-back); zero copy needs none.
    fn needs_after_render(&self) -> bool {
        true
    }
    /// Encoded after the frame's passes: the copy path's read back.
    fn after_render(&self, encoder: &mut wgpu::CommandEncoder);
    /// Once the GPU signalled the frame done, before the slot is ready: the copy path maps its
    /// read-back and keeps the bytes. Runs on the render thread.
    fn finish(&self, device: &Device) -> Result<(), String>;
    /// What the shell samples.
    fn shown(&self) -> Shown;
    /// The slot's bytes, tightly packed BGRA, as the shell samples them.
    fn read(&self) -> Vec<u8>;
}

pub fn allocate(device: &Device, path: Path, size: [u32; 2]) -> Result<Box<dyn Handoff>, String> {
    match path {
        Path::ZeroCopy => Ok(Box::new(ZeroCopy::new(device, size))),
        Path::Copy => Ok(Box::new(Copy::new(device, size))),
    }
}

/// Rows of a read-back buffer are padded to wgpu's copy alignment.
pub(crate) fn padded_row(width: u32) -> u32 {
    let row = width * 4;
    row.div_ceil(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT) * wgpu::COPY_BYTES_PER_ROW_ALIGNMENT
}

fn texture(device: &Device, size: [u32; 2]) -> wgpu::Texture {
    device.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("deep-gpu slot"),
        size: wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: FORMAT,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
    })
}

fn encode_copy_out(
    encoder: &mut wgpu::CommandEncoder,
    texture: &wgpu::Texture,
    buffer: &wgpu::Buffer,
    size: [u32; 2],
) {
    encoder.copy_texture_to_buffer(
        wgpu::TexelCopyTextureInfo {
            texture,
            mip_level: 0,
            origin: wgpu::Origin3d::ZERO,
            aspect: wgpu::TextureAspect::All,
        },
        wgpu::TexelCopyBufferInfo {
            buffer,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(padded_row(size[0])),
                rows_per_image: Some(size[1]),
            },
        },
        wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        },
    );
}

/// Maps a read-back buffer the GPU has filled, or will once `device` is polled, and packs its
/// padded rows tightly.
fn mapped_rows(
    device: &wgpu::Device,
    buffer: &wgpu::Buffer,
    size: [u32; 2],
) -> Result<Vec<u8>, String> {
    let slice = buffer.slice(..);
    let (tx, rx) = std::sync::mpsc::channel();
    slice.map_async(wgpu::MapMode::Read, move |r| {
        let _ = tx.send(r);
    });
    crate::wait::poll(device, "surface::read").map_err(|e| format!("read back: {e}"))?;
    rx.recv()
        .map_err(|_| "read back: no reply".to_string())?
        .map_err(|e| format!("read back: {e}"))?;
    let rows = {
        let data = slice
            .get_mapped_range()
            .map_err(|e| format!("read back: {e}"))?;
        let row = (size[0] * 4) as usize;
        data.chunks_exact(padded_row(size[0]) as usize)
            .take(size[1] as usize)
            .flat_map(|src| src[..row].iter().copied())
            .collect()
    };
    buffer.unmap();
    Ok(rows)
}

fn read_back_buffer(device: &wgpu::Device, size: [u32; 2]) -> wgpu::Buffer {
    device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("deep-gpu read back"),
        size: u64::from(padded_row(size[0])) * u64::from(size[1]),
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    })
}

/// Zero copy: the shell samples the slot's texture in place; its bytes are read only when asked.
pub struct ZeroCopy {
    size: [u32; 2],
    texture: wgpu::Texture,
    view: wgpu::TextureView,
    shown: Shown,
    device: wgpu::Device,
    queue: wgpu::Queue,
}

impl ZeroCopy {
    fn new(device: &Device, size: [u32; 2]) -> Self {
        let texture = texture(device, size);
        Self {
            size,
            view: texture.counted_view(&Default::default()),
            shown: Shown::new(&texture),
            texture,
            device: (*device.device).clone(),
            queue: (*device.queue).clone(),
        }
    }
}

impl Handoff for ZeroCopy {
    fn size(&self) -> [u32; 2] {
        self.size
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
        self.shown.clone()
    }

    fn read(&self) -> Vec<u8> {
        let buffer = read_back_buffer(&self.device, self.size);
        let mut encoder = self.device.create_command_encoder(&Default::default());
        encode_copy_out(&mut encoder, &self.texture, &buffer, self.size);
        self.queue.submit(
            [encoder.finish()]
                .into_iter()
                .chain(crate::readback::to_host(&self.device)),
        );
        mapped_rows(&self.device, &buffer, self.size).unwrap_or_default()
    }
}

/// The copy through memory: the slot is sampled in place as zero copy's is, and each frame is
/// also read back, so its bytes are on hand without a read on the GPU.
pub struct Copy {
    size: [u32; 2],
    texture: wgpu::Texture,
    view: wgpu::TextureView,
    readback: wgpu::Buffer,
    shown: Shown,
    bytes: Mutex<Vec<u8>>,
}

impl Copy {
    fn new(device: &Device, size: [u32; 2]) -> Self {
        let texture = texture(device, size);
        Self {
            size,
            view: texture.counted_view(&Default::default()),
            readback: read_back_buffer(&device.device, size),
            shown: Shown::new(&texture),
            texture,
            bytes: Mutex::new(vec![0; (size[0] * size[1] * 4) as usize]),
        }
    }
}

impl Handoff for Copy {
    fn size(&self) -> [u32; 2] {
        self.size
    }

    fn target(&self) -> &wgpu::TextureView {
        &self.view
    }

    fn after_render(&self, encoder: &mut wgpu::CommandEncoder) {
        encode_copy_out(encoder, &self.texture, &self.readback, self.size);
    }

    fn finish(&self, device: &Device) -> Result<(), String> {
        crate::readback::submit_to_host(&device.device, &device.queue);
        let rows = mapped_rows(&device.device, &self.readback, self.size)?;
        *self.bytes.lock().unwrap_or_else(|e| e.into_inner()) = rows;
        Ok(())
    }

    fn shown(&self) -> Shown {
        self.shown.clone()
    }

    fn read(&self) -> Vec<u8> {
        self.bytes.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
}
