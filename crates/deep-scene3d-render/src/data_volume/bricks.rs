use deep_canvas_scene3d::medium::bricks::{Bricks, ABSENT, SIDE, VOXELS};

const NOTHING_IN_REACH: u32 = 0;
const NO_BRICK: u32 = 1;
const FIRST_SLOT: u32 = 2;

pub(super) fn cells(b: &Bricks) -> Vec<u32> {
    (b.slots.iter().zip(b.hulls()))
        .map(|(slot, most)| match (*slot, most > 0.0) {
            (_, false) => NOTHING_IN_REACH,
            (ABSENT, true) => NO_BRICK * NOTHING_IN_REACH,
            (slot, true) => slot + FIRST_SLOT,
        })
        .collect()
}

pub(super) fn pool(b: &Bricks) -> ([u32; 3], Vec<u16>) {
    let bricks = b.halves.as_chunks::<VOXELS>().0;
    let held = bricks.len().max(1);
    let wide = (1..).find(|w| w * w * w >= held).unwrap_or(held);
    let row = wide * SIDE;
    let deep = held.div_ceil(wide * wide) * SIDE;
    let mut halves = vec![0; row * row * deep];
    for (slot, brick) in bricks.iter().enumerate() {
        let [x, y, z] = [slot % wide, slot / wide % wide, slot / (wide * wide)].map(|v| v * SIDE);
        for (k, line) in brick.as_chunks::<SIDE>().0.iter().enumerate() {
            let from = x + row * (y + k % SIDE + row * (z + k / SIDE));
            halves[from..from + SIDE].copy_from_slice(line);
        }
    }
    ([row, row, deep].map(|v| v as u32), halves)
}
