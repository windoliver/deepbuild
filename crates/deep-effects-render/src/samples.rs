use std::borrow::Cow;
use std::f64::consts::TAU;
use std::sync::{Arc, LazyLock};

use deep_canvas::color::{srgb_decode, srgb_encode};
use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas_scene3d::samples::{plan, r2, Blur, Method, Samples, Sub};
use deep_canvas_scene3d::scene::Scene;

use crate::blur::{hold, moves};
use crate::velocity::{self, Pairing};

static DECODED: LazyLock<[f64; 256]> =
    LazyLock::new(|| std::array::from_fn(|c| srgb_decode(c as f64 / 255.0)));

pub fn encoded(light: f64) -> u8 {
    (srgb_encode(light) * 255.0).round().clamp(0.0, 255.0) as u8
}

#[derive(Clone, Default)]
pub struct Shutter {
    pub plan: Vec<Sub>,
    pub timed: Vec<Scene>,
    pub light: bool,
}

impl Shutter {
    pub fn open<E>(
        own: &mut Scene,
        looks: &Samples,
        (pixel, blur): (u32, Option<&Blur>),
        (t, fps): (i64, f64),
        evaluate: &mut dyn FnMut(i64) -> Result<Scene, E>,
    ) -> Result<Shutter, E> {
        let mut timed = Vec::new();
        if let Some(blur) = blur {
            let mut moment = |at: i64| -> Result<Scene, E> {
                let mut scene = evaluate(at)?;
                hold(&mut scene, own, &blur.exclude);
                Ok(scene)
            };
            if blur.method == Method::Velocity {
                let half = (blur.shutter_s(fps) * FLICKS_PER_SECOND as f64 / 2.0).round() as i64;
                let (open, close) = (moment(t - half)?, moment(t + half)?);
                let (motion, _) = velocity::motion(own, &open, &close, Pairing::Shipped, blur);
                own.motion = Some(Arc::new(motion));
            } else {
                let samples = plan(blur.samples.max(pixel), pixel, looks, true);
                if let [first, between @ .., last] = &blur.times(t, fps, &samples)[..] {
                    let ends = [moment(*first)?, moment(*last)?];
                    if moves(&ends, blur.adaptive) {
                        let [first, last] = ends;
                        timed.push(first);
                        for at in between {
                            timed.push(moment(*at)?);
                        }
                        timed.push(last);
                    }
                }
            }
        }
        let drawn = (timed.len() as u32).max(pixel);
        Ok(Shutter {
            plan: plan(drawn, pixel, looks, !timed.is_empty()),
            timed,
            light: looks.vary.light,
        })
    }

    pub fn is_open(&self) -> bool {
        self.plan.len() > 1
    }

    pub fn scene<'a>(&'a self, frame: &'a Scene, k: usize) -> Cow<'a, Scene> {
        self.sampled(self.timed.get(k).unwrap_or(frame), k)
    }

    pub fn own<'a>(&'a self, frame: &'a Scene) -> Cow<'a, Scene> {
        self.sampled(frame, 0)
    }

    fn sampled<'a>(&'a self, from: &'a Scene, k: usize) -> Cow<'a, Scene> {
        match self.is_open() {
            true => Cow::Owned(sub_scene(from, &self.plan, k, self.light)),
            false => Cow::Borrowed(from),
        }
    }
}

pub fn sub_scene(from: &Scene, plan: &[Sub], k: usize, light: bool) -> Scene {
    let mut scene = from.clone();
    scene.jitter = plan[k].offset;
    scene.sample_turn = (plan.len() > 1).then(|| r2(k as u32 + 13)[0] * TAU);
    if light {
        scene.light_sample = k as u32;
    }
    scene.sample = k as u32;
    scene
}

#[derive(Clone, Default)]
pub struct Part {
    pub bytes: Option<Vec<u8>>,
    pub linear: Option<Vec<u8>>,
    pub ao: Option<Vec<u8>>,
}

#[derive(Default)]
pub struct Sum {
    parts: usize,
    total: f64,
    bytes: Vec<f64>,
    linear: Vec<f64>,
    ao: Vec<f64>,
}

impl Sum {
    pub fn is_empty(&self) -> bool {
        self.parts == 0
    }

    pub fn add(&mut self, weight: f64, part: &Part) {
        for (sum, floats) in [(&mut self.linear, &part.linear), (&mut self.ao, &part.ao)] {
            let words = floats.iter().flat_map(|f| f.as_chunks::<4>().0);
            let len = floats.as_ref().map_or(0, |f| f.len() / 4);
            sum.resize(sum.len().max(len), 0.0);
            for (sum, word) in sum.iter_mut().zip(words) {
                *sum += weight * f64::from(f32::from_le_bytes(*word));
            }
        }
        let bytes = part.bytes.as_deref().unwrap_or_default();
        self.bytes.resize(self.bytes.len().max(bytes.len()), 0.0);
        let sums = self.bytes.as_chunks_mut::<4>().0.iter_mut();
        for (sum, px) in sums.zip(bytes.as_chunks::<4>().0) {
            for c in 0..3 {
                sum[c] += weight * DECODED[usize::from(px[c])];
            }
            sum[3] += weight * f64::from(px[3]);
        }
        self.parts += 1;
        self.total += weight;
    }

    pub fn mean(&self) -> Part {
        let floats = |sum: &[f64]| -> Option<Vec<u8>> {
            let mean = sum.iter().map(|v| (v / self.total) as f32);
            (!sum.is_empty()).then(|| mean.flat_map(f32::to_le_bytes).collect())
        };
        let picture = |sum: &[f64]| -> Vec<u8> {
            let mean = |px: &[f64; 4]| {
                let [b, g, r, a] = px.map(|v| v / self.total);
                let covers = a.round().clamp(0.0, 255.0) as u8;
                [encoded(b), encoded(g), encoded(r), covers]
            };
            sum.as_chunks::<4>().0.iter().flat_map(mean).collect()
        };
        Part {
            bytes: (!self.bytes.is_empty()).then(|| picture(&self.bytes)),
            linear: floats(&self.linear),
            ao: floats(&self.ao),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_mean_is_taken_in_linear_light_by_weight() {
        let part = |c: u8, light: f32| Part {
            bytes: Some(vec![c, c, c, 255]),
            linear: Some(light.to_le_bytes().to_vec()),
            ao: None,
        };
        let mut sum = Sum::default();
        sum.add(1.0, &part(0, 0.0));
        sum.add(3.0, &part(255, 8.0));
        let mean = sum.mean();
        assert_eq!(mean.bytes, Some(vec![225, 225, 225, 255]));
        assert_eq!(mean.linear, Some(6f32.to_le_bytes().to_vec()));
        assert_eq!(mean.ao, None);
    }

    #[test]
    fn the_mean_of_equal_pictures_is_that_picture() {
        let bytes: Vec<u8> = (0..=255).flat_map(|c| [c, 255 - c, c / 2, 255]).collect();
        let mut sum = Sum::default();
        for weight in [0.11, 0.7, 0.32] {
            let bytes = Some(bytes.clone());
            sum.add(
                weight,
                &Part {
                    bytes,
                    ..Part::default()
                },
            );
        }
        assert_eq!(sum.mean().bytes, Some(bytes));
    }
}
