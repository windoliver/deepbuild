use std::sync::Mutex;

use deep_canvas::color::{oklab_to_srgb, srgb_to_oklab, Oklab, Srgb};
use deep_canvas_marks::look::{status_map, STATES};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::status::{Guard, Mode, Stage};
use serde_json::Value;

const AC1: &str = "#5788.b46fe0ed";
const AC2: &str = "#5788.9cb86c0f";

const BAND: [u8; 3] = [0x64, 0x44, 0x26];
const NEAREST_ALLOWED_FROM_BAND: f64 = 0.038_295;
const FARTHER_THAN_NEAREST_AT_MOST: f64 = 0.01;
const F32_DISTANCE_SLACK: f64 = 1e-5;
const TODAYS_LINE_SLACK: f64 = 2e-5;

const SINGLE_CLASH_PIXELS: [(&str, [u8; 3], [u8; 3]); 5] = [
    ("pass", [0x0c, 0x86, 0x2c], [0x15, 0x94, 0x2e]),
    ("fail", [0xd7, 0x2f, 0x1f], [0xea, 0x38, 0x0a]),
    ("blocked", [0x68, 0x11, 0x0a], [0x62, 0x08, 0x0b]),
    ("running", [0x12, 0x4e, 0xd6], [0x1b, 0x42, 0xe2]),
    ("idle", [0x78, 0x79, 0x79], [0x80, 0x81, 0x81]),
];

static ONE_GPU_AT_A_TIME: Mutex<()> = Mutex::new(());

fn relief_cut_status() -> (Vec<(&'static str, [u8; 3])>, f64) {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packs/print-1.0.0/pack.json"
    );
    let pack: Value = serde_json::from_str(&std::fs::read_to_string(path).expect("print@1 reads"))
        .expect("print@1 is JSON");
    let look = pack["looks"]["print.relief_cut"]
        .as_object()
        .expect("print@1 has print.relief_cut");
    let status = status_map(look).unwrap_or_else(|_| panic!("print.relief_cut's status map reads"));
    let colors = STATES
        .iter()
        .map(|s| (*s, status.in_theme("light")[s]))
        .collect();
    (colors, status.min_distance)
}

fn lab_of_code(c: [u8; 3]) -> [f64; 3] {
    lab_of_encoded(c.map(|v| f64::from(v) / 255.0))
}

fn lab_of_encoded([r, g, b]: [f64; 3]) -> [f64; 3] {
    let o = srgb_to_oklab(Srgb { r, g, b });
    [o.l, o.a, o.b]
}

fn encoded_of_lab([l, a, b]: [f64; 3]) -> [f64; 3] {
    let s = oklab_to_srgb(Oklab { l, a, b });
    [s.r, s.g, s.b]
}

fn delta(p: [f64; 3], q: [f64; 3]) -> f64 {
    ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2) + (p[2] - q[2]).powi(2)).sqrt()
}

fn codes_of_encoded(e: [f64; 3]) -> [u8; 3] {
    e.map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8)
}

fn hex(c: [u8; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}

fn print_guard(min_distance: f64, mode: Mode) -> Guard {
    let (colors, _) = relief_cut_status();
    Guard {
        colors: colors.iter().map(|(_, c)| lab_of_code(*c)).collect(),
        min_distance,
        mode,
    }
}

fn guard_pixels(guard: &Guard, pixels: &[[u8; 3]]) -> Vec<[f64; 3]> {
    let _turn = ONE_GPU_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let input: Vec<u8> = pixels
        .iter()
        .flat_map(|c| {
            let [r, g, b] = c.map(|v| f32::from(v) / 255.0);
            [r, g, b, 1.0f32]
        })
        .flat_map(f32::to_le_bytes)
        .collect();
    let (out, _) = Stage::new(&device)
        .guard_image(&device, guard, &input, [pixels.len() as u32, 1])
        .expect("the guard's output reads back");
    out.as_chunks::<16>()
        .0
        .iter()
        .map(|px| {
            let ch = |i: usize| {
                f64::from(f32::from_le_bytes(
                    px[i * 4..i * 4 + 4].try_into().expect("four bytes"),
                ))
            };
            [ch(0), ch(1), ch(2)]
        })
        .collect()
}

fn band_failures(out: [f64; 3]) -> Vec<String> {
    let (colors, min_distance) = relief_cut_status();
    let start = lab_of_code(BAND);
    let lab = lab_of_encoded(out);
    let mut failures: Vec<String> = colors
        .iter()
        .map(|(state, c)| (state, delta(lab, lab_of_code(*c))))
        .filter(|(_, d)| *d < min_distance - F32_DISTANCE_SLACK)
        .map(|(state, d)| {
            format!(
                "{} lands {d:.5} from {state}, inside min_distance {min_distance}",
                hex(BAND)
            )
        })
        .collect();
    let moved = delta(start, lab);
    let bound = NEAREST_ALLOWED_FROM_BAND + FARTHER_THAN_NEAREST_AT_MOST;
    if moved > bound {
        failures.push(format!(
            "{} moves {moved:.5} to {:?}, past {bound:.5} (nearest allowed {NEAREST_ALLOWED_FROM_BAND} + {FARTHER_THAN_NEAREST_AT_MOST})",
            hex(BAND),
            codes_of_encoded(out)
        ));
    }
    failures
}

fn todays_line_point(pixel: [u8; 3], state: &str) -> [f64; 3] {
    let (colors, min_distance) = relief_cut_status();
    let s = lab_of_code(colors.iter().find(|(n, _)| *n == state).expect("a state").1);
    let p = lab_of_code(pixel);
    let d = delta(p, s);
    let step = min_distance * (1.0 + 1e-4);
    [0, 1, 2].map(|i| s[i] + (p[i] - s[i]) / d * step)
}

fn single_clash_failures(outs: &[[f64; 3]]) -> Vec<String> {
    SINGLE_CLASH_PIXELS
        .iter()
        .zip(outs)
        .filter_map(|((state, pixel, codes), out)| {
            let expected = todays_line_point(*pixel, state);
            let off = delta(lab_of_encoded(*out), expected);
            let got = codes_of_encoded(*out);
            (off > TODAYS_LINE_SLACK || got != *codes).then(|| {
                format!(
                    "{} (clashing with {state} only) lands {off:.6} from today's line point {} as {}, expected {}",
                    hex(*pixel),
                    hex(codes_of_encoded(encoded_of_lab(expected))),
                    hex(got),
                    hex(*codes)
                )
            })
        })
        .collect()
}

#[test]
fn ac1_the_relief_cut_band_lands_outside_every_status_color_within_a_hundredth_of_the_nearest_allowed_color(
) {
    let (_, min_distance) = relief_cut_status();
    assert_eq!(min_distance, 0.1, "{AC1}: print.relief_cut's min_distance");
    let out = guard_pixels(&print_guard(min_distance, Mode::Line), &[BAND])[0];
    let failures = band_failures(out);
    assert!(failures.is_empty(), "{AC1}: {failures:#?}");
}

#[test]
fn ac1_twin_a_guard_that_sends_the_band_to_grey_fails_as_too_far() {
    let (_, min_distance) = relief_cut_status();
    let out = guard_pixels(&print_guard(min_distance, Mode::Grey), &[BAND])[0];
    let failures = band_failures(out);
    assert!(
        failures.iter().any(|f| f.contains(" moves ")),
        "{AC1}: the planted grey guard must fail the nearest-allowed bound; failures: {failures:?}"
    );
}

#[test]
fn ac1_twin_a_guard_at_half_the_distance_leaves_the_band_inside_blocked_and_inconclusive() {
    let (_, min_distance) = relief_cut_status();
    let out = guard_pixels(&print_guard(min_distance / 2.0, Mode::Line), &[BAND])[0];
    let failures = band_failures(out);
    assert!(
        failures.iter().any(|f| f.contains("from blocked"))
            && failures.iter().any(|f| f.contains("from inconclusive")),
        "{AC1}: the planted half-distance guard must leave the band inside blocked and inconclusive; failures: {failures:?}"
    );
}

#[test]
fn ac2_a_pixel_clashing_with_one_status_color_moves_along_todays_line_to_todays_codes() {
    let (_, min_distance) = relief_cut_status();
    let pixels: Vec<[u8; 3]> = SINGLE_CLASH_PIXELS.iter().map(|(_, p, _)| *p).collect();
    let outs = guard_pixels(&print_guard(min_distance, Mode::Line), &pixels);
    let failures = single_clash_failures(&outs);
    assert!(failures.is_empty(), "{AC2}: {failures:#?}");
}

#[test]
fn ac2_twin_a_guard_that_sends_single_clashes_to_grey_fails_on_every_pixel() {
    let (_, min_distance) = relief_cut_status();
    let pixels: Vec<[u8; 3]> = SINGLE_CLASH_PIXELS.iter().map(|(_, p, _)| *p).collect();
    let outs = guard_pixels(&print_guard(min_distance, Mode::Grey), &pixels);
    let failures = single_clash_failures(&outs);
    assert_eq!(
        failures.len(),
        SINGLE_CLASH_PIXELS.len(),
        "{AC2}: the planted grey guard must fail every single-clash pixel; failures: {failures:?}"
    );
}
