use std::path::PathBuf;

use deep_images::animated::{Player, FLICKS};
use image::RgbaImage;

use super::{animated_png, write_png};

#[test]
fn a_recording_plays_its_frames_in_order_at_its_rate() {
    let dir = std::env::temp_dir().join(format!("deep-drive-apng-{}", std::process::id()));
    let frames: Vec<PathBuf> = [[255, 0, 0, 255], [0, 0, 255, 255]]
        .iter()
        .enumerate()
        .map(|(i, color)| {
            let path = dir.join(format!("{i}.png"));
            write_png(&path, &RgbaImage::from_pixel(3, 2, image::Rgba(*color))).ok();
            path
        })
        .collect();
    let bytes = animated_png(&frames, 30).expect("the frames assemble");
    let _ = std::fs::remove_dir_all(&dir);
    let mut player = Player::open(bytes.into(), false)
        .expect("the recording opens")
        .expect("an animated PNG");
    assert_eq!(player.animation.frames(), 2);
    let first = player.frame(0).expect("its first frame decodes");
    assert_eq!(first[..4], [255, 0, 0, 255]);
    let second = player.frame(1).expect("its second frame decodes");
    assert_eq!(second[20..24], [0, 0, 255, 255]);
    assert_eq!(
        player.animation.delay(1),
        FLICKS / 30,
        "each frame shows for a 30th of a second"
    );
}
