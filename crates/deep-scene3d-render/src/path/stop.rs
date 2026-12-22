use bytemuck::{Pod, Zeroable};

pub(super) const TILE: u32 = 16;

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
    pub(super) fn of(tiles: &[Tile], across: [u32; 2], ceiling: u32) -> Tiles {
        Tiles {
            across,
            samples: (tiles.iter())
                .map(|t| if t.stopped != 0 { t.samples } else { ceiling })
                .collect(),
            errors: tiles.iter().map(|t| t.error).collect(),
        }
    }
}

pub(super) fn all_stopped(tiles: &[Tile]) -> bool {
    !tiles.is_empty() && tiles.iter().all(|t| t.stopped != 0)
}

pub(super) fn batches(samples: u32, per: u32, stop: Option<Stop>) -> Vec<[u32; 4]> {
    let mut out = Vec::new();
    let mut at = 0;
    while at < samples {
        let mut end = samples.min((at / per + 1) * per);
        let mut checked = 0;
        if let Some(s) = stop {
            end = end.min((at / s.every + 1) * s.every);
            if end == samples || (end.is_multiple_of(s.every) && end >= s.min) {
                checked = end;
            }
        }
        out.push([at, end - at, checked, 0]);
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
            let checked: Vec<u32> = run.iter().map(|b| b[2]).filter(|c| *c > 0).collect();
            assert_eq!(checked, [144, 192, 240, 288, 300], "batches of {per}");
            assert_eq!(run.iter().map(|b| b[1]).sum::<u32>(), 300);
            assert!(run.windows(2).all(|w| w[0][0] + w[0][1] == w[1][0]));
        }
    }

    #[test]
    fn a_ceiling_under_the_first_checkpoint_is_still_measured() {
        let stop = Some(Stop {
            noise: 0.01,
            min: 64,
            every: 64,
        });
        assert_eq!(batches(32, 64, stop), [[0u32, 32, 32, 0]]);
    }

    #[test]
    fn tiles_that_could_not_be_read_do_not_end_the_frame() {
        assert!(!all_stopped(&[]));
    }
}
