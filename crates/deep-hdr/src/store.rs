use crate::{Image, Planted};

const MANTISSA: i32 = 9;
const BIAS: i32 = 15;
const MAX_EXP: i32 = 31;

pub fn bytes_per_texel(planted: &Planted) -> u64 {
    if planted.is(crate::STORES_8_BYTES) {
        8
    } else {
        4
    }
}

pub fn rgb9e5(rgb: [f32; 3]) -> u32 {
    let max_value = f64::from((1 << MANTISSA) - 1) / f64::from(1 << MANTISSA)
        * deep_canvas::ops::powi(2.0, MAX_EXP - BIAS);
    let c = rgb.map(|v| {
        let v = f64::from(v);
        if v.is_nan() || v <= 0.0 {
            0.0
        } else {
            v.min(max_value)
        }
    });
    let max = c[0].max(c[1]).max(c[2]);
    if max == 0.0 {
        return 0;
    }
    let mut exp = (deep_canvas::ops::log2(max).floor() as i32).max(-BIAS - 1) + 1 + BIAS;
    let scale = |e: i32| deep_canvas::ops::powi(2.0, e - BIAS - MANTISSA);
    if (max / scale(exp) + 0.5).floor() as i32 == 1 << MANTISSA {
        exp += 1;
    }
    let s = scale(exp);
    let m = c.map(|v| ((v / s + 0.5).floor() as u32).min((1 << MANTISSA) - 1));
    m[0] | m[1] << 9 | m[2] << 18 | (exp as u32) << 27
}

#[derive(Clone, Debug, PartialEq)]
pub struct Stored {
    pub size: [u32; 2],
    pub texels: Vec<u32>,
}

impl Stored {
    pub fn of(image: &Image) -> Stored {
        Stored {
            size: image.size,
            texels: image.rgb.iter().map(|p| rgb9e5(*p)).collect(),
        }
    }
}
