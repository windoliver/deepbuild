//! Issue #423: a material's texture maps, made ready for the GPU in the decode worker (canvas
//! primitives: Material: texture maps). A KTX2 map (Basis Universal ETC1S or UASTC) is transcoded
//! once to a block format the GPU samples directly, chosen by the map's role, never the file's
//! tag: base color and emission to BC7 in sRGB, a normal map to BC5, a single-channel map to BC4,
//! other data maps to linear BC7; RGBA8 where the adapter has no BC, or where the map's size isn't
//! whole 4 × 4 blocks or it lacks its full mip chain. A PNG or JPEG map decodes to RGBA8 with its
//! mips made here, base color and emission filtered in linear light. Every map is kept by the hash
//! of its source, its role, its cutoff and its format, so a second load transcodes nothing.
//! #1040: the web player runs the same code on its one thread, and where its adapter has ASTC but
//! no BC a KTX2 map transcodes to ASTC 4 × 4 instead, in sRGB for the color roles.
//! #3257: a mask's map keeps, level by level, the share of level 0 its cutoff keeps, and the color
//! of a map whose alpha is drawn is weighted by it ([`cutout`]).

mod cutout;

use serde_json::{json, Value};

/// The transcoder a block map's key names: the basisu the lock file pins (#1996, build.rs).
pub const TRANSCODER: &str = concat!("basisu ", env!("DEEP_BASISU_VERSION"));

/// What a map is for: its role decides its format and how its texels decode.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Role {
    /// Base color whose alpha a mask or a blend draws: sRGB, its mips' color weighted by alpha.
    BaseColor,
    /// Emission, and base color whose alpha isn't drawn: sRGB.
    Color,
    /// A tangent-space normal map: two channels, z rebuilt in shading.
    Normal,
    /// One channel, such as an occlusion map of its own.
    Single(usize),
    /// Every other data map (metallic-roughness, ORM): linear.
    Data,
}

impl Role {
    pub fn read(word: &str) -> Option<Role> {
        Some(match word {
            "base_color" => Role::BaseColor,
            "emission" | "color" => Role::Color,
            "normal" | "normal_map" => Role::Normal,
            "single" | "occlusion" | "single_r" => Role::Single(0),
            "single_g" => Role::Single(1),
            "single_a" => Role::Single(3),
            "metallic_roughness" | "data" | "orm" => Role::Data,
            _ => return None,
        })
    }

    fn srgb(self) -> bool {
        matches!(self, Role::BaseColor | Role::Color)
    }
}

/// The block formats the adapter samples: BC (macOS, and wherever the adapter has
/// texture-compression-bc), ASTC 4 × 4 (the web where it has only texture-compression-astc), or
/// neither, where every map is RGBA8.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Blocks {
    Bc,
    Astc,
    None,
}

/// A map ready to upload: its format's name (as wgpu spells it), size, mip count and every mip's
/// texels end to end, largest first; for a mask's map, the share of each level its cutoff keeps.
pub struct Ready {
    pub format: &'static str,
    pub size: [u32; 2],
    pub mips: u32,
    pub data: Vec<u8>,
    pub kept: Option<Vec<f32>>,
}

impl Ready {
    /// The bytes the device holds.
    pub fn bytes(&self) -> u64 {
        self.data.len() as u64
    }

    pub fn json(&self) -> Value {
        let mut v = json!({"format": self.format, "size": self.size, "mips": self.mips, "bytes": self.bytes()});
        if let Some(kept) = &self.kept {
            v["kept"] = json!(kept);
        }
        v
    }
}

/// A full chain's mip count for a `w` × `h` map.
pub fn full_chain(w: u32, h: u32) -> u32 {
    32 - w.max(h).max(1).leading_zeros()
}

/// Whether `data` is a KTX2 container.
pub fn is_ktx2(data: &[u8]) -> bool {
    data.starts_with(&[
        0xAB, b'K', b'T', b'X', b' ', b'2', b'0', 0xBB, b'\r', b'\n', 0x1A, b'\n',
    ])
}

/// `data` made ready for role `role` on an adapter that samples `blocks`, its alpha cut at
/// `cutoff` where a mask samples it; a PNG or JPEG decodes as stored, whatever gamma or ICC
/// profile it carries, except under the planted `gamma` that applies a PNG's gAMA (#423 AC4's
/// wrong program).
pub fn ready(
    data: &[u8],
    role: Role,
    cutoff: Option<f32>,
    blocks: Blocks,
    gamma: bool,
) -> Result<Ready, String> {
    if is_ktx2(data) {
        return transcode(data, role, cutoff, blocks);
    }
    let img = image::load_from_memory(data)
        .map_err(|e| format!("an unreadable image: {e}"))?
        .into_rgba8();
    let (w, h) = img.dimensions();
    let mut px = img.into_raw();
    if let Some(g) = gamma.then(|| png_gamma(data)).flatten() {
        // The planted decoder's display correction: stored^(1 ÷ (gAMA × 2.2)).
        let e = 1.0 / (g * 2.2);
        for p in px.as_chunks_mut::<4>().0 {
            for c in &mut p[..3] {
                *c = ((f64::from(*c) / 255.0).powf(e) * 255.0).round() as u8;
            }
        }
    }
    Ok(rgba8(w, h, px, role, cutoff))
}

/// A PNG's gAMA value, if it has one.
fn png_gamma(data: &[u8]) -> Option<f64> {
    let mut at = 8;
    while at + 12 <= data.len() {
        let len = u32::from_be_bytes(data[at..at + 4].try_into().ok()?) as usize;
        if &data[at + 4..at + 8] == b"gAMA" && len == 4 {
            let v = u32::from_be_bytes(data[at + 8..at + 12].try_into().ok()?);
            return Some(f64::from(v) / 100_000.0);
        }
        at += 12 + len;
    }
    None
}

fn transcode(
    data: &[u8],
    role: Role,
    cutoff: Option<f32>,
    blocks: Blocks,
) -> Result<Ready, String> {
    use basisu::TargetFormat as T;
    if let Some(why) = unread_header(data) {
        return Err(why);
    }
    let t = basisu::Transcoder::new(data).map_err(unreadable)?;
    if t.layer_count() > 1 || t.face_count() > 1 || t.is_video() {
        return Err("a KTX2 map with layers, faces or frames".into());
    }
    let (width, height) = t.base_dimensions();
    let levels = t.level_count();
    let whole = width % 4 == 0 && height % 4 == 0;
    let chain = levels == full_chain(width, height);
    let levels = levels - u32::from(planted("transcoder_drops_mips") && levels > 1);
    let swaps = role == Role::Normal && planted("transcoder_swaps_normal_channels");
    let srgb = role.srgb();
    // ASTC keeps a map's own channels, and no ASTC view swizzles: a normal map whose y is in
    // alpha decodes, its x and y laid in red and green as RGBA8.
    let swizzled = blocks == Blocks::Astc && role == Role::Normal && xy_in_red_alpha(data);
    let uastc = t.source_format() == basisu::SourceFormat::UastcLdr;
    let channel = match role {
        Role::Single(c) => c,
        _ => 0,
    };
    let moved = channel != 0 && blocks == Blocks::Astc;
    if blocks == Blocks::None || !(whole && chain) || swizzled || moved {
        // Its top level alone; the mips are made here, as for a PNG.
        let mut px = texels(&t, data, T::Rgba32, 1, false, 0)?;
        if swizzled {
            for p in px.as_chunks_mut::<4>().0 {
                *p = [p[0], p[3], 0, 255];
                if swaps {
                    p.swap(0, 1);
                }
            }
        }
        return Ok(rgba8(width, height, px, role, cutoff));
    }
    let ready = |format, data| Ready {
        format,
        size: [width, height],
        mips: levels,
        data,
        kept: None,
    };
    if blocks == Blocks::Astc {
        let format = if srgb {
            "astc-4x4-unorm-srgb"
        } else {
            "astc-4x4-unorm"
        };
        return Ok(ready(
            format,
            texels(&t, data, T::Astc4x4Rgba, levels, false, 0)?,
        ));
    }
    let (target, format) = match role {
        Role::BaseColor | Role::Color => (T::Bc7Rgba, "bc7-rgba-unorm-srgb"),
        Role::Normal => (T::Bc5Rg, "bc5-rg-unorm"),
        Role::Single(_) => (T::Bc4R, "bc4-r-unorm"),
        Role::Data => (T::Bc7Rgba, "bc7-rgba-unorm"),
    };
    // Basis Universal's BC5 takes x from red and y from alpha (UASTC's RRRG, ETC1S's alpha slice).
    // A normal map with y in green, as its data format descriptor says, takes BC5 from red and green:
    // per block from UASTC, and from ETC1S's blocks, each holding four values a channel.
    let green = role == Role::Normal && !xy_in_red_alpha(data);
    if green && !uastc {
        let xy: &[usize] = if swaps { &[1, 0] } else { &[0, 1] };
        return Ok(ready(format, etc1s_bc(&t, levels, xy)?));
    }
    if channel == 3 && !uastc && t.has_alpha() {
        let bc5 = texels(&t, data, T::Bc5Rg, levels, false, 0)?;
        let alpha = bc5.as_chunks::<16>().0.iter().flat_map(|b| &b[8..]);
        return Ok(ready(format, alpha.copied().collect()));
    }
    if channel != 0 && !uastc {
        return Ok(ready(format, etc1s_bc(&t, levels, &[channel])?));
    }
    let mut out = texels(&t, data, target, levels, green, channel)?;
    if swaps {
        for b in out.as_chunks_mut::<16>().0 {
            let (x, y) = b.split_at_mut(8);
            x.swap_with_slice(y);
        }
    }
    Ok(ready(format, out))
}

fn planted(name: &str) -> bool {
    cfg!(feature = "env-plants") && std::env::var("DEEP_CODECS_PLANT").is_ok_and(|p| p == name)
}

fn unread_header(data: &[u8]) -> Option<String> {
    let field = |at: usize| {
        data.get(at..at + 4)
            .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    };
    let fields = [
        ("vkFormat", 12, 0),
        ("pixelDepth", 28, 1),
        ("layerCount", 32, 1),
        ("faceCount", 36, 1),
    ];
    fields.into_iter().find_map(|(name, at, most)| {
        let v = field(at)?;
        (v > most).then(|| {
            format!("a KTX2 with {name} {v}, which the transcoder doesn't read: it reads one 2D image of Basis Universal blocks")
        })
    })
}

fn unreadable(e: basisu::Error) -> String {
    format!("a KTX2 the transcoder can't read: {e:?}")
}

fn texels(
    t: &basisu::Transcoder,
    data: &[u8],
    target: basisu::TargetFormat,
    levels: u32,
    green: bool,
    channel: usize,
) -> Result<Vec<u8>, String> {
    if t.source_format() != basisu::SourceFormat::UastcLdr {
        let each = (0..levels)
            .map(|level| move || t.transcode(level, target, basisu::DecodeFlags::NONE))
            .collect();
        return Ok(in_parallel(each)
            .into_iter()
            .collect::<Result<Vec<_>, _>>()
            .map_err(unreadable)?
            .concat());
    }
    let header = basisu::ktx2::Ktx2Header::parse(data).ok_or("a KTX2 the transcoder can't read")?;
    let sizes = (0..levels)
        .map(|level| t.output_size(level, target))
        .collect::<Result<Vec<_>, _>>()
        .map_err(unreadable)?;
    let mut out = vec![0u8; sizes.iter().sum()];
    let rows: u32 = (0..levels).map(|l| (height_at(t, l)).div_ceil(4)).sum();
    let per_band = rows.div_ceil(cores()).max(1);
    let alpha = header.has_alpha;
    let mut rest = out.as_mut_slice();
    let read = std::thread::scope(|s| {
        let (mut done, mut running) = (Vec::new(), Vec::new());
        for (level, l) in header.levels[..levels as usize].iter().enumerate() {
            let (w, h) = (width_at(t, level as u32), height_at(t, level as u32));
            let (bx, by) = (w.div_ceil(4), h.div_ceil(4));
            let (mut left, after) = std::mem::take(&mut rest).split_at_mut(sizes[level]);
            rest = after;
            let mut source = uastc_level(data, header.supercompression, l)?;
            let mut row = 0;
            while row < by {
                let n = per_band.min(by - row);
                let ph = (h - row * 4).min(n * 4);
                let len = sizes[level] * n as usize / by as usize;
                let len = if target == basisu::TargetFormat::Rgba32 {
                    (w * ph * 4) as usize
                } else {
                    len
                };
                let (band, after) = std::mem::take(&mut left).split_at_mut(len);
                left = after;
                let mut blocks = vec![0u8; (n * bx * 16) as usize];
                source
                    .read_exact(&mut blocks)
                    .map_err(|e| format!("a KTX2 level that doesn't inflate: {e}"))?;
                let mut job = move || match (green, channel) {
                    (true, _) => blocks
                        .as_chunks::<16>()
                        .0
                        .iter()
                        .zip(band.as_chunks_mut::<16>().0)
                        .try_for_each(|(b, o)| {
                            *o = basisu::uastc::bc3_bc5::transcode_uastc_to_bc5(b, false, 0, 1)?;
                            Some(())
                        }),
                    (false, 1..) => blocks
                        .as_chunks::<16>()
                        .0
                        .iter()
                        .zip(band.as_chunks_mut::<8>().0)
                        .try_for_each(|(b, o)| {
                            *o = basisu::uastc::bc4::transcode_uastc_to_bc4(b, false, channel)?;
                            Some(())
                        }),
                    (false, 0) => basisu::dispatch::transcode_uastc(
                        &blocks,
                        alpha,
                        bx,
                        n,
                        w,
                        ph,
                        target as i32,
                        0,
                        band,
                    ),
                };
                match cfg!(target_arch = "wasm32") {
                    true => done.push(job()),
                    false => running.push(s.spawn(job)),
                }
                row += n;
            }
        }
        done.extend(
            running
                .into_iter()
                .map(|r| r.join().expect("a transcode thread")),
        );
        Ok::<_, String>(done.into_iter().all(|b| b.is_some()))
    })?;
    match read {
        true => Ok(out),
        false => Err("a KTX2 with a block the transcoder can't read".into()),
    }
}

fn etc1s_bc(t: &basisu::Transcoder, levels: u32, lanes: &[usize]) -> Result<Vec<u8>, String> {
    let each = (0..levels)
        .map(|level| {
            move || {
                t.transcode(
                    level,
                    basisu::TargetFormat::Etc1Rgb,
                    basisu::DecodeFlags::NONE,
                )
            }
        })
        .collect();
    let etc1 = in_parallel(each)
        .into_iter()
        .collect::<Result<Vec<_>, _>>()
        .map_err(unreadable)?;
    let total: u32 = (0..levels).map(|l| height_at(t, l).div_ceil(4)).sum();
    let per = total.div_ceil(cores()).max(1);
    let mut jobs = Vec::new();
    for (level, blocks) in etc1.iter().enumerate() {
        let (w, h) = (width_at(t, level as u32), height_at(t, level as u32));
        let across = w.div_ceil(4) as usize;
        let rows = blocks.as_chunks::<8>().0.chunks(across);
        for (first, band) in rows.collect::<Vec<_>>().chunks(per as usize).enumerate() {
            let band = band.to_vec();
            let first = first * per as usize;
            jobs.push(move || {
                let mut out = Vec::new();
                for (by, row) in band.iter().enumerate() {
                    for (bx, b) in row.iter().enumerate() {
                        let left = (w - bx as u32 * 4, h - (first + by) as u32 * 4);
                        out.extend(etc1_bc(b, left.0, left.1, lanes));
                    }
                }
                out
            });
        }
    }
    Ok(in_parallel(jobs).concat())
}

fn etc1_bc(b: &[u8; 8], w: u32, h: u32, lanes: &[usize]) -> Vec<u8> {
    let colors = basisu::etc::block::DecoderEtcBlock { m_bytes: *b }.get_block_colors(0);
    let planes = u32::from_be_bytes([b[4], b[5], b[6], b[7]]);
    let picks: [usize; 16] = std::array::from_fn(|k| {
        let p = (k as u32 % 4).min(w - 1) * 4 + (k as u32 / 4).min(h - 1);
        [2, 3, 1, 0][((planes >> (16 + p) & 1) << 1 | (planes >> p & 1)) as usize]
    });
    (lanes.iter())
        .flat_map(|&c| bc4(colors.map(|x| x.c[c]), &picks))
        .collect()
}

fn width_at(t: &basisu::Transcoder, level: u32) -> u32 {
    (t.base_dimensions().0 >> level).max(1)
}

fn height_at(t: &basisu::Transcoder, level: u32) -> u32 {
    (t.base_dimensions().1 >> level).max(1)
}

fn uastc_level<'a>(
    data: &'a [u8],
    scheme: u32,
    l: &basisu::ktx2::LevelIndex,
) -> Result<Box<dyn ruzstd::io::Read + 'a>, String> {
    let stored = data
        .get(l.byte_offset as usize..(l.byte_offset + l.byte_length) as usize)
        .ok_or("a KTX2 level past its data")?;
    match scheme {
        0 => Ok(Box::new(stored)),
        2 => Ok(Box::new(ruzstd::StreamingDecoder::new(stored).map_err(
            |e| format!("a KTX2 level that doesn't inflate: {e}"),
        )?)),
        n => Err(format!("a KTX2 with supercompression scheme {n}")),
    }
}

fn cores() -> u32 {
    std::thread::available_parallelism().map_or(1, |n| n.get() as u32)
}

fn in_parallel<T: Send, F: FnOnce() -> T + Send>(jobs: Vec<F>) -> Vec<T> {
    if cfg!(target_arch = "wasm32") || jobs.len() < 2 {
        return jobs.into_iter().map(|j| j()).collect();
    }
    std::thread::scope(|s| {
        let running: Vec<_> = jobs.into_iter().map(|j| s.spawn(j)).collect();
        running
            .into_iter()
            .map(|r| r.join().expect("a transcode thread"))
            .collect()
    })
}

/// Whether a KTX2's data format descriptor puts a two-channel map's y in alpha: UASTC whose
/// first sample is RRRG, or ETC1S with a second (alpha) slice.
fn xy_in_red_alpha(data: &[u8]) -> bool {
    let u32_at = |at: usize| {
        data.get(at..at + 4)
            .map(|b| u32::from_le_bytes(b.try_into().unwrap()))
    };
    let Some(dfd) = u32_at(48).map(|d| d as usize) else {
        return false;
    };
    let model = data.get(dfd + 12).copied();
    let channel = |k: usize| data.get(dfd + 28 + 16 * k + 3).map(|c| c & 15);
    match model {
        Some(166) => channel(0) == Some(5),
        Some(163) => channel(1) == Some(15),
        _ => false,
    }
}

fn bc4(values: [u8; 4], picks: &[usize; 16]) -> [u8; 8] {
    let (hi, lo) = (
        picks.iter().map(|&p| values[p]).max().unwrap(),
        picks.iter().map(|&p| values[p]).min().unwrap(),
    );
    let palette: [f32; 8] = std::array::from_fn(|i| match i {
        0 => f32::from(hi),
        1 => f32::from(lo),
        i => ((8 - i) as f32 * f32::from(hi) + (i - 1) as f32 * f32::from(lo)) / 7.0,
    });
    let nearest = values.map(|x| match hi == lo {
        true => 0,
        false => (0..8)
            .min_by(|a, b| {
                (palette[*a] - f32::from(x))
                    .abs()
                    .total_cmp(&(palette[*b] - f32::from(x)).abs())
            })
            .unwrap() as u64,
    });
    let bits = picks
        .iter()
        .enumerate()
        .fold(0u64, |bits, (k, &p)| bits | nearest[p] << (3 * k));
    let mut out = [hi, lo, 0, 0, 0, 0, 0, 0];
    out[2..].copy_from_slice(&bits.to_le_bytes()[..6]);
    out
}

fn to_linear(c: u8) -> f32 {
    deep_canvas::color::srgb_decode(f64::from(c) / 255.0) as f32
}

fn from_linear(c: f32) -> u8 {
    (deep_canvas::color::srgb_encode(f64::from(c)) * 255.0)
        .round()
        .clamp(0.0, 255.0) as u8
}

/// RGBA8 texels with their full mip chain. Alpha that is 255 throughout, or that nothing draws,
/// leaves each level a 2 × 2 box of the one above ([`boxed`]); a map whose alpha is drawn is
/// [`cutout::chain`]'s.
fn rgba8(w: u32, h: u32, mut top: Vec<u8>, role: Role, cutoff: Option<f32>) -> Ready {
    if let Role::Single(c @ 1..) = role {
        for p in top.as_chunks_mut::<4>().0 {
            p[0] = p[c];
        }
    }
    let srgb = role.srgb();
    let drawn = role == Role::BaseColor;
    let opaque = || top.as_chunks::<4>().0.iter().all(|p| p[3] == 255);
    let (data, kept) = if drawn && !opaque() {
        cutout::chain([w, h], top, cutoff)
    } else {
        let whole = |c| vec![f32::from(cutout::kept(255, c)); full_chain(w, h) as usize];
        let kept = cutoff.filter(|_| drawn).map(whole);
        (boxed(w, h, top, srgb), kept)
    };
    Ready {
        format: if srgb {
            "rgba8unorm-srgb"
        } else {
            "rgba8unorm"
        },
        size: [w, h],
        mips: full_chain(w, h),
        data,
        kept,
    }
}

/// `top` and every level below it, each a 2 × 2 box of the one above (edge texels repeated on an
/// odd side); an sRGB map's color channels averaged in linear light.
fn boxed(w: u32, h: u32, top: Vec<u8>, srgb: bool) -> Vec<u8> {
    let linear: [f32; 256] = std::array::from_fn(|c| to_linear(c as u8));
    let mut data = top.clone();
    let (mut lw, mut lh, mut level) = (w, h, top);
    for _ in 1..full_chain(w, h) {
        let (nw, nh) = ((lw / 2).max(1), (lh / 2).max(1));
        let mut next = vec![0u8; (nw * nh * 4) as usize];
        for y in 0..nh {
            for x in 0..nw {
                for c in 0..4 {
                    let mut sum = 0.0;
                    for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                        let sx = (2 * x + dx).min(lw - 1);
                        let sy = (2 * y + dy).min(lh - 1);
                        let v = level[((sy * lw + sx) * 4 + c) as usize];
                        sum += if srgb && c < 3 {
                            linear[usize::from(v)]
                        } else {
                            f32::from(v) / 255.0
                        };
                    }
                    let avg = sum / 4.0;
                    next[((y * nw + x) * 4 + c) as usize] = if srgb && c < 3 {
                        from_linear(avg)
                    } else {
                        (avg * 255.0).round() as u8
                    };
                }
            }
        }
        data.extend_from_slice(&next);
        (lw, lh, level) = (nw, nh, next);
    }
    data
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_map_decode_and_encode_are_the_cores_for_every_code() {
        for c in 0..=255u8 {
            let core = deep_canvas::color::srgb_decode(f64::from(c) / 255.0);
            assert_eq!(
                super::to_linear(c).to_bits(),
                (core as f32).to_bits(),
                "maps to_linear at code {c}"
            );
            assert_eq!(
                super::from_linear(core as f32),
                c,
                "maps from_linear at code {c}"
            );
        }
    }
}
