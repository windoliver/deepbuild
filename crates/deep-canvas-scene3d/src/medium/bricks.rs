use std::sync::Arc;

use super::{cell_in, trilinear};
use crate::geom::V3;

pub(crate) const MAGIC: &[u8] = b"VOLSPAR1";
pub const INVALID: &str = "volume.sparse_invalid";
pub const OVER_CAP: &str = "volume.sparse_cap";
const HEADER: usize = 32;
const SIDE: usize = 8;
const VOXELS: usize = SIDE * SIDE * SIDE;
const LONGEST: u32 = 1024;
const ABSENT: u32 = u32::MAX;

#[derive(Clone, Debug, PartialEq)]
pub struct Bricks {
    pub sha: String,
    pub dims: [u32; 3],
    pub slots: Arc<[u32]>,
    pub halves: Arc<[u16]>,
    pub bounds: Arc<[f32]>,
}

pub type Unread = (&'static str, String);

fn invalid<T>(reason: String) -> Result<T, Unread> {
    Err((INVALID, reason))
}

fn widened(half: u16) -> f32 {
    let sign = u32::from(half >> 15) << 31;
    let fraction = u32::from(half & 1023);
    let size = match u32::from(half >> 10 & 31) {
        0 => (fraction as f32 / 16_777_216.0).to_bits(),
        31 => 255 << 23 | fraction << 13,
        e => (e + 112) << 23 | fraction << 13,
    };
    f32::from_bits(sign | size)
}

fn word(bytes: &[u8], at: usize) -> u32 {
    u32::from_le_bytes(std::array::from_fn(|k| bytes[at + k]))
}

fn short(bytes: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([bytes[at], bytes[at + 1]])
}

fn counted(dims: [u32; 3]) -> [u32; 3] {
    dims.map(|d| d.div_ceil(SIDE as u32))
}

fn slots_of(mask: &[u8], cells: usize, count: u32) -> Result<Vec<u32>, Unread> {
    let mut slots = vec![ABSENT; cells];
    let mut held = 0;
    for n in (0..mask.len() * 8).filter(|n| mask[n / 8] >> (n % 8) & 1 == 1) {
        let Some(slot) = slots.get_mut(n) else {
            return invalid(format!(
                "its occupancy marks cell {n}, past the last of its {cells}"
            ));
        };
        *slot = held;
        held += 1;
    }
    if held != count {
        return invalid(format!(
            "its occupancy marks {held} bricks, and its pool holds {count}"
        ));
    }
    Ok(slots)
}

impl Bricks {
    pub fn read(sha: &str, bytes: &[u8]) -> Result<Bricks, Unread> {
        if bytes.len() < HEADER || !bytes.starts_with(MAGIC) {
            return invalid("the file has no volume.sparse@1 header".into());
        }
        let dims = [8, 10, 12].map(|at| u32::from(short(bytes, at)));
        if dims.iter().any(|d| !(1..=LONGEST).contains(d)) {
            return invalid(format!(
                "its dims are {dims:?}, and an axis holds 1 to {LONGEST}"
            ));
        }
        if usize::from(short(bytes, 14)) != SIDE || word(bytes, 20) != 0 {
            return invalid("its brick_size is not 8, or the word at byte 20 is not 0".into());
        }
        let count = word(bytes, 16);
        let cap = u64::from(word(bytes, 24)) | u64::from(word(bytes, 28)) << 32;
        let cells = counted(dims).iter().map(|c| *c as usize).product::<usize>();
        let pool = HEADER + 4 * cells.div_ceil(32);
        let end = pool as u64 + u64::from(count) * (2 * VOXELS as u64 + 8);
        if end > cap {
            return Err((
                OVER_CAP,
                format!("the asset takes {end} bytes, over its max_bytes of {cap}"),
            ));
        }
        if bytes.len() as u64 != end {
            return invalid(format!(
                "the file is {} bytes, where its dims and {count} bricks take {end}",
                bytes.len()
            ));
        }
        let slots = slots_of(&bytes[HEADER..pool], cells, count)?;
        let (bricks, majorants) = bytes[pool..].split_at(count as usize * 2 * VOXELS);
        let halves: Arc<[u16]> = (bricks.as_chunks::<2>().0.iter())
            .map(|b| u16::from_le_bytes(*b))
            .collect();
        for (slot, brick) in halves.as_chunks::<VOXELS>().0.iter().enumerate() {
            let (mut least, mut most) = (f32::INFINITY, f32::NEG_INFINITY);
            for v in brick.iter().map(|h| widened(*h)) {
                if !v.is_finite() {
                    return invalid(format!("brick {slot} holds a voxel that isn't finite"));
                }
                (least, most) = (least.min(v), most.max(v));
            }
            let stated = [0, 4].map(|k| f32::from_bits(word(majorants, slot * 8 + k)));
            if stated != [least, most] {
                return invalid(format!(
                    "brick {slot}'s majorant is {stated:?}, where its voxels span [{least}, {most}]"
                ));
            }
            if least < 0.0 {
                return invalid(format!("brick {slot} holds a density of {least}, under 0"));
            }
        }
        Ok(Bricks {
            sha: sha.to_string(),
            dims,
            slots: slots.into(),
            halves,
            bounds: Arc::from([]),
        })
    }

    pub(super) fn counts(&self) -> [u32; 3] {
        counted(self.dims)
    }

    fn node(&self, at: [usize; 3]) -> f64 {
        let [w, h, _] = self.counts().map(|c| c as usize);
        let [x, y, z] = at.map(|v| v / SIDE);
        let slot = self.slots[x + w * (y + h * z)];
        if slot == ABSENT {
            return 0.0;
        }
        let [x, y, z] = at.map(|v| v % SIDE);
        f64::from(widened(
            self.halves[slot as usize * VOXELS + x + SIDE * (y + SIDE * z)],
        ))
    }

    pub(super) fn read_at(&self, unit: V3) -> f64 {
        trilinear(self.dims, unit, |at| self.node(at))
    }

    pub(super) fn hulls(&self) -> Vec<f32> {
        let counts = self.counts();
        let [w, h, _] = counts.map(|c| c as usize);
        let mut most = vec![0f32; self.slots.len()];
        let faces = |step: i64| match step {
            -1 => 0..1,
            0 => 0..SIDE,
            _ => SIDE - 1..SIDE,
        };
        for (cell, slot) in self.slots.iter().enumerate().filter(|(_, s)| **s != ABSENT) {
            let own = cell_in(counts, cell).map(i64::from);
            let brick = &self.halves[*slot as usize * VOXELS..][..VOXELS];
            for n in 0..27 {
                let step = [n % 3 - 1, n / 3 % 3 - 1, n / 9 - 1];
                let to: [i64; 3] = std::array::from_fn(|k| own[k] + step[k]);
                if (0..3).any(|k| to[k] < 0 || to[k] >= i64::from(counts[k])) {
                    continue;
                }
                let bound = &mut most[to[0] as usize + w * (to[1] as usize + h * to[2] as usize)];
                for z in faces(step[2]) {
                    for y in faces(step[1]) {
                        for x in faces(step[0]) {
                            *bound = bound.max(widened(brick[x + SIDE * (y + SIDE * z)]));
                        }
                    }
                }
            }
        }
        most
    }
}
