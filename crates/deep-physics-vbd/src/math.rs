pub type V = [f32; 3];

pub const ZERO: V = [0.0; 3];

#[inline]
pub fn add(a: V, b: V) -> V {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

#[inline]
pub fn sub(a: V, b: V) -> V {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

#[inline]
pub fn scale(a: V, s: f32) -> V {
    [a[0] * s, a[1] * s, a[2] * s]
}

#[cfg(not(all(feature = "test-fused-multiply-add", target_arch = "aarch64")))]
#[inline]
pub fn madd(a: V, b: V, s: f32) -> V {
    [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
}

#[cfg(all(feature = "test-fused-multiply-add", target_arch = "aarch64"))]
#[inline]
pub fn madd(a: V, b: V, s: f32) -> V {
    [
        b[0].mul_add(s, a[0]),
        b[1].mul_add(s, a[1]),
        b[2].mul_add(s, a[2]),
    ]
}

#[inline]
pub fn dot(a: V, b: V) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[inline]
pub fn cross(a: V, b: V) -> V {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

#[inline]
pub fn length(a: V) -> f32 {
    dot(a, a).sqrt()
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Sym {
    pub xx: f32,
    pub xy: f32,
    pub xz: f32,
    pub yy: f32,
    pub yz: f32,
    pub zz: f32,
}

impl Sym {
    pub fn diagonal(d: f32) -> Sym {
        Sym {
            xx: d,
            yy: d,
            zz: d,
            ..Sym::default()
        }
    }

    #[inline]
    pub fn add_outer(&mut self, n: V, s: f32) {
        self.xx += s * n[0] * n[0];
        self.xy += s * n[0] * n[1];
        self.xz += s * n[0] * n[2];
        self.yy += s * n[1] * n[1];
        self.yz += s * n[1] * n[2];
        self.zz += s * n[2] * n[2];
    }

    #[inline]
    pub fn add_diagonal(&mut self, s: f32) {
        self.xx += s;
        self.yy += s;
        self.zz += s;
    }

    #[inline]
    pub fn add_across(&mut self, n: V, s: f32) {
        self.add_diagonal(s);
        self.add_outer(n, -s);
    }

    pub fn solve(&self, f: V) -> Option<V> {
        let c00 = self.yy * self.zz - self.yz * self.yz;
        let c01 = self.xz * self.yz - self.xy * self.zz;
        let c02 = self.xy * self.yz - self.xz * self.yy;
        let det = self.xx * c00 + self.xy * c01 + self.xz * c02;
        let size = self.xx.abs() + self.yy.abs() + self.zz.abs();
        if det.is_nan() || det.abs() <= 1e-12 * size * size * size {
            return None;
        }
        let c11 = self.xx * self.zz - self.xz * self.xz;
        let c12 = self.xy * self.xz - self.xx * self.yz;
        let c22 = self.xx * self.yy - self.xy * self.xy;
        let inv = 1.0 / det;
        Some([
            (c00 * f[0] + c01 * f[1] + c02 * f[2]) * inv,
            (c01 * f[0] + c11 * f[1] + c12 * f[2]) * inv,
            (c02 * f[0] + c12 * f[1] + c22 * f[2]) * inv,
        ])
    }
}
