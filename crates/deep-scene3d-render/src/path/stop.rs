use bytemuck::{Pod, Zeroable};

use super::tiles::{Cell, TILE_SIDE};

pub(super) const TILE: u32 = 16;
const _: () = assert!(TILE_SIDE.is_multiple_of(TILE));

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stop {
    pub noise: f32,
    pub min: u32,
    pub every: u32,
}

deep_gpu::paired! { path_tile: "path_stop.wgsl", Tile;
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, Pod, Zeroable)]
pub(super) struct Tile {
    samples: u32,
    passes: u32,
    error: f32,
    pub(super) stopped: u32,
}
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Tiles {
    pub across: [u32; 2],
    pub samples: Vec<u32>,
    pub errors: Vec<f32>,
}

impl Tiles {
    pub(super) fn of(tiles: &[Tile], across: [u32; 2], ceiling: u32) -> Result<Tiles, String> {
        if tiles.is_empty() {
            return Err("each tile's samples could not be read back from the GPU".into());
        }
        Ok(Tiles {
            across,
            samples: (tiles.iter())
                .map(|t| if t.stopped != 0 { t.samples } else { ceiling })
                .collect(),
            errors: tiles.iter().map(|t| t.error).collect(),
        })
    }
}

pub(super) fn across(size: [u32; 2]) -> [u32; 2] {
    size.map(|pixels| pixels.div_ceil(TILE))
}

pub(super) fn all_stopped(tiles: &[Tile], row: u32, cell: Cell) -> bool {
    let [left, top] = cell.at.map(|pixels| pixels / TILE);
    let [wide, high] = across(cell.size);
    let stopped = |y: u32, x: u32| tiles[(y * row + x) as usize].stopped != 0;
    !tiles.is_empty() && (top..top + high).all(|y| (left..left + wide).all(|x| stopped(y, x)))
}

pub(super) fn batches(samples: u32, per: u32, stop: Option<Stop>) -> Vec<([u32; 2], bool)> {
    let mut out = Vec::new();
    let mut at = 0;
    while at < samples {
        let mut end = samples.min((at / per + 1) * per);
        let mut checked = false;
        if let Some(s) = stop {
            end = end.min((at / s.every + 1) * s.every);
            checked = end == samples || (end.is_multiple_of(s.every) && end >= s.min);
        }
        out.push(([at, end - at], checked));
        at = end;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checkpoints_fall_at_the_same_samples_whatever_the_batch() {
        let stop = Some(Stop {
            noise: 0.01,
            min: 100,
            every: 48,
        });
        for per in [7, 16, 64, 1000] {
            let run = batches(300, per, stop);
            let ends = |(b, _): &([u32; 2], bool)| b[0] + b[1];
            let checked: Vec<u32> = run.iter().filter(|b| b.1).map(ends).collect();
            assert_eq!(checked, [144, 192, 240, 288, 300], "batches of {per}");
            assert_eq!(run.iter().map(|(b, _)| b[1]).sum::<u32>(), 300);
            assert!(run.windows(2).all(|w| ends(&w[0]) == w[1].0[0]));
        }
    }

    #[test]
    fn a_ceiling_under_the_first_checkpoint_is_still_measured() {
        let stop = Some(Stop {
            noise: 0.01,
            min: 64,
            every: 64,
        });
        assert_eq!(batches(32, 64, stop), [([0u32, 32], true)]);
    }

    #[test]
    fn a_traced_tile_ends_once_its_own_tiles_have_stopped_whatever_the_rest_of_the_frame_does() {
        let across = across([2000, 1040]);
        let mut tiles = vec![Tile::default(); (across[0] * across[1]) as usize];
        let right = Cell {
            at: [1024, 0],
            size: [976, 1024],
        };
        for y in 0..64 {
            for x in 64..125 {
                assert!(!all_stopped(&tiles, across[0], right), "before ({x}, {y})");
                tiles[(y * across[0] + x) as usize].stopped = 1;
            }
        }
        assert!(all_stopped(&tiles, across[0], right));
        let left = Cell {
            at: [0, 0],
            size: [1024, 1024],
        };
        assert!(!all_stopped(&tiles, across[0], left));
        assert!(!all_stopped(&[], across[0], right));
    }
}
