// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rgba {
    pub r: f32,
    pub g: f32,
    pub b: f32,
    pub a: f32,
}

pub fn rgb(hex: u32) -> Rgba {
    let [_, r, g, b] = hex.to_be_bytes().map(|b| f32::from(b) / 255.);
    Rgba { r, g, b, a: 1. }
}

pub fn rgba(hex: u32) -> Rgba {
    let [r, g, b, a] = hex.to_be_bytes().map(|b| f32::from(b) / 255.);
    Rgba { r, g, b, a }
}

impl Rgba {
    pub fn blend(&self, other: Rgba) -> Rgba {
        if other.a >= 1. {
            other
        } else if other.a <= 0. {
            *self
        } else {
            Rgba {
                r: self.r * (1. - other.a) + other.r * other.a,
                g: self.g * (1. - other.a) + other.g * other.a,
                b: self.b * (1. - other.a) + other.b * other.a,
                a: self.a,
            }
        }
    }

    pub fn alpha(&self, a: f32) -> Rgba {
        Rgba {
            a: a.clamp(0., 1.),
            ..*self
        }
    }

    pub fn opacity(&self, factor: f32) -> Rgba {
        Rgba {
            a: self.a * factor.clamp(0., 1.),
            ..*self
        }
    }

    pub fn premultiplied(&self) -> [f32; 4] {
        [self.r * self.a, self.g * self.a, self.b * self.a, self.a]
    }
}

impl From<Rgba> for u32 {
    fn from(c: Rgba) -> u32 {
        let byte = |v: f32| (v.clamp(0., 1.) * 255.).round() as u32;
        byte(c.r) << 24 | byte(c.g) << 16 | byte(c.b) << 8 | byte(c.a)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Hsla {
    pub h: f32,
    pub s: f32,
    pub l: f32,
    pub a: f32,
}

pub const fn hsla(h: f32, s: f32, l: f32, a: f32) -> Hsla {
    Hsla { h, s, l, a }
}

pub const fn black() -> Hsla {
    hsla(0., 0., 0., 1.)
}

pub const fn white() -> Hsla {
    hsla(0., 0., 1., 1.)
}

pub const fn transparent_black() -> Hsla {
    hsla(0., 0., 0., 0.)
}

pub const fn transparent_white() -> Hsla {
    hsla(0., 0., 1., 0.)
}

impl Hsla {
    pub fn to_rgb(self) -> Rgba {
        self.into()
    }

    pub fn is_transparent(&self) -> bool {
        self.a == 0.
    }

    pub fn is_opaque(&self) -> bool {
        self.a >= 1.
    }

    pub fn blend(self, other: Hsla) -> Hsla {
        if other.a >= 1. {
            other
        } else if other.a <= 0. {
            self
        } else {
            Rgba::from(self).blend(Rgba::from(other)).into()
        }
    }

    pub fn grayscale(&self) -> Hsla {
        Hsla { s: 0., ..*self }
    }

    pub fn fade_out(&mut self, factor: f32) {
        self.a *= 1. - factor.clamp(0., 1.);
    }

    pub fn opacity(&self, factor: f32) -> Hsla {
        Hsla {
            a: self.a * factor.clamp(0., 1.),
            ..*self
        }
    }

    pub fn alpha(&self, a: f32) -> Hsla {
        Hsla {
            a: a.clamp(0., 1.),
            ..*self
        }
    }
}

impl From<Hsla> for Rgba {
    fn from(color: Hsla) -> Rgba {
        let (h, s, l) = (color.h, color.s, color.l);
        let c = (1. - (2. * l - 1.).abs()) * s;
        let x = c * (1. - ((h * 6.) % 2. - 1.).abs());
        let m = l - c / 2.;
        let (cm, xm) = (c + m, x + m);
        let (r, g, b) = match (h * 6.).floor() as i32 {
            0 | 6 => (cm, xm, m),
            1 => (xm, cm, m),
            2 => (m, cm, xm),
            3 => (m, xm, cm),
            4 => (xm, m, cm),
            _ => (cm, m, xm),
        };
        Rgba {
            r: r.clamp(0., 1.),
            g: g.clamp(0., 1.),
            b: b.clamp(0., 1.),
            a: color.a,
        }
    }
}

impl From<Rgba> for Hsla {
    fn from(color: Rgba) -> Hsla {
        let (r, g, b) = (color.r, color.g, color.b);
        let max = r.max(g.max(b));
        let min = r.min(g.min(b));
        let delta = max - min;
        let l = (max + min) / 2.;
        let s = if l == 0. || l == 1. {
            0.
        } else if l < 0.5 {
            delta / (2. * l)
        } else {
            delta / (2. - 2. * l)
        };
        let h = if delta == 0. {
            0.
        } else if max == r {
            ((g - b) / delta).rem_euclid(6.) / 6.
        } else if max == g {
            ((b - r) / delta + 2.) / 6.
        } else {
            ((r - g) / delta + 4.) / 6.
        };
        Hsla {
            h,
            s,
            l,
            a: color.a,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Fill {
    Color(Hsla),
    LinearGradient {
        angle: f32,
        stops: [LinearColorStop; 2],
    },
}

impl Default for Fill {
    fn default() -> Fill {
        Fill::Color(Hsla::default())
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct LinearColorStop {
    pub color: Hsla,
    pub percentage: f32,
}

pub fn linear_color_stop(color: impl Into<Hsla>, percentage: f32) -> LinearColorStop {
    LinearColorStop {
        color: color.into(),
        percentage,
    }
}

pub fn linear_gradient(
    angle: f32,
    from: impl Into<LinearColorStop>,
    to: impl Into<LinearColorStop>,
) -> Fill {
    Fill::LinearGradient {
        angle,
        stops: [from.into(), to.into()],
    }
}

impl From<Hsla> for Fill {
    fn from(c: Hsla) -> Fill {
        Fill::Color(c)
    }
}

impl From<Rgba> for Fill {
    fn from(c: Rgba) -> Fill {
        Fill::Color(c.into())
    }
}

impl Fill {
    pub fn color(&self) -> Hsla {
        match self {
            Fill::Color(c) => *c,
            Fill::LinearGradient { stops, .. } => stops[0].color,
        }
    }
}
