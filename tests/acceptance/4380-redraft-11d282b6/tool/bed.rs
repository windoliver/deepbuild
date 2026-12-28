pub const RATE: i64 = 48_000;
pub const BLOCK: usize = 128;

pub struct Verb {
    pub decay: f64,
    pub size: f64,
    pub damping: f64,
    pub mix: f64,
}

pub const VERB: Verb = Verb {
    decay: 3.0,
    size: 0.8,
    damping: 0.3,
    mix: 0.5,
};

pub fn noise_bed(seconds: usize, amplitude: f32, seed: u32) -> Vec<f32> {
    let mut state = seed;
    let mut next = move || {
        state = state.wrapping_add(0x6d2b79f5);
        let mut t = state;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        ((t ^ (t >> 14)) as f64 / 4_294_967_296.0) as f32
    };
    (0..seconds * RATE as usize * 2)
        .map(|_| (next() * 2.0 - 1.0) * amplitude)
        .collect()
}

pub fn render_looping<F: FnMut(&mut [f32])>(bed: &[f32], seconds: usize, mut process: F, mut each: impl FnMut(&[f32])) {
    let frames = seconds * RATE as usize;
    let mut block = vec![0f32; BLOCK * 2];
    let mut at = 0usize;
    let mut done = 0usize;
    while done < frames {
        let n = BLOCK.min(frames - done);
        for k in 0..n * 2 {
            block[k] = bed[(at + k) % bed.len()];
        }
        process(&mut block[..n * 2]);
        each(&block[..n * 2]);
        at = (at + n * 2) % bed.len();
        done += n;
    }
}

pub fn median(xs: &[f64]) -> f64 {
    let mut s = xs.to_vec();
    s.sort_by(|a, b| a.total_cmp(b));
    s[s.len() / 2]
}
