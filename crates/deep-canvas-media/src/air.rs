use deep_canvas::ops;

use crate::eq::{self, Band, Type};
use crate::mix::amp;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lowpass {
    pub near: f64,
    pub far: f64,
    pub from: f64,
    pub to: f64,
}

impl Default for Lowpass {
    fn default() -> Self {
        Lowpass {
            near: 10.0,
            far: 60.0,
            from: 20_000.0,
            to: 900.0,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Send {
    pub bus: usize,
    pub near: f64,
    pub far: f64,
    pub from: f64,
    pub to: f64,
}

impl Send {
    pub fn to(bus: usize) -> Send {
        Send {
            bus,
            near: 3.0,
            far: 40.0,
            from: -40.0,
            to: -6.0,
        }
    }

    pub fn gain(&self, metres: f64) -> f64 {
        amp(self.from + (self.to - self.from) * along(self.near, self.far, metres))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Air {
    pub lowpass: Option<Lowpass>,
    pub send: Option<Send>,
}

fn along(near: f64, far: f64, metres: f64) -> f64 {
    if far <= near {
        return if metres < near { 0.0 } else { 1.0 };
    }
    ((metres - near) / (far - near)).clamp(0.0, 1.0)
}

impl Lowpass {
    pub fn cutoff(&self, metres: f64) -> f64 {
        self.from * ops::pow(self.to / self.from, along(self.near, self.far, metres))
    }

    pub fn cutoff_linear_in_hertz(&self, metres: f64) -> f64 {
        self.from + (self.to - self.from) * along(self.near, self.far, metres)
    }
}

pub type Coefficients = [f64; 5];

pub fn coefficients(cutoff: f64, rate: i64) -> Coefficients {
    let band = Band {
        kind: Type::Lowpass,
        freq: cutoff,
        q: std::f64::consts::FRAC_1_SQRT_2,
        gain: 0.0,
    };
    eq::coefficients(&band, rate as f64)
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Filter(pub [f64; 2]);

impl Filter {
    pub fn run(&mut self, c: &Coefficients, x: f64) -> f64 {
        let y = c[0] * x + self.0[0];
        self.0[0] = c[1] * x - c[3] * y + self.0[1];
        self.0[1] = c[2] * x - c[4] * y;
        y
    }
}

pub fn between(a: &Coefficients, b: &Coefficients, x: f64) -> Coefficients {
    std::array::from_fn(|k| a[k] + (b[k] - a[k]) * x)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn response_db(c: &Coefficients, hertz: f64, rate: f64) -> f64 {
        let w = ops::TAU * hertz / rate;
        let (re1, im1) = (ops::cos(w), -ops::sin(w));
        let (re2, im2) = (ops::cos(2.0 * w), -ops::sin(2.0 * w));
        let num = (c[0] + c[1] * re1 + c[2] * re2, c[1] * im1 + c[2] * im2);
        let den = (1.0 + c[3] * re1 + c[4] * re2, c[3] * im1 + c[4] * im2);
        let power = (num.0 * num.0 + num.1 * num.1) / (den.0 * den.0 + den.1 * den.1);
        10.0 * ops::log10(power)
    }

    #[test]
    fn at_35_m_the_default_cutoff_is_4242_6_hz_and_the_filter_is_3_db_down_there() {
        let lowpass = Lowpass::default();
        let cutoff = lowpass.cutoff(35.0);
        assert!((cutoff - 4242.6407).abs() < 1e-3, "{cutoff}");
        let down = response_db(&coefficients(cutoff, 48_000), cutoff, 48_000.0);
        assert!((down + 3.0103).abs() < 1e-3, "{down}");
        assert_eq!(lowpass.cutoff_linear_in_hertz(35.0), 10_450.0);
    }

    #[test]
    fn the_cutoff_and_the_send_hold_outside_near_and_far() {
        let lowpass = Lowpass::default();
        assert_eq!(lowpass.cutoff(0.0), 20_000.0);
        assert_eq!(lowpass.cutoff(10.0), 20_000.0);
        assert!((lowpass.cutoff(60.0) - 900.0).abs() < 1e-9);
        assert!((lowpass.cutoff(500.0) - 900.0).abs() < 1e-9);
        let send = Send::to(1);
        let db = |metres: f64| 20.0 * ops::log10(send.gain(metres));
        assert!((db(21.5) + 23.0).abs() < 1e-9, "{}", db(21.5));
        assert!((db(1.0) + 40.0).abs() < 1e-9);
        assert!((db(90.0) + 6.0).abs() < 1e-9);
    }
}
