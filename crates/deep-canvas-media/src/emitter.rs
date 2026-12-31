//! Emitter gain (canvas primitives: Emitter): distance gain × cone gain by the W3C Web Audio
//! formulas, with the cone's sign fixed as listener minus source, then an equal-power pan from the
//! direction to the listener.

use deep_canvas::camera::{dot, length as norm, sub};
use deep_canvas::ops;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Model {
    Inverse,
    Linear,
    Exponential,
}

#[derive(Clone, Copy, Debug)]
pub struct Distance {
    pub model: Model,
    pub reference: f64,
    pub max: f64,
    pub rolloff: f64,
}

impl Default for Distance {
    fn default() -> Self {
        Distance {
            model: Model::Inverse,
            reference: 1.0,
            max: 10_000.0,
            rolloff: 1.0,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Cone {
    pub inner: f64,
    pub outer: f64,
    pub outer_gain: f64,
}

impl Default for Cone {
    fn default() -> Self {
        Cone {
            inner: 360.0,
            outer: 360.0,
            outer_gain: 0.0,
        }
    }
}

/// The distance gain at `d` metres (W3C Web Audio, PannerNode distance models).
pub fn distance_gain(m: &Distance, d: f64, model: Model) -> f64 {
    let r = m.reference;
    // W3C: with a reference distance of 0 the inverse and exponential models give 0.
    if r == 0.0 && model != Model::Linear {
        return 0.0;
    }
    match model {
        Model::Linear => {
            if m.max <= r {
                return 1.0;
            }
            let d = d.clamp(r, m.max);
            1.0 - m.rolloff.clamp(0.0, 1.0) * (d - r) / (m.max - r)
        }
        Model::Inverse => {
            let d = d.max(r);
            r / (r + m.rolloff.max(0.0) * (d - r))
        }
        Model::Exponential => {
            let d = d.max(r);
            ops::pow(d / r, -m.rolloff.max(0.0))
        }
    }
}

/// The cone gain of a source at `source` facing `forward`, heard at `listener`. `reversed` is the
/// planted cone that takes the angle from source minus listener.
pub fn cone_gain(
    c: &Cone,
    forward: [f64; 3],
    source: [f64; 3],
    listener: [f64; 3],
    reversed: bool,
) -> f64 {
    if c.inner >= 360.0 && c.outer >= 360.0 {
        return 1.0;
    }
    let to = if reversed {
        sub(source, listener)
    } else {
        sub(listener, source)
    };
    let (nf, nt) = (norm(forward), norm(to));
    if nf == 0.0 || nt == 0.0 {
        return 1.0;
    }
    let cos = ((forward[0] * to[0] + forward[1] * to[1] + forward[2] * to[2]) / (nf * nt))
        .clamp(-1.0, 1.0);
    let angle = ops::deg(ops::acos(cos));
    let (inner, outer) = (c.inner / 2.0, c.outer / 2.0);
    if angle <= inner {
        1.0
    } else if angle >= outer {
        c.outer_gain
    } else {
        1.0 + (c.outer_gain - 1.0) * (angle - inner) / (outer - inner)
    }
}

/// Equal-power pan gains (left, right) for `pan` in −1..1 on a mono input.
pub fn pan_gains(pan: f64) -> (f64, f64) {
    let x = (pan.clamp(-1.0, 1.0) + 1.0) / 2.0;
    (ops::cos(x * ops::PI / 2.0), ops::sin(x * ops::PI / 2.0))
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Doppler {
    pub c: f64,
    pub scale: f64,
}

pub fn doppler_ratio(
    d: &Doppler,
    source: ([f64; 3], [f64; 3]),
    listener: ([f64; 3], [f64; 3]),
    seconds: f64,
) -> f64 {
    let to = sub(listener.0, source.0);
    let n = norm(to);
    if n == 0.0 || seconds <= 0.0 {
        return 1.0;
    }
    let u = [to[0] / n, to[1] / n, to[2] / n];
    let vs = dot(sub(source.0, source.1), u) / seconds;
    let vl = -dot(sub(listener.0, listener.1), u) / seconds;
    if d.c - vs <= 0.0 {
        return match d.scale.partial_cmp(&0.0) {
            Some(std::cmp::Ordering::Greater) => 2.0,
            Some(std::cmp::Ordering::Less) => 2.0,
            _ => 2.0,
        };
    }
    let r = (d.c + vl) / (d.c - vs);
    (1.0 + d.scale * (r - 1.0)).clamp(0.5, 2.0)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Zone {
    pub min: [f64; 3],
    pub max: [f64; 3],
    pub bus: usize,
    pub gain: f64,
    pub fade: f64,
}

pub fn zone_sends(zones: &[Zone], at: [f64; 3]) -> Vec<(usize, f64)> {
    let mut out: Vec<(usize, f64)> = Vec::new();
    for z in zones {
        let depth = (0..3)
            .map(|k| (at[k] - z.min[k]).min(z.max[k] - at[k]))
            .fold(f64::INFINITY, f64::min);
        if depth <= 0.0 {
            continue;
        }
        let g = z.gain
            * if z.fade > 0.0 {
                (depth / z.fade).min(1.0)
            } else {
                1.0
            };
        match out.iter_mut().find(|(b, _)| *b == z.bus) {
            Some(o) => o.1 = o.1.max(g),
            None => out.push((z.bus, g)),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reference_distance_of_zero_is_silent_on_the_inverse_and_exponential_models() {
        for rolloff in [0.0, 1.0] {
            let m = Distance {
                reference: 0.0,
                rolloff,
                ..Default::default()
            };
            for model in [Model::Inverse, Model::Exponential] {
                for d in [0.0, 3.0] {
                    let gain = distance_gain(&m, d, model);
                    assert_eq!(gain, 0.0, "{model:?}, rolloff {rolloff}, at {d} m");
                }
            }
        }
    }

    #[test]
    fn a_source_closing_at_or_past_the_speed_of_sound_reads_the_highest_ratio_at_any_scale() {
        let listener = ([0.0, 0.0, 0.0], [0.0, 0.0, 0.0]);
        for speed in [343.0, 400.0] {
            let source = ([10.0, 0.0, 0.0], [10.0 + speed, 0.0, 0.0]);
            for (scale, highest) in [(0.25, 2.0), (0.5, 2.0), (1.0, 2.0), (0.0, 1.0), (-0.5, 0.5)] {
                let ratio = doppler_ratio(&Doppler { c: 343.0, scale }, source, listener, 1.0);
                assert_eq!(ratio, highest, "closing at {speed} m/s, scale {scale}");
            }
        }
    }
}
