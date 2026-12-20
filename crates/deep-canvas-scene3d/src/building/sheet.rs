use crate::geom::V2;

const SIGNATURE: [u8; 8] = [137, 80, 78, 71, 13, 10, 26, 10];
pub(super) const MAX_PIXELS: usize = 1 << 26;

pub struct Raster {
    pub w: usize,
    pub h: usize,
    pub luma: Vec<f32>,
}

struct Chunks<'b> {
    head: &'b [u8],
    palette: &'b [u8],
    data: Vec<u8>,
}

fn chunks(bytes: &[u8]) -> Option<Chunks<'_>> {
    if bytes.get(..8)? != SIGNATURE {
        return None;
    }
    let mut at = 8;
    let mut out = Chunks {
        head: &[],
        palette: &[],
        data: Vec::new(),
    };
    loop {
        let len = u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize;
        let body = bytes.get(at + 8..(at + 8).checked_add(len)?)?;
        match bytes.get(at + 4..at + 8)? {
            b"IHDR" => out.head = body,
            b"PLTE" => out.palette = body,
            b"IDAT" => out.data.extend_from_slice(body),
            b"IEND" => return (out.head.len() == 13).then_some(out),
            _ => {}
        }
        at += 12 + len;
    }
}

fn paeth(a: u8, b: u8, c: u8) -> u8 {
    let p = i16::from(a) + i16::from(b) - i16::from(c);
    let (pa, pb, pc) = (
        (p - i16::from(a)).abs(),
        (p - i16::from(b)).abs(),
        (p - i16::from(c)).abs(),
    );
    if pa <= pb && pa <= pc {
        a
    } else if pb <= pc {
        b
    } else {
        c
    }
}

fn unfilter(raw: &[u8], rows: usize, stride: usize, bpp: usize) -> Option<Vec<u8>> {
    let mut out = vec![0u8; rows * stride];
    for r in 0..rows {
        let line = raw.get(r * (stride + 1)..(r + 1) * (stride + 1))?;
        for i in 0..stride {
            let a = if i >= bpp {
                out[r * stride + i - bpp]
            } else {
                0
            };
            let b = if r > 0 { out[(r - 1) * stride + i] } else { 0 };
            let c = if r > 0 && i >= bpp {
                out[(r - 1) * stride + i - bpp]
            } else {
                0
            };
            let x = line[i + 1];
            out[r * stride + i] = match line[0] {
                0 => x,
                1 => x.wrapping_add(a),
                2 => x.wrapping_add(b),
                3 => x.wrapping_add(((u16::from(a) + u16::from(b)) / 2) as u8),
                4 => x.wrapping_add(paeth(a, b, c)),
                _ => return None,
            };
        }
    }
    Some(out)
}

fn srgb(v: f32) -> f32 {
    deep_canvas::color::srgb_decode(f64::from(v)) as f32
}

pub(super) fn luminance(rgb: [f32; 3], alpha: f32) -> f32 {
    let y = 0.2126 * srgb(rgb[0]) + 0.7152 * srgb(rgb[1]) + 0.0722 * srgb(rgb[2]);
    y * alpha + (1.0 - alpha)
}

pub fn read(bytes: &[u8]) -> Option<Raster> {
    let c = chunks(bytes)?;
    let w = u32::from_be_bytes(c.head[0..4].try_into().ok()?) as usize;
    let h = u32::from_be_bytes(c.head[4..8].try_into().ok()?) as usize;
    let (depth, color) = (usize::from(c.head[8]), c.head[9]);
    if c.head[10..13] != [0, 0, 0] || w == 0 || h == 0 || w.checked_mul(h)? > MAX_PIXELS {
        return None;
    }
    let channels = match (color, depth) {
        (0, 1 | 2 | 4 | 8 | 16) | (3, 1 | 2 | 4 | 8) => 1,
        (2, 8 | 16) => 3,
        (4, 8 | 16) => 2,
        (6, 8 | 16) => 4,
        _ => return None,
    };
    let stride = (w * channels * depth).div_ceil(8);
    let size = h.checked_mul(stride + 1)?;
    let options = zune_inflate::DeflateOptions::default()
        .set_limit(size)
        .set_size_hint(size);
    let raw = zune_inflate::DeflateDecoder::new_with_options(&c.data, options)
        .decode_zlib()
        .ok()?;
    if raw.len() != size {
        return None;
    }
    let px = unfilter(&raw, h, stride, (channels * depth).div_ceil(8))?;
    let top = ((1u32 << depth) - 1) as f32;
    let sample = |row: &[u8], k: usize| -> f32 {
        let v = match depth {
            16 => u32::from(u16::from_be_bytes([row[2 * k], row[2 * k + 1]])),
            8 => u32::from(row[k]),
            _ => {
                let bit = k * depth;
                u32::from(row[bit / 8] >> (8 - depth - bit % 8)) & ((1 << depth) - 1)
            }
        };
        v as f32
    };
    let mut luma = Vec::with_capacity(w * h);
    for r in 0..h {
        let row = &px[r * stride..(r + 1) * stride];
        for x in 0..w {
            let k = x * channels;
            let y = match color {
                0 => luminance([sample(row, k) / top; 3], 1.0),
                2 => luminance(
                    [
                        sample(row, k) / top,
                        sample(row, k + 1) / top,
                        sample(row, k + 2) / top,
                    ],
                    1.0,
                ),
                3 => {
                    let i = sample(row, k) as usize * 3;
                    let p = c.palette.get(i..i + 3)?;
                    luminance(
                        [
                            f32::from(p[0]) / 255.0,
                            f32::from(p[1]) / 255.0,
                            f32::from(p[2]) / 255.0,
                        ],
                        1.0,
                    )
                }
                4 => luminance([sample(row, k) / top; 3], sample(row, k + 1) / top),
                _ => luminance(
                    [
                        sample(row, k) / top,
                        sample(row, k + 1) / top,
                        sample(row, k + 2) / top,
                    ],
                    sample(row, k + 3) / top,
                ),
            };
            luma.push(y);
        }
    }
    Some(Raster { w, h, luma })
}

const FAR: f32 = 1e20;

fn squared_1d(f: &[f32], d: &mut [f32], v: &mut [usize], z: &mut [f32]) {
    let n = f.len();
    let meet = |q: usize, p: usize| -> f32 {
        ((f[q] + (q * q) as f32) - (f[p] + (p * p) as f32)) / (2 * (q - p)) as f32
    };
    let mut k = 0usize;
    v[0] = 0;
    z[0] = f32::NEG_INFINITY;
    z[1] = f32::INFINITY;
    for q in 1..n {
        let mut s = meet(q, v[k]);
        while s <= z[k] {
            k -= 1;
            s = meet(q, v[k]);
        }
        k += 1;
        v[k] = q;
        z[k] = s;
        z[k + 1] = f32::INFINITY;
    }
    k = 0;
    for (q, out) in d.iter_mut().enumerate().take(n) {
        while z[k + 1] < q as f32 {
            k += 1;
        }
        let dq = q as f32 - v[k] as f32;
        *out = dq * dq + f[v[k]];
    }
}

pub struct Field {
    pub w: usize,
    pub h: usize,
    pub px: Vec<f32>,
}

impl Field {
    pub fn of(ink: &[bool], w: usize, h: usize) -> Field {
        let mut grid: Vec<f32> = ink.iter().map(|&i| if i { 0.0 } else { FAR }).collect();
        let n = w.max(h);
        let (mut f, mut d) = (vec![0f32; n], vec![0f32; n]);
        let (mut v, mut z) = (vec![0usize; n], vec![0f32; n + 1]);
        for x in 0..w {
            for y in 0..h {
                f[y] = grid[y * w + x];
            }
            squared_1d(&f[..h], &mut d[..h], &mut v, &mut z);
            for y in 0..h {
                grid[y * w + x] = d[y];
            }
        }
        for y in 0..h {
            f[..w].copy_from_slice(&grid[y * w..(y + 1) * w]);
            squared_1d(&f[..w], &mut d[..w], &mut v, &mut z);
            grid[y * w..(y + 1) * w].copy_from_slice(&d[..w]);
        }
        Field {
            w,
            h,
            px: grid
                .into_iter()
                .map(|d| deep_canvas::ops::sqrt(f64::from(d)) as f32)
                .collect(),
        }
    }

    pub fn at(&self, p: V2) -> f64 {
        let max = [(self.w - 1) as f64, (self.h - 1) as f64];
        let c = [p[0].clamp(0.0, max[0]), p[1].clamp(0.0, max[1])];
        let outside = deep_canvas::ops::hypot(p[0] - c[0], p[1] - c[1]);
        let (x0, y0) = (c[0].floor() as usize, c[1].floor() as usize);
        let (x1, y1) = ((x0 + 1).min(self.w - 1), (y0 + 1).min(self.h - 1));
        let (fx, fy) = (c[0] - x0 as f64, c[1] - y0 as f64);
        let g = |x: usize, y: usize| f64::from(self.px[y * self.w + x]);
        let top = g(x0, y0) * (1.0 - fx) + g(x1, y0) * fx;
        let bottom = g(x0, y1) * (1.0 - fx) + g(x1, y1) * fx;
        top * (1.0 - fy) + bottom * fy + outside
    }
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut c = 0xffff_ffffu32;
    for &b in bytes {
        c ^= u32::from(b);
        for _ in 0..8 {
            c = if c & 1 == 1 {
                0xedb8_8320 ^ (c >> 1)
            } else {
                c >> 1
            };
        }
    }
    !c
}

fn chunk(out: &mut Vec<u8>, name: &[u8; 4], body: &[u8]) {
    out.extend_from_slice(&(body.len() as u32).to_be_bytes());
    let start = out.len();
    out.extend_from_slice(name);
    out.extend_from_slice(body);
    let crc = crc32(&out[start..]);
    out.extend_from_slice(&crc.to_be_bytes());
}

pub fn write_rgb(w: usize, h: usize, rgb: &[u8]) -> Vec<u8> {
    let mut lines = Vec::with_capacity(h * (3 * w + 1));
    for r in 0..h {
        lines.push(0);
        lines.extend_from_slice(&rgb[r * 3 * w..(r + 1) * 3 * w]);
    }
    let mut head = Vec::with_capacity(13);
    head.extend_from_slice(&(w as u32).to_be_bytes());
    head.extend_from_slice(&(h as u32).to_be_bytes());
    head.extend_from_slice(&[8, 2, 0, 0, 0]);
    let mut out = SIGNATURE.to_vec();
    chunk(&mut out, b"IHDR", &head);
    chunk(
        &mut out,
        b"IDAT",
        &zune_inflate::DeflateEncoder::new(&lines).encode_zlib(),
    );
    chunk(&mut out, b"IEND", &[]);
    out
}
