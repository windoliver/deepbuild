pub const PAPER_WHITE_NITS: f64 = 203.0;
pub const HLG_PEAK_NITS: f64 = 1000.0;
const HLG_GAMMA: f64 = 1.2;
const PQ_PEAK_NITS: f64 = 10_000.0;
const D65: [f64; 2] = [0.3127, 0.3290];
const BT709_XY: [[f64; 2]; 3] = [[0.640, 0.330], [0.300, 0.600], [0.150, 0.060]];
const BT2020_XY: [[f64; 2]; 3] = [[0.708, 0.292], [0.170, 0.797], [0.131, 0.046]];
const P3_XY: [[f64; 2]; 3] = [[0.680, 0.320], [0.265, 0.690], [0.150, 0.060]];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Color {
    Bt709,
    DisplayP3,
    Bt2020Pq,
    Bt2020Hlg,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Transfer {
    Sdr,
    Pq,
    Hlg,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Primaries {
    Bt709,
    P3,
    Bt2020,
}

impl Color {
    pub fn named(name: &str) -> Option<Color> {
        Some(match name {
            "bt709" => Color::Bt709,
            "display_p3" => Color::DisplayP3,
            "bt2020_pq" => Color::Bt2020Pq,
            "bt2020_hlg" => Color::Bt2020Hlg,
            _ => return None,
        })
    }

    pub fn name(self) -> &'static str {
        match self {
            Color::Bt709 => "bt709",
            Color::DisplayP3 => "display_p3",
            Color::Bt2020Pq => "bt2020_pq",
            Color::Bt2020Hlg => "bt2020_hlg",
        }
    }

    pub fn hdr(self) -> bool {
        matches!(self, Color::Bt2020Pq | Color::Bt2020Hlg)
    }

    pub fn tags(self) -> [u16; 3] {
        match self {
            Color::Bt709 => [1, 1, 1],
            Color::DisplayP3 => [12, 1, 1],
            Color::Bt2020Pq => [9, 16, 9],
            Color::Bt2020Hlg => [9, 18, 9],
        }
    }

    pub fn of_tags(tags: [u16; 3]) -> Option<Color> {
        [
            Color::Bt709,
            Color::DisplayP3,
            Color::Bt2020Pq,
            Color::Bt2020Hlg,
        ]
        .into_iter()
        .find(|c| c.tags() == tags)
    }

    fn transfer(self) -> Transfer {
        match self {
            Color::Bt2020Pq => Transfer::Pq,
            Color::Bt2020Hlg => Transfer::Hlg,
            _ => Transfer::Sdr,
        }
    }

    fn primaries(self) -> Primaries {
        match self {
            Color::Bt709 => Primaries::Bt709,
            Color::DisplayP3 => Primaries::P3,
            _ => Primaries::Bt2020,
        }
    }
}

impl Transfer {
    pub fn named(name: &str) -> Transfer {
        match name {
            "pq" => Transfer::Pq,
            "hlg" => Transfer::Hlg,
            _ => Transfer::Sdr,
        }
    }
}

impl Primaries {
    pub fn named(name: &str) -> Primaries {
        match name {
            "bt2020" => Primaries::Bt2020,
            "p3" => Primaries::P3,
            _ => Primaries::Bt709,
        }
    }

    fn xy(self) -> [[f64; 2]; 3] {
        match self {
            Primaries::Bt709 => BT709_XY,
            Primaries::P3 => P3_XY,
            Primaries::Bt2020 => BT2020_XY,
        }
    }
}

type Matrix = [[f64; 3]; 3];

fn times(a: &Matrix, b: &Matrix) -> Matrix {
    let mut out = [[0.0; 3]; 3];
    for (r, row) in out.iter_mut().enumerate() {
        for (c, cell) in row.iter_mut().enumerate() {
            *cell = (0..3).map(|k| a[r][k] * b[k][c]).sum();
        }
    }
    out
}

fn inverse(m: &Matrix) -> Matrix {
    let cof =
        |r0: usize, r1: usize, c0: usize, c1: usize| m[r0][c0] * m[r1][c1] - m[r0][c1] * m[r1][c0];
    let det = m[0][0] * cof(1, 2, 1, 2) - m[0][1] * cof(1, 2, 0, 2) + m[0][2] * cof(1, 2, 0, 1);
    [
        [
            cof(1, 2, 1, 2) / det,
            -cof(0, 2, 1, 2) / det,
            cof(0, 1, 1, 2) / det,
        ],
        [
            -cof(1, 2, 0, 2) / det,
            cof(0, 2, 0, 2) / det,
            -cof(0, 1, 0, 2) / det,
        ],
        [
            cof(1, 2, 0, 1) / det,
            -cof(0, 2, 0, 1) / det,
            cof(0, 1, 0, 1) / det,
        ],
    ]
}

fn xyz(xy: [f64; 2]) -> [f64; 3] {
    [xy[0] / xy[1], 1.0, (1.0 - xy[0] - xy[1]) / xy[1]]
}

fn to_xyz(p: Primaries) -> Matrix {
    let columns = p.xy().map(xyz);
    let m = [0, 1, 2].map(|r| [0, 1, 2].map(|c| columns[c][r]));
    let w = xyz(D65);
    let inv = inverse(&m);
    let s = [0, 1, 2].map(|r| (0..3).map(|k| inv[r][k] * w[k]).sum::<f64>());
    [0, 1, 2].map(|r| [0, 1, 2].map(|c| m[r][c] * s[c]))
}

pub fn primaries_matrix(from: Primaries, to: Primaries) -> Matrix {
    times(&inverse(&to_xyz(to)), &to_xyz(from))
}

fn apply(m: &Matrix, v: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|r| m[r][0] * v[0] + m[r][1] * v[1] + m[r][2] * v[2])
}

const PQ_M1: f64 = 2610.0 / 16384.0;
const PQ_M2: f64 = 2523.0 / 4096.0 * 128.0;
const PQ_C1: f64 = 3424.0 / 4096.0;
const PQ_C2: f64 = 2413.0 / 4096.0 * 32.0;
const PQ_C3: f64 = 2392.0 / 4096.0 * 32.0;

pub fn pq_signal(nits: f64) -> f64 {
    let y = (nits / PQ_PEAK_NITS).clamp(0.0, 1.0).powf(PQ_M1);
    ((PQ_C1 + PQ_C2 * y) / (1.0 + PQ_C3 * y)).powf(PQ_M2)
}

pub fn pq_nits(signal: f64) -> f64 {
    let e = signal.clamp(0.0, 1.0).powf(1.0 / PQ_M2);
    PQ_PEAK_NITS * ((e - PQ_C1).max(0.0) / (PQ_C2 - PQ_C3 * e)).powf(1.0 / PQ_M1)
}

const HLG_A: f64 = 0.178_832_77;
const HLG_B: f64 = 1.0 - 4.0 * HLG_A;
const HLG_C: f64 = 0.559_910_729_529_562;

pub fn hlg_oetf(scene: f64) -> f64 {
    let e = scene.clamp(0.0, 1.0);
    match e <= 1.0 / 12.0 {
        true => (3.0 * e).sqrt(),
        false => HLG_A * (12.0 * e - HLG_B).ln() + HLG_C,
    }
}

pub fn hlg_inverse_oetf(signal: f64) -> f64 {
    let e = signal.clamp(0.0, 1.0);
    match e <= 0.5 {
        true => e * e / 3.0,
        false => ((e - HLG_C) / HLG_A).exp().mul_add(1.0, HLG_B) / 12.0,
    }
}

const BT2020_LUMA: [f64; 3] = [0.2627, 0.6780, 0.0593];

fn luminance(rgb: [f64; 3]) -> f64 {
    BT2020_LUMA[0] * rgb[0] + BT2020_LUMA[1] * rgb[1] + BT2020_LUMA[2] * rgb[2]
}

fn hlg_scene_of_display(nits: [f64; 3]) -> [f64; 3] {
    let shown = luminance(nits) / HLG_PEAK_NITS;
    if shown <= 0.0 {
        return [0.0; 3];
    }
    let scene = shown.powf(1.0 / HLG_GAMMA);
    let gain = HLG_PEAK_NITS * scene.powf(HLG_GAMMA - 1.0);
    nits.map(|v| v / gain)
}

fn hlg_display_of_scene(scene: [f64; 3]) -> [f64; 3] {
    let y = luminance(scene);
    if y <= 0.0 {
        return [0.0; 3];
    }
    let gain = HLG_PEAK_NITS * y.powf(HLG_GAMMA - 1.0);
    scene.map(|v| v * gain)
}

pub fn srgb_signal(linear: f64) -> f64 {
    deep_canvas::color::srgb_encode(linear.clamp(0.0, 1.0))
}

pub fn srgb_linear(signal: f64) -> f64 {
    deep_canvas::color::srgb_decode(signal.clamp(0.0, 1.0))
}

fn matrix_weights(matrix: &str) -> (f64, f64) {
    match matrix {
        "bt601" => (0.299, 0.114),
        "bt2020" => (0.2627, 0.0593),
        _ => (0.2126, 0.0722),
    }
}

fn color_matrix(color: Color) -> &'static str {
    match color.primaries() {
        Primaries::Bt2020 => "bt2020",
        _ => "bt709",
    }
}

fn signals_of_nits(color: Color, nits_709: [f64; 3]) -> [f64; 3] {
    let m = primaries_matrix(Primaries::Bt709, color.primaries());
    let nits = apply(&m, nits_709).map(|v| v.max(0.0));
    match color.transfer() {
        Transfer::Pq => nits.map(pq_signal),
        Transfer::Hlg => hlg_scene_of_display(nits).map(hlg_oetf),
        Transfer::Sdr => nits.map(|v| srgb_signal(v / PAPER_WHITE_NITS)),
    }
}

pub fn signals_of_linear(color: Color, linear_709: [f64; 3]) -> [f64; 3] {
    signals_of_nits(color, linear_709.map(|v| v * PAPER_WHITE_NITS))
}

pub fn signals_of_toned(color: Color, srgb: [u8; 3]) -> [f64; 3] {
    signals_of_linear(color, srgb.map(|v| srgb_linear(f64::from(v) / 255.0)))
}

pub fn linear_of_signals(transfer: Transfer, primaries: Primaries, signals: [f64; 3]) -> [f64; 3] {
    let nits = match transfer {
        Transfer::Pq => signals.map(pq_nits),
        Transfer::Hlg => hlg_display_of_scene(signals.map(hlg_inverse_oetf)),
        Transfer::Sdr => signals.map(|v| srgb_linear(v) * PAPER_WHITE_NITS),
    };
    let m = primaries_matrix(primaries, Primaries::Bt709);
    apply(&m, nits).map(|v| v / PAPER_WHITE_NITS)
}

#[derive(Clone, Copy)]
pub struct Code {
    pub depth: u32,
    pub full: bool,
}

impl Code {
    fn scale(self) -> f64 {
        f64::from(1u32 << (self.depth - 8))
    }

    fn luma(self, v: f64) -> u16 {
        let s = self.scale();
        let (lo, span) = match self.full {
            true => (0.0, 255.0 * s),
            false => (16.0 * s, 219.0 * s),
        };
        let max = f64::from((1u32 << self.depth) - 1);
        (lo + span * v).round().clamp(0.0, max) as u16
    }

    fn chroma(self, v: f64) -> u16 {
        let s = self.scale();
        let span = match self.full {
            true => 255.0 * s,
            false => 224.0 * s,
        };
        let max = f64::from((1u32 << self.depth) - 1);
        (128.0 * s + span * v).round().clamp(0.0, max) as u16
    }

    fn of_luma(self, code: u16) -> f64 {
        let s = self.scale();
        match self.full {
            true => f64::from(code) / (255.0 * s),
            false => (f64::from(code) - 16.0 * s) / (219.0 * s),
        }
    }

    fn of_chroma(self, code: u16) -> f64 {
        let s = self.scale();
        let span = if self.full { 255.0 * s } else { 224.0 * s };
        (f64::from(code) - 128.0 * s) / span
    }
}

pub struct Planes {
    pub y: Vec<u16>,
    pub cb: Vec<u16>,
    pub cr: Vec<u16>,
    pub size: [usize; 2],
}

impl Planes {
    pub fn of_signals(
        signals: &[[f64; 3]],
        [w, h]: [usize; 2],
        matrix: &str,
        code: Code,
    ) -> Planes {
        let (kr, kb) = matrix_weights(matrix);
        let luma = |c: [f64; 3]| kr * c[0] + (1.0 - kr - kb) * c[1] + kb * c[2];
        let y = signals.iter().map(|c| code.luma(luma(*c))).collect();
        let (cw, ch) = (w.div_ceil(2), h.div_ceil(2));
        let (mut cb, mut cr) = (Vec::with_capacity(cw * ch), Vec::with_capacity(cw * ch));
        for row in 0..ch {
            for col in 0..cw {
                let mut sum = [0.0; 3];
                for (dy, dx) in [(0, 0), (0, 1), (1, 0), (1, 1)] {
                    let at = (row * 2 + dy).min(h - 1) * w + (col * 2 + dx).min(w - 1);
                    for (s, v) in sum.iter_mut().zip(signals[at]) {
                        *s += v / 4.0;
                    }
                }
                let l = luma(sum);
                cb.push(code.chroma((sum[2] - l) / (2.0 * (1.0 - kb))));
                cr.push(code.chroma((sum[0] - l) / (2.0 * (1.0 - kr))));
            }
        }
        Planes {
            y,
            cb,
            cr,
            size: [w, h],
        }
    }

    pub fn of_linear(rgba: &[f32], size: [usize; 2], color: Color) -> Planes {
        let signals: Vec<[f64; 3]> = rgba
            .as_chunks::<4>()
            .0
            .iter()
            .map(|p| signals_of_linear(color, [p[0], p[1], p[2]].map(f64::from)))
            .collect();
        Planes::of_signals(
            &signals,
            size,
            color_matrix(color),
            Code {
                depth: 10,
                full: false,
            },
        )
    }

    pub fn of_toned(rgba: &[u8], size: [usize; 2], color: Color, depth: u32) -> Planes {
        let signals: Vec<[f64; 3]> = rgba
            .as_chunks::<4>()
            .0
            .iter()
            .map(|p| signals_of_toned(color, [p[0], p[1], p[2]]))
            .collect();
        Planes::of_signals(
            &signals,
            size,
            color_matrix(color),
            Code { depth, full: false },
        )
    }

    pub fn semi_planar(&self, depth: u32) -> Vec<u8> {
        let chroma = self.cb.iter().zip(&self.cr).flat_map(|(b, r)| [*b, *r]);
        let samples = self.y.iter().copied().chain(chroma);
        match depth {
            8 => samples.map(|v| v as u8).collect(),
            _ => samples
                .flat_map(|v| (v << (16 - depth)).to_le_bytes())
                .collect(),
        }
    }

    pub fn of_i420(bytes: &[u8], [w, h]: [usize; 2], depth: u32) -> Option<Planes> {
        let (cw, ch) = (w.div_ceil(2), h.div_ceil(2));
        let n = w * h + 2 * cw * ch;
        let samples: Vec<u16> = match depth {
            8 => bytes.get(..n)?.iter().map(|b| u16::from(*b)).collect(),
            _ => bytes
                .get(..2 * n)?
                .as_chunks::<2>()
                .0
                .iter()
                .map(|b| u16::from_le_bytes(*b))
                .collect(),
        };
        let (y, chroma) = samples.split_at(w * h);
        let (cb, cr) = chroma.split_at(cw * ch);
        Some(Planes {
            y: y.to_vec(),
            cb: cb.to_vec(),
            cr: cr.to_vec(),
            size: [w, h],
        })
    }

    pub fn i420_bytes(&self) -> Vec<u8> {
        let all = self.y.iter().chain(&self.cb).chain(&self.cr);
        all.flat_map(|v| v.to_le_bytes()).collect()
    }

    pub fn linear(&self, from: &Stream, clamp_at_one: bool) -> Vec<f32> {
        let [w, h] = self.size;
        let cw = w.div_ceil(2);
        let (kr, kb) = matrix_weights(&from.matrix);
        let mut out = Vec::with_capacity(w * h * 4);
        for row in 0..h {
            for col in 0..w {
                let c = (row / 2) * cw + col / 2;
                let y = from.code.of_luma(self.y[row * w + col]);
                let cb = from.code.of_chroma(self.cb[c]);
                let cr = from.code.of_chroma(self.cr[c]);
                let r = y + 2.0 * (1.0 - kr) * cr;
                let b = y + 2.0 * (1.0 - kb) * cb;
                let g = (y - kr * r - kb * b) / (1.0 - kr - kb);
                let rgb = linear_of_signals(from.transfer, from.primaries, [r, g, b]);
                for v in rgb {
                    let v = v as f32;
                    out.push(if clamp_at_one { v.min(1.0) } else { v });
                }
                out.push(1.0);
            }
        }
        out
    }
}

pub struct Stream {
    pub transfer: Transfer,
    pub primaries: Primaries,
    pub matrix: String,
    pub code: Code,
}

pub fn linear_bytes(
    i420: &[u8],
    size: [usize; 2],
    depth: u32,
    color: &serde_json::Value,
    clamp_at_one: bool,
) -> Option<Vec<u8>> {
    let word = |key: &str| color[key].as_str().unwrap_or_default();
    let stream = Stream {
        transfer: Transfer::named(word("transfer")),
        primaries: Primaries::named(word("primaries")),
        matrix: word("matrix").to_string(),
        code: Code {
            depth,
            full: word("range") == "full",
        },
    };
    let planes = Planes::of_i420(i420, size, depth)?;
    let rgba = planes.linear(&stream, clamp_at_one);
    Some(rgba.iter().flat_map(|v| v.to_le_bytes()).collect())
}

pub fn mastering_display(color: Color, max_nits: f64, min_nits: f64) -> [u8; 24] {
    let xy = color.primaries().xy();
    let chromaticity = |v: f64| ((v * 50_000.0).round() as u16).to_be_bytes();
    let mut out = Vec::with_capacity(24);
    for p in [xy[1], xy[2], xy[0], D65] {
        out.extend(chromaticity(p[0]));
        out.extend(chromaticity(p[1]));
    }
    let luminance =
        |v: f64| ((v * 10_000.0).round().clamp(0.0, f64::from(u32::MAX)) as u32).to_be_bytes();
    out.extend(luminance(max_nits));
    out.extend(luminance(min_nits));
    out.try_into().unwrap_or([0; 24])
}

pub fn content_light_level(max_cll: f64, max_fall: f64) -> [u8; 4] {
    let n = |v: f64| (v.round().clamp(0.0, 65_535.0) as u16).to_be_bytes();
    let [a, b] = n(max_cll);
    let [c, d] = n(max_fall);
    [a, b, c, d]
}

pub fn light_json(light: &crate::mp4::Light) -> serde_json::Value {
    use serde_json::json;
    if light.mastering.is_none() && light.content.is_none() {
        return serde_json::Value::Null;
    }
    let mastering = light.mastering.map(|m| {
        let u16_at = |i: usize| f64::from(u16::from_be_bytes([m[i], m[i + 1]])) / 50_000.0;
        let u32_at = |i: usize| f64::from(u32::from_be_bytes([m[i], m[i + 1], m[i + 2], m[i + 3]])) / 10_000.0;
        json!({"green": [u16_at(0), u16_at(2)], "blue": [u16_at(4), u16_at(6)], "red": [u16_at(8), u16_at(10)],
            "white": [u16_at(12), u16_at(14)], "max_nits": u32_at(16), "min_nits": u32_at(20)})
    });
    let content = light.content.map(|c| {
        json!({"max_cll": u16::from_be_bytes([c[0], c[1]]), "max_fall": u16::from_be_bytes([c[2], c[3]])})
    });
    json!({"mastering": mastering, "content": content})
}

pub fn light_of_frame(rgba: &[f32]) -> (f64, f64) {
    let pixels = rgba.as_chunks::<4>().0;
    let brightest = |p: &[f32; 4]| f64::from(p[0].max(p[1]).max(p[2]).max(0.0)) * PAPER_WHITE_NITS;
    let max = pixels.iter().map(brightest).fold(0.0, f64::max);
    let mean = pixels.iter().map(brightest).sum::<f64>() / pixels.len().max(1) as f64;
    (max, mean)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pq_reaches_its_published_codes() {
        let code = Code {
            depth: 10,
            full: false,
        };
        assert_eq!(code.luma(pq_signal(100.0)), 509);
        assert_eq!(code.luma(pq_signal(203.0)), 573);
        assert_eq!(code.luma(pq_signal(1000.0)), 723);
        assert_eq!(code.luma(pq_signal(10_000.0)), 940);
    }

    #[test]
    fn hlg_puts_reference_white_at_three_quarters() {
        let white = signals_of_linear(Color::Bt2020Hlg, [1.0; 3]);
        for v in white {
            assert!((v - 0.75).abs() < 0.002, "{v}");
        }
        let peak = signals_of_linear(Color::Bt2020Hlg, [HLG_PEAK_NITS / PAPER_WHITE_NITS; 3]);
        for v in peak {
            assert!((v - 1.0).abs() < 1e-6, "{v}");
        }
    }

    #[test]
    fn bt709_to_bt2020_matches_bt2087() {
        let m = primaries_matrix(Primaries::Bt709, Primaries::Bt2020);
        let want = [
            [0.6274, 0.3293, 0.0433],
            [0.0691, 0.9195, 0.0114],
            [0.0164, 0.0880, 0.8956],
        ];
        for r in 0..3 {
            for c in 0..3 {
                assert!((m[r][c] - want[r][c]).abs() < 1e-4, "{r},{c}: {}", m[r][c]);
            }
        }
    }

    #[test]
    fn linear_comes_back_through_pq_and_hlg_planes_above_paper_white() {
        for (color, transfer) in [
            (Color::Bt2020Pq, Transfer::Pq),
            (Color::Bt2020Hlg, Transfer::Hlg),
        ] {
            let values = [0.0f32, 0.18, 1.0, 2.5, 4.9];
            let rgba: Vec<f32> = values.iter().flat_map(|v| [*v, *v, *v, 1.0]).collect();
            let planes = Planes::of_linear(&rgba, [values.len(), 1], color);
            let stream = Stream {
                transfer,
                primaries: Primaries::Bt2020,
                matrix: "bt2020".into(),
                code: Code {
                    depth: 10,
                    full: false,
                },
            };
            let back = planes.linear(&stream, false);
            for (k, v) in values.iter().enumerate() {
                let got = back[4 * k + 1];
                assert!(
                    (got - v).abs() <= 0.01 * v.max(0.05),
                    "{color:?} {v}: {got}"
                );
            }
            let clamped = planes.linear(&stream, true);
            assert!(clamped.iter().all(|v| *v <= 1.0));
        }
    }

    #[test]
    fn pq_and_hlg_signals_rise_with_light_and_come_back_to_it_over_their_whole_range() {
        let mut seed = 0x9e37_79b9_7f4a_7c15u64;
        let mut unit = || {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            (seed >> 11) as f64 / (1u64 << 53) as f64
        };
        let draws: Vec<(f64, f64)> = (0..20_000).map(|_| (unit(), unit())).collect();
        for (a, b) in draws {
            let (lo, hi) = (a.min(b), a.max(b));
            let nits = |u: f64| PQ_PEAK_NITS * u.powi(4);
            let (n_lo, n_hi) = (nits(lo), nits(hi));
            let (s_lo, s_hi) = (pq_signal(n_lo), pq_signal(n_hi));
            assert!(
                (0.0..=1.0).contains(&s_lo) && s_lo <= s_hi,
                "pq {n_lo} {n_hi}"
            );
            let back = pq_nits(s_hi);
            assert!(
                (back - n_hi).abs() <= 1e-9 * n_hi.max(1.0),
                "pq {n_hi} came back {back}"
            );
            let (h_lo, h_hi) = (hlg_oetf(lo), hlg_oetf(hi));
            assert!((0.0..=1.0).contains(&h_lo) && h_lo <= h_hi, "hlg {lo} {hi}");
            let back = hlg_inverse_oetf(h_hi);
            assert!((back - hi).abs() <= 1e-9, "hlg {hi} came back {back}");
            let linear = linear_of_signals(Transfer::Pq, Primaries::Bt2020, [s_hi; 3]);
            for v in linear {
                let want = n_hi / PAPER_WHITE_NITS;
                assert!(
                    (v - want).abs() <= 1e-6 * want.max(1.0),
                    "pq linear {want}: {v}"
                );
            }
        }
    }

    #[test]
    fn a_10_bit_pq_code_of_1000_nits_reads_back_as_1000_over_203_within_two_codes() {
        let code = Code {
            depth: 10,
            full: false,
        };
        let at = code.luma(pq_signal(1000.0));
        let signal = |c: u16| (f64::from(c) - 64.0) / 876.0;
        let read = |c: u16| linear_of_signals(Transfer::Pq, Primaries::Bt2020, [signal(c); 3])[1];
        let want = 1000.0 / PAPER_WHITE_NITS;
        assert!(
            (read(at) - want).abs() / want < 0.01,
            "code {at} reads {}",
            read(at)
        );
        assert!(read(at - 2) < want && want < read(at + 2));
    }

    #[test]
    fn mastering_display_lists_green_blue_red_then_white() {
        let m = mastering_display(Color::Bt2020Pq, 1000.0, 0.001);
        let u16_at = |i: usize| u16::from_be_bytes([m[i], m[i + 1]]);
        assert_eq!([u16_at(0), u16_at(2)], [8500, 39850]);
        assert_eq!([u16_at(8), u16_at(10)], [35400, 14600]);
        assert_eq!([u16_at(12), u16_at(14)], [15635, 16450]);
        assert_eq!(u32::from_be_bytes([m[16], m[17], m[18], m[19]]), 10_000_000);
        assert_eq!(u32::from_be_bytes([m[20], m[21], m[22], m[23]]), 10);
    }
}
