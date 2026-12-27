//! Render-back draws the same bytes in any build (#674 AC3: "an image without sampling draws byte
//! for byte as it does on the base commit"): a build of several packages, such as
//! `cargo build --workspace`, turns on vello_cpu's u8 pipeline beside the f32 one, and render-back
//! must still draw on the f32 pipeline. Draws #674's sprite through `deep-show run` with no crop,
//! as the base commit drew it (render-back honors `crop` since #499, #3151), against that draw.
mod common;

use serde_json::json;

const DOC: &str = "01JB7D00000000000000000001";

/// #674's 5 × 3 sprite of smooth colors, its right column half transparent.
fn sprite() -> Vec<u8> {
    let mut rgba = Vec::new();
    for y in 0..3u8 {
        for x in 0..5u8 {
            rgba.extend([
                40 + 50 * x,
                30 + 90 * y,
                200 - 30 * x - 20 * y,
                if x == 4 { 160 } else { 255 },
            ]);
        }
    }
    let mut png = Vec::new();
    image::RgbaImage::from_raw(5, 3, rgba)
        .expect("5 × 3")
        .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
        .expect("encoded");
    png
}

#[test]
fn render_back_draws_the_sprite_as_the_base_commit_did() {
    let store = common::Store::new("render-back");
    let asset = common::put(&store.0, &sprite());
    let document = json!({"format": 1, "profile": "board", "title": "Sampling",
        "description": "Images drawn with the sampler their sampling field names.", "size": [32, 24],
        "items": {"sprite": {"id": "sprite", "kind": "image@1", "name": "sprite", "order": "a0",
            "params": {"asset": asset, "box": [3.5, 2.25, 17, 11.5], "fit": "contain",
                "alt": "A picture for the sampling test", "opacity": 0.6}}},
        "assets": {"picture": {"sha256": asset, "license": "CC0-1.0"}}});
    let calls = json!([{"call": "deep_show", "session": "sess-alpha", "doc": DOC,
        "document": document, "t": "0s", "size": [32, 24], "include": ["issues", "pixels"]}]);
    let answer = common::run(&common::scenario(&store.0, &[DOC], calls));
    let shot = common::picture(&store.0, common::frame_hash(&answer, 0)).to_rgba8();
    let base =
        image::open(common::repo().join("tests/acceptance/674/fixtures/base/sprite-back.png"))
            .expect("the base commit's draw")
            .to_rgba8();
    assert_eq!(shot.dimensions(), base.dimensions());
    let off: Vec<_> = shot
        .enumerate_pixels()
        .filter(|(x, y, p)| base.get_pixel(*x, *y) != *p)
        .map(|(x, y, p)| ((x, y), p.0, base.get_pixel(x, y).0))
        .collect();
    assert!(
        off.is_empty(),
        "{} pixels off the base commit's draw, first (pixel, drawn, base): {:?}",
        off.len(),
        off.first()
    );
}
