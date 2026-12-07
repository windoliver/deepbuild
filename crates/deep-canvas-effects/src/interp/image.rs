use deep_canvas::ops;

#[derive(Clone, Debug, PartialEq)]
pub struct Image {
    pub w: u32,
    pub h: u32,
    pub px: Vec<[f64; 4]>,
}

impl Image {
    pub fn new(w: u32, h: u32) -> Image {
        Image {
            w,
            h,
            px: vec![[0.0; 4]; (w as usize) * (h as usize)],
        }
    }

    pub(super) fn at(&self, x: i64, y: i64) -> [f64; 4] {
        let x = x.clamp(0, i64::from(self.w) - 1) as usize;
        let y = y.clamp(0, i64::from(self.h) - 1) as usize;
        self.px[y * self.w as usize + x]
    }

    pub fn sample(&self, uv: [f64; 2]) -> [f64; 4] {
        let x = uv[0] * f64::from(self.w) - 0.5;
        let y = uv[1] * f64::from(self.h) - 0.5;
        let (x0, y0) = (x.floor(), y.floor());
        let (fx, fy) = (x - x0, y - y0);
        let (x0, y0) = (x0 as i64, y0 as i64);
        let (a, b, c, d) = (
            self.at(x0, y0),
            self.at(x0 + 1, y0),
            self.at(x0, y0 + 1),
            self.at(x0 + 1, y0 + 1),
        );
        let mut out = [0.0; 4];
        for i in 0..4 {
            let top = a[i] + (b[i] - a[i]) * fx;
            let bottom = c[i] + (d[i] - c[i]) * fx;
            out[i] = top + (bottom - top) * fy;
        }
        out
    }

    pub fn half(&self) -> Image {
        let (w, h) = ((self.w / 2).max(1), (self.h / 2).max(1));
        let mut out = Image::new(w, h);
        let odd = (self.w == 2 * w + 1, self.h == 2 * h + 1);
        let taps = |i: u32, n: u32, odd: bool| {
            if odd {
                let d = f64::from(2 * n + 1);
                vec![f64::from(n - i) / d, f64::from(n) / d, f64::from(i + 1) / d]
            } else {
                vec![0.5, 0.5]
            }
        };
        for y in 0..h {
            for x in 0..w {
                let mut c = [0.0; 4];
                if odd == (false, false) {
                    for k in 0..4 {
                        let p = self.at(i64::from(2 * x + (k & 1)), i64::from(2 * y + (k >> 1)));
                        for i in 0..4 {
                            c[i] += p[i] * 0.25;
                        }
                    }
                } else {
                    let (wx, wy) = (taps(x, w, odd.0), taps(y, h, odd.1));
                    for (dy, ky) in (0..).zip(wy) {
                        for (dx, &kx) in (0..).zip(&wx) {
                            let p = self.at(i64::from(2 * x + dx), i64::from(2 * y + dy));
                            for i in 0..4 {
                                c[i] += p[i] * kx * ky;
                            }
                        }
                    }
                }
                out.px[(y * w + x) as usize] = c;
            }
        }
        out
    }

    pub fn mips(&self) -> Vec<Image> {
        let mut out = vec![self.clone()];
        while out.last().is_some_and(|m| m.w > 1 || m.h > 1) {
            let next = out
                .last()
                .map(Image::half)
                .unwrap_or_else(|| Image::new(1, 1));
            out.push(next);
        }
        out
    }

    pub fn sample_level(&self, uv: [f64; 2], lod: f64) -> [f64; 4] {
        let mips = self.mips();
        let lod = lod.clamp(0.0, (mips.len() - 1) as f64);
        let (l0, f) = (lod.floor() as usize, lod - lod.floor());
        let a = mips[l0].sample(uv);
        if f == 0.0 || l0 + 1 >= mips.len() {
            return a;
        }
        let b = mips[l0 + 1].sample(uv);
        std::array::from_fn(|i| a[i] + (b[i] - a[i]) * f)
    }

    pub fn sample_grad(&self, uv: [f64; 2], dx: [f64; 2], dy: [f64; 2]) -> [f64; 4] {
        let (w, h) = (f64::from(self.w), f64::from(self.h));
        let len2 = |d: [f64; 2]| ops::powi(d[0] * w, 2) + ops::powi(d[1] * h, 2);
        let rho2 = len2(dx).max(len2(dy));
        let lod = 0.5 * if rho2 > 0.0 { ops::log2(rho2) } else { 0.0 };
        self.sample_level(uv, lod)
    }
}
