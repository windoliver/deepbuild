#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Layout {
    pub bits: u16,
    pub float: bool,
    pub big: bool,
    pub unsigned: bool,
}

impl Layout {
    pub fn width(&self) -> usize {
        (self.bits as usize).div_ceil(8).max(1)
    }

    pub fn sample(&self, s: &[u8]) -> f32 {
        let w = self.width();
        let mut b = [0u8; 8];
        b[..w].copy_from_slice(&s[..w]);
        if self.big {
            b[..w].reverse();
        }
        match (self.float, w) {
            (true, 4) => f32::from_le_bytes([b[0], b[1], b[2], b[3]]),
            (true, _) => f64::from_le_bytes(b) as f32,
            (false, 1) if self.unsigned => (i32::from(b[0]) - 128) as f32 / 128.0,
            (false, _) => {
                let v = i64::from_le_bytes(b) << (64 - 8 * w) >> (64 - 8 * w);
                (v as f64 / (1u64 << (self.bits.clamp(1, 64) - 1)) as f64) as f32
            }
        }
    }
}

pub enum Samples {
    Floats(Vec<f32>),
    Held { bytes: Vec<u8>, layout: Layout },
    Silent(usize),
}

impl Samples {
    pub fn count(&self) -> usize {
        match self {
            Samples::Floats(f) => f.len(),
            Samples::Held { bytes, layout } => bytes.len() / layout.width(),
            Samples::Silent(count) => *count,
        }
    }

    pub fn floats(&self) -> &[f32] {
        match self {
            Samples::Floats(f) => f,
            Samples::Held { .. } | Samples::Silent(_) => &[],
        }
    }

    pub fn at(&self, i: usize) -> f32 {
        match self {
            Samples::Floats(f) => f[i],
            Samples::Held { bytes, layout } => {
                let w = layout.width();
                layout.sample(&bytes[i * w..i * w + w])
            }
            Samples::Silent(_) => 0.0,
        }
    }
}

impl From<Vec<f32>> for Samples {
    fn from(f: Vec<f32>) -> Samples {
        Samples::Floats(f)
    }
}
