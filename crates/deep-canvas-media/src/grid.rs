use crate::FLICKS;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Grid {
    pub origin: i64,
    bpm: (i64, i64),
    line: (i128, i128),
}

fn floor_div(n: i128, d: i128) -> i64 {
    n.div_euclid(d) as i64
}

impl Grid {
    pub fn new(bpm: (i64, i64), beats_per_line: (i64, i64), origin: i64) -> Grid {
        let line = (
            FLICKS as i128 * 60 * bpm.1 as i128 * beats_per_line.0 as i128,
            bpm.0.max(1) as i128 * beats_per_line.1.max(1) as i128,
        );
        Grid { origin, bpm, line }
    }

    pub fn line(&self, n: i64) -> i64 {
        self.origin + floor_div(n as i128 * self.line.0, self.line.1)
    }

    pub fn rounded(self) -> Grid {
        let nearest = (2 * self.line.0 + self.line.1).div_euclid(2 * self.line.1);
        Grid {
            line: (nearest, 1),
            ..self
        }
    }

    pub fn first_at_or_after(&self, t: i64) -> i64 {
        if t <= self.origin {
            return 0;
        }
        let ahead = (t - self.origin) as i128 * self.line.1;
        (ahead.div_euclid(self.line.0) + i128::from(ahead.rem_euclid(self.line.0) != 0)) as i64
    }

    pub fn beats(&self, beats: (i64, i64)) -> i64 {
        floor_div(
            FLICKS as i128 * 60 * self.bpm.1 as i128 * beats.0 as i128,
            self.bpm.0.max(1) as i128 * beats.1.max(1) as i128,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_bar_at_140_holds_step_400_until_line_4() {
        let grid = Grid::new((140, 1), (4, 1), 0);
        let occurrence = 400 * (FLICKS / 60);
        let n = grid.first_at_or_after(occurrence);
        assert_eq!((n, grid.line(n)), (4, 4_838_400_000));
        assert_eq!(grid.first_at_or_after(grid.line(4)), 4);
        assert_eq!(grid.first_at_or_after(grid.line(4) + 1), 5);
    }

    #[test]
    fn line_1000_at_124_is_floored_from_n_and_a_summed_bar_drifts_354_flicks() {
        let grid = Grid::new((124, 1), (4, 1), 0);
        assert_eq!(grid.line(1000), 1_365_677_419_354);
        assert_eq!(grid.line(1000) - grid.rounded().line(1000), 354);
    }

    #[test]
    fn a_sixteenth_at_140_is_75_600_000_flicks_and_an_origin_moves_every_line() {
        let grid = Grid::new((140, 1), (1, 4), 0);
        assert!((0..512).all(|n| grid.line(n) == n * 75_600_000));
        let late = Grid::new((140, 1), (1, 4), 1_000);
        assert_eq!(late.line(3), 1_000 + 3 * 75_600_000);
        assert_eq!(late.first_at_or_after(0), 0);
        assert_eq!(late.first_at_or_after(1_001), 1);
    }

    #[test]
    fn a_beat_at_120_lasts_352_800_000_flicks() {
        assert_eq!(Grid::new((120, 1), (4, 1), 0).beats((1, 1)), 352_800_000);
        assert_eq!(Grid::new((120, 1), (4, 1), 0).beats((1, 2)), 176_400_000);
    }
}
