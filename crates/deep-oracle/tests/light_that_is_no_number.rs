use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIDE: u32 = 16;
const BALL: u32 = 7;

fn picture(dir: &Path, name: &str, pixel: [u8; 4]) -> String {
    let path = dir.join(name).display().to_string();
    let image = image::RgbaImage::from_pixel(SIDE, SIDE, image::Rgba(pixel));
    image.save(&path).expect("the picture is written");
    path
}

fn light(dir: &Path, name: &str, broken: &[usize]) -> String {
    let path = dir.join(name).display().to_string();
    let value = |i: usize| {
        if broken.contains(&(i / 4)) && i % 4 == 1 {
            f32::NAN
        } else {
            0.5
        }
    };
    let values = (0..(SIDE * SIDE * 4) as usize).flat_map(|i| value(i).to_le_bytes());
    std::fs::write(&path, values.collect::<Vec<u8>>()).expect("the light is written");
    path
}

#[test]
fn the_first_pixel_whose_light_is_no_number_is_named_in_every_frame() {
    let dir = std::env::temp_dir().join(format!("deep-no-number-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    let frame = picture(&dir, "frame.png", [128, 128, 128, 255]);
    let side =
        |name: &str, broken: &[usize]| json!({"frame": frame, "linear": light(&dir, name, broken)});
    let asked = json!({
        "ids": picture(&dir, "ids.png", BALL.to_le_bytes()), "sphere": BALL, "raster": side("raster.f32", &[37, 40, 200]),
        "traced": side("traced.f32", &[]), "also": {"with the sun off": light(&dir, "dark.f32", &[255])}, "delta_e": 2, "ssim": 0.99, "pictures": dir.join("pictures"),
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-oracle"))
        .arg("truth")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-oracle runs");
    write!(child.stdin.take().expect("stdin"), "{asked}").expect("the request is written");
    let out = child.wait_with_output().expect("deep-oracle exits");
    let _ = std::fs::remove_dir_all(&dir);
    let answer: Value = serde_json::from_slice(&out.stdout).expect("the answer is JSON");
    assert_eq!(
        answer["not_finite"],
        json!({
            "raster": {"pixels": 3, "first": [5, 2]}, "traced": {"pixels": 0, "first": null},
            "with the sun off": {"pixels": 1, "first": [15, 15]},
        }),
        "{answer}"
    );
}
