use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Holder {
    Glyphs = 0,
    Images = 1,
    Frames = 2,
    Drawables = 3,
    Paths = 4,
}

static HELD: [[AtomicU64; 2]; 5] = [const { [const { AtomicU64::new(0) }; 2] }; 5];

pub fn held() -> [(u64, u64); 5] {
    std::array::from_fn(|k| (HELD[k][0].load(Relaxed), HELD[k][1].load(Relaxed)))
}

#[derive(Debug)]
pub(super) struct Held {
    holder: Holder,
    entries: u64,
    bytes: u64,
}

impl Held {
    pub(super) fn new(holder: Holder, entries: u64, bytes: u64) -> Held {
        HELD[holder as usize][0].fetch_add(entries, Relaxed);
        HELD[holder as usize][1].fetch_add(bytes, Relaxed);
        Held {
            holder,
            entries,
            bytes,
        }
    }

    pub(super) fn texture(
        holder: Holder,
        size: [u32; 2],
        layers: u32,
        format: wgpu::TextureFormat,
    ) -> Held {
        Held::new(holder, 1, texture_bytes(size, layers, format))
    }
}

pub(super) fn texture_bytes(size: [u32; 2], layers: u32, format: wgpu::TextureFormat) -> u64 {
    let texel = u64::from(format.block_copy_size(None).unwrap_or(4));
    u64::from(size[0]) * u64::from(size[1]) * u64::from(layers) * texel
}

impl Drop for Held {
    fn drop(&mut self) {
        let k = self.holder as usize;
        let _ = HELD[k][0].try_update(Relaxed, Relaxed, |v| Some(v.saturating_sub(self.entries)));
        let _ = HELD[k][1].try_update(Relaxed, Relaxed, |v| Some(v.saturating_sub(self.bytes)));
    }
}
