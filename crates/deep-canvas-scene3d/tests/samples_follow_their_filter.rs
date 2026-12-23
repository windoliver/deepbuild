use std::f64::consts::TAU;

use deep_canvas::ops::cos;
use deep_canvas_scene3d::samples::{plan, Samples};

fn window(x: f64) -> f64 {
    0.35875 + 0.48829 * cos(TAU * x) + 0.14128 * cos(2.0 * TAU * x) + 0.01168 * cos(3.0 * TAU * x)
}

fn weighed_within(x: f64) -> f64 {
    const STEPS: usize = 1000;
    let step = x / STEPS as f64;
    (0..STEPS)
        .map(|k| window((k as f64 + 0.5) * step) * step)
        .sum()
}

#[test]
fn a_frames_samples_crowd_the_middle_of_the_pixel_as_much_as_its_filter_weighs_it() {
    let look = Samples::default();
    let samples = plan(256, 256, &look, false);
    for axis in 0..2 {
        for near in [0.05, 0.1, 0.2, 0.3] {
            let within = (samples.iter())
                .filter(|s| (s.offset[axis] / look.filter_px).abs() <= near)
                .count() as f64
                / 256.0;
            let weighed = weighed_within(near) / weighed_within(0.5);
            assert!(
                (within - weighed).abs() < 0.02,
                "{within:.3} of the samples lie within {near} of the filter's width from the middle on axis {axis}, where it holds {weighed:.3} of its weight"
            );
        }
    }
}

#[test]
fn a_frames_picture_stays_on_its_pixels_however_many_samples_it_takes() {
    let look = Samples::default();
    for count in [4, 16, 64, 256] {
        let samples = plan(count, count, &look, false);
        for axis in 0..2 {
            let off = samples.iter().map(|s| s.offset[axis]).sum::<f64>() / f64::from(count);
            let one_unpaired_sample = look.filter_px / 2.0 / f64::from(count);
            assert!(
                off.abs() <= one_unpaired_sample,
                "{count} samples draw the picture {off:.3} px off on axis {axis}, more than the {one_unpaired_sample:.3} px one unpaired sample can move it"
            );
        }
    }
}
