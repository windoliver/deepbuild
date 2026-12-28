#![allow(warnings)]

mod libm {
    macro_rules! force_eval {
        ($e:expr) => {
            $e
        };
    }
    macro_rules! i {
        ($array:expr, $index:expr) => {
            unsafe { *$array.get_unchecked($index) }
        };
        ($array:expr, $index:expr, =, $rhs:expr) => {
            unsafe { *$array.get_unchecked_mut($index) = $rhs }
        };
    }

    mod asin;
    mod atan;
    mod atan2;
    mod cos;
    mod k_cos;
    mod k_sin;
    mod rem_pio2;
    mod sin;

    pub use self::{asin::asin, atan::atan, atan2::atan2, cos::cos, sin::sin};
    use self::{k_cos::k_cos, k_sin::k_sin, rem_pio2::rem_pio2};

    fn fabs(x: f64) -> f64 {
        x.abs()
    }
    pub fn sqrt(x: f64) -> f64 {
        x.sqrt()
    }
    fn get_high_word(x: f64) -> u32 {
        (x.to_bits() >> 32) as u32
    }
    fn get_low_word(x: f64) -> u32 {
        x.to_bits() as u32
    }
    fn with_set_low_word(x: f64, low: u32) -> f64 {
        f64::from_bits(x.to_bits() & 0xffff_ffff_0000_0000 | u64::from(low))
    }
}

const RADIUS_KM: f64 = 6_371.008_8;
const PI: f64 = core::f64::consts::PI;

fn rad(degrees: f64) -> f64 {
    degrees * (PI / 180.0)
}

#[no_mangle]
pub extern "C" fn geo_km(lon1: f64, lat1: f64, lon2: f64, lat2: f64) -> f64 {
    let north = libm::sin(rad(lat2 - lat1) / 2.0);
    let east = libm::sin(rad(lon2 - lon1) / 2.0);
    let h = north * north + libm::cos(rad(lat1)) * libm::cos(rad(lat2)) * east * east;
    let half = libm::sqrt(h);
    2.0 * RADIUS_KM * libm::asin(if half > 1.0 { 1.0 } else { half })
}

#[no_mangle]
pub extern "C" fn geo_bearing(lon1: f64, lat1: f64, lon2: f64, lat2: f64) -> f64 {
    let (a, b, turn) = (rad(lat1), rad(lat2), rad(lon2 - lon1));
    let east = libm::sin(turn) * libm::cos(b);
    let north = libm::cos(a) * libm::sin(b) - libm::sin(a) * libm::cos(b) * libm::cos(turn);
    let deg = libm::atan2(east + 0.0, north + 0.0) * (180.0 / PI);
    match deg < 0.0 {
        true if deg + 360.0 < 360.0 => deg + 360.0,
        true => 0.0,
        false => deg,
    }
}
