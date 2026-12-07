use std::time::Instant;

use basisu_c_sys::extra::types::Extent3d;
use basisu_c_sys::extra::{
    basisu_encoder_init, basisu_transcoder_init, BasisuEncoder, BasisuEncoderParams,
    BasisuTranscoder, ChannelType, SourceImage, SourceImageFormat, SupportedTextureCompression,
};
use basisu_c_sys::{common, BasisTextureFormat, TranscodeTargetFormat as T};
use deep_codecs::maps::{ready, Blocks, Role};
use serde_json::json;

fn role_of(word: &str) -> Role {
    Role::read(word).unwrap_or_else(|| panic!("no role {word}"))
}

fn blocks_of(word: &str) -> Blocks {
    match word {
        "bc" => Blocks::Bc,
        "astc" => Blocks::Astc,
        "none" => Blocks::None,
        _ => panic!("no blocks {word}"),
    }
}

fn image(role: &str, size: u32) -> Vec<u8> {
    let s = size as f64;
    let mut px = Vec::with_capacity((size * size * 4) as usize);
    for y in 0..size {
        for x in 0..size {
            let (fx, fy) = (x as f64 / s, y as f64 / s);
            let texel = match role {
                "normal" => {
                    let nx = 0.6 * (fx * std::f64::consts::TAU * 2.0).sin();
                    let ny = 0.45 * (fy * std::f64::consts::TAU * 3.0).cos();
                    let nz = (1.0 - nx * nx - ny * ny).max(0.0).sqrt();
                    [nx, ny, nz].map(|c| ((c * 0.5 + 0.5) * 255.0).round() as u8)
                }
                "single" => {
                    let r = ((fx - 0.5).powi(2) + (fy - 0.4).powi(2)).sqrt();
                    let v = (255.0 * (1.0 - r * 1.3).clamp(0.0, 1.0)).round() as u8;
                    [v, v, v]
                }
                _ => [
                    (fx * 255.0).round() as u8,
                    (fy * 255.0).round() as u8,
                    (127.5 + 100.0 * ((fx + fy) * std::f64::consts::TAU).sin()).round() as u8,
                ],
            };
            px.extend_from_slice(&[texel[0], texel[1], texel[2], 255]);
        }
    }
    px
}

fn encode(codec: &str, role: &str, size: u32) -> Vec<u8> {
    basisu_encoder_init();
    let format = match codec {
        "uastc" => BasisTextureFormat::UastcLdr4x4,
        _ => BasisTextureFormat::Etc1s,
    };
    let params = match role {
        "color" => BasisuEncoderParams::new_with_srgb_defaults(format),
        _ => BasisuEncoderParams::new_with_linear_defaults(format),
    }
    .with_flags(common::BU_COMP_FLAGS_GEN_MIPS_CLAMP as u64);
    let px = image(role, size);
    let mut enc = BasisuEncoder::new();
    enc.set_image(SourceImage {
        data: &px,
        format: SourceImageFormat::Rgba8,
        size: Extent3d {
            width: size,
            height: size,
            depth_or_array_layers: 1,
        },
    })
    .expect("the reference encoder takes the image");
    enc.compress(params).expect("the reference encoder compresses")
}

fn reference(data: &[u8], target: T, srgb: bool) -> Vec<u8> {
    basisu_transcoder_init();
    let t = BasisuTranscoder::new(data, SupportedTextureCompression::all(), ChannelType::Auto)
        .expect("the reference transcoder reads the file");
    t.transcode(Some(target), Some(srgb))
        .expect("the reference transcoder transcodes")
        .data
}

fn reference_target(role: &str, blocks: &str) -> (T, bool) {
    match (role, blocks) {
        (_, "astc") => (T::AstcLdr4x4Rgba, role == "color"),
        ("normal", _) => (T::Bc5Rg, false),
        ("single", _) => (T::Bc4R, false),
        ("color", _) => (T::Bc7Rgba, true),
        _ => (T::Bc7Rgba, false),
    }
}

fn decode(format: &str, w: usize, h: usize, mips: u32, data: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut at = 0;
    for level in 0..mips {
        let (lw, lh) = ((w >> level).max(1), (h >> level).max(1));
        let blocks = lw.div_ceil(4) * lh.div_ceil(4);
        let per = if format.starts_with("bc4") { 8 } else { 16 };
        let len = blocks * per;
        let chunk = data.get(at..at + len).unwrap_or_else(|| {
            panic!("level {level} runs past the data ({} B)", data.len())
        });
        let mut texels = vec![0u32; lw * lh];
        let decoded = match format {
            f if f.starts_with("bc7") => texture2ddecoder::decode_bc7(chunk, lw, lh, &mut texels),
            f if f.starts_with("bc5") => texture2ddecoder::decode_bc5(chunk, lw, lh, &mut texels),
            f if f.starts_with("bc4") => texture2ddecoder::decode_bc4(chunk, lw, lh, &mut texels),
            f if f.starts_with("astc-4x4") => {
                texture2ddecoder::decode_astc(chunk, lw, lh, 4, 4, &mut texels)
            }
            f => panic!("no decoder for {f}"),
        };
        decoded.unwrap_or_else(|e| panic!("level {level}: {e}"));
        for t in texels {
            let [b, g, r, a] = t.to_le_bytes();
            out.extend_from_slice(&[r, g, b, a]);
        }
        at += len;
    }
    out
}

fn p50(mut v: Vec<f64>) -> f64 {
    v.sort_by(f64::total_cmp);
    v[v.len() / 2]
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let a = |i: usize| args.get(i).cloned().unwrap_or_default();
    match a(0).as_str() {
        "fixture" => {
            let size: u32 = a(3).parse().expect("a size");
            let ktx2 = encode(&a(1), &a(2), size);
            std::fs::write(a(4), &ktx2).expect("the fixture is written");
            println!("{}", json!({"ktx2": ktx2.len()}));
        }
        "ready" => {
            let data = std::fs::read(a(3)).expect("the KTX2 file");
            let r = ready(&data, role_of(&a(1)), None, blocks_of(&a(2)), false)
                .unwrap_or_else(|e| panic!("ready refused: {e}"));
            std::fs::write(a(4), &r.data).expect("the texels are written");
            println!(
                "{}",
                json!({"format": r.format, "size": r.size, "mips": r.mips, "bytes": r.bytes()})
            );
        }
        "decode" => {
            let data = std::fs::read(a(5)).expect("the block texels");
            let rgba = decode(
                &a(1),
                a(2).parse().unwrap(),
                a(3).parse().unwrap(),
                a(4).parse().unwrap(),
                &data,
            );
            std::fs::write(a(6), &rgba).expect("the decoded texels are written");
            println!("{}", json!({"bytes": rgba.len()}));
        }
        "speed" => {
            let (codec, role, blocks) = (a(1), a(2), a(3));
            let size: u32 = a(4).parse().expect("a size");
            let runs: usize = a(5).parse().expect("a run count");
            let ktx2 = encode(&codec, &role, size);
            let (target, srgb) = reference_target(&role, &blocks);
            let (r, b) = (role_of(&role), blocks_of(&blocks));
            let (mut ours, mut theirs) = (Vec::new(), Vec::new());
            for _ in 0..runs {
                let t = Instant::now();
                let out = ready(&ktx2, r, None, b, false).expect("ready transcodes");
                ours.push(t.elapsed().as_secs_f64());
                std::hint::black_box(out.data);
                let t = Instant::now();
                std::hint::black_box(reference(&ktx2, target, srgb));
                theirs.push(t.elapsed().as_secs_f64());
            }
            let (o, t) = (p50(ours), p50(theirs));
            println!(
                "{}",
                json!({"codec": codec, "role": role, "blocks": blocks, "size": size, "runs": runs,
                       "ours_p50_s": o, "reference_p50_s": t})
            );
        }
        other => panic!("no command {other}"),
    }
}
