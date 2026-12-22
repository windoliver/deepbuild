use std::f64::consts::PI;

const WIDTH: usize = 1024;
const HEIGHT: usize = 512;
const TAPS: usize = 4;
const ABOVE_MEAN: f64 = 1.001;
pub(super) const CELLS: u32 = (WIDTH * HEIGHT) as u32;
pub(super) const FLOATS: u64 = (2 * WIDTH * HEIGHT + HEIGHT + 1) as u64;

fn row_sin(y: usize) -> f64 {
    let tap = |j: usize| (PI * (y as f64 + (j as f64 + 0.5) / TAPS as f64) / HEIGHT as f64).sin();
    (0..TAPS).map(tap).sum::<f64>() / TAPS as f64
}

pub(super) fn table(mut cells: Vec<f32>) -> Vec<f32> {
    let seen: f64 = cells.iter().map(|c| f64::from(*c)).sum();
    let spread: f64 = (0..HEIGHT).map(|y| row_sin(y) * WIDTH as f64).sum();
    let mean = seen / spread * ABOVE_MEAN;
    let mut across = Vec::with_capacity(cells.len());
    let mut down = Vec::with_capacity(HEIGHT + 1);
    let mut total = 0.0;
    for (y, row) in cells.as_chunks_mut::<WIDTH>().0.iter_mut().enumerate() {
        let floor = mean * row_sin(y);
        let mut sum = 0.0;
        for c in row {
            *c = (f64::from(*c) - floor).max(0.0) as f32;
            sum += f64::from(*c);
            across.push(sum as f32);
        }
        total += sum;
        down.push(total as f32);
    }
    down.push(total as f32);
    [cells, across, down].concat()
}
