use deep_canvas::color::{srgb_decode, srgb_encode};
use deep_codecs::maps::{ready, Blocks, Role};
use serde_json::json;

fn png_of(codes: [u8; 2]) -> Vec<u8> {
    let px: Vec<u8> = codes.iter().flat_map(|&c| [c, c, c, 255]).collect();
    let img = image::RgbaImage::from_raw(2, 1, px).expect("a 2 × 1 image");
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::Png).expect("a PNG");
    out.into_inner()
}

fn core_mip(codes: [u8; 2]) -> u8 {
    let lin = |c: u8| srgb_decode(f64::from(c) / 255.0) as f32;
    let avg = (lin(codes[0]) + lin(codes[1]) + lin(codes[0]) + lin(codes[1])) / 4.0;
    (srgb_encode(f64::from(avg)) * 255.0).round().clamp(0.0, 255.0) as u8
}

fn main() {
    let mut rows = Vec::new();
    let mut errors = Vec::new();
    for c in 0..=255u8 {
        for codes in [[c, c], [c, 255 - c]] {
            match ready(&png_of(codes), Role::BaseColor, None, Blocks::None, false) {
                Ok(r) => rows.push(json!({"codes": codes, "mip": r.data.get(8).copied(), "core": core_mip(codes)})),
                Err(e) => errors.push(format!("deep_codecs::maps::ready refused codes {codes:?}: {e}")),
            }
        }
    }
    println!("{}", json!({"def": "deep_codecs::maps (to_linear, from_linear) through maps::ready's mip chain", "rows": rows, "errors": errors}));
}
