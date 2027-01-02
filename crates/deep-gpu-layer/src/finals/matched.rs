use std::collections::BTreeMap;
use std::path::Path;

use deep_scene3d_render::path::{self, Traced};
use serde_json::{json, Value};

use super::part_of;
use crate::session3::Drawn;

const LOG_FLOOR: f64 = 1e-3;
pub(super) const AS_LIVE: &str = "ev_as_live";
pub(super) const FOCUSED: &str = "focused";
const BLOCK: usize = 32;
const SAME: f32 = 1e-3;

pub(super) struct Reference {
    ids: Vec<u32>,
    picks: Vec<(String, u32)>,
    light: Vec<[f32; 3]>,
}

impl Reference {
    pub(super) fn of(drawn: Drawn) -> Option<Reference> {
        let (linear, ids) = drawn.targets?;
        let pixels = linear.as_chunks::<16>().0.iter();
        Some(Reference {
            ids: path::unpacked(&ids),
            picks: drawn.picks,
            light: pixels
                .map(|p| bytemuck::pod_read_unaligned(&p[..12]))
                .collect(),
        })
    }
}

pub(super) fn matched(
    n: u64,
    reference: &Reference,
    traced: &Traced,
    sky: Option<&str>,
) -> Vec<Value> {
    if reference.ids.len() != traced.ids.len() {
        return Vec::new();
    }
    let mut pairs: BTreeMap<(u32, u32), u64> = BTreeMap::new();
    let (mut last, mut run) = ((0, 0), 0);
    for pair in (reference.ids.iter().copied()).zip(traced.ids.iter().copied()) {
        if pair != last {
            *pairs.entry(last).or_default() += run;
            (last, run) = (pair, 0);
        }
        run += 1;
    }
    *pairs.entry(last).or_default() += run;
    let items: BTreeMap<u32, &str> = (reference.picks.iter())
        .map(|(id, pick)| (*pick, part_of(id)))
        .collect();
    let mut counts: BTreeMap<&str, [u64; 3]> = BTreeMap::new();
    for ((a, b), pixels) in pairs {
        let named = |id: &u32| items.get(id).copied().or(sky);
        let (raster, path) = (named(&a), named(&b));
        if let Some(i) = raster {
            counts.entry(i).or_default()[0] += pixels;
        }
        if let Some(i) = path {
            counts.entry(i).or_default()[1] += pixels;
        }
        if let (Some(i), true) = (raster, raster == path) {
            counts.entry(i).or_default()[2] += pixels;
        }
    }
    let over = |light: &[f32; 4]| -> [f32; 3] {
        std::array::from_fn(|k| light[k] + (1.0 - light[3]) * traced.ground[k])
    };
    let drawn = |color: &[[f32; 4]]| -> Vec<Option<[f64; 2]>> {
        (reference.light.iter().zip(color))
            .map(|(live, light)| {
                (light[3] > 0.0 || !same(live, &traced.ground))
                    .then(|| [luminance(*live), luminance(over(light))])
            })
            .collect()
    };
    let ev = gap(drawn(&traced.color).iter().flatten());
    let as_live = (traced.as_live.as_ref())
        .map(|l| gap(in_blocks(&drawn(&l.color), traced.size[0] as usize).iter()));
    let focused = (traced.as_live.as_ref()).is_some_and(|l| l.focused);
    let empty = |id: &u32| !items.contains_key(id);
    let behind = (reference.ids.iter().zip(&traced.ids))
        .zip(reference.light.iter().zip(&traced.color))
        .filter(|((a, b), _)| sky.is_some() && empty(a) && empty(b))
        .map(|(_, (live, light))| farthest(live, &over(light)));
    let sky_ev = median(behind.collect());
    counts
        .into_iter()
        .filter(|(_, c)| c[0] + c[1] > 0)
        .map(|(item, c)| {
            let iou = c[2] as f64 / (c[0] + c[1] - c[2]) as f64;
            let ev = if Some(item) == sky { sky_ev } else { ev };
            let mut row = json!({"frame": n, "item": item, "iou": iou, "ev": ev});
            if let Some(ev) = as_live {
                row[AS_LIVE] = json!(ev);
            }
            if focused {
                row[FOCUSED] = json!(true);
            }
            row
        })
        .collect()
}

pub(super) fn off_exposure(row: &Value, most: f64) -> bool {
    let ev = row["ev"].as_f64().unwrap_or(0.0);
    let live_way = ev > most || row[FOCUSED].as_bool() == Some(true);
    let as_live = row[AS_LIVE].as_f64().is_some_and(|ev| ev.abs() <= most);
    (ev.abs() > most && !(live_way && as_live)) || !ev.is_finite()
}

fn same(a: &[f32; 3], b: &[f32; 3]) -> bool {
    (a.iter().zip(b)).all(|(a, b)| (a - b).abs() <= SAME * b.abs())
}

fn farthest(live: &[f32; 3], light: &[f32; 3]) -> f64 {
    let log = |v: &f32| (f64::from(*v).max(0.0) + LOG_FLOOR).log2();
    (live.iter().zip(light).map(|(a, b)| log(b) - log(a)))
        .max_by(|a, b| a.abs().total_cmp(&b.abs()))
        .unwrap_or(0.0)
}

fn median(mut values: Vec<f64>) -> f64 {
    let middle = values.len() / 2;
    match values.is_empty() {
        true => 0.0,
        false => *values.select_nth_unstable_by(middle, f64::total_cmp).1,
    }
}

fn luminance(c: [f32; 3]) -> f64 {
    0.2126 * f64::from(c[0]) + 0.7152 * f64::from(c[1]) + 0.0722 * f64::from(c[2])
}

fn in_blocks(pixels: &[Option<[f64; 2]>], width: usize) -> Vec<[f64; 2]> {
    let mean = |rows: &[Option<[f64; 2]>], x: usize| {
        let block = (rows.chunks(width)).flat_map(|row| row[x..width.min(x + BLOCK)].iter());
        let (sum, count) = (block.flatten())
            .fold(([0.0; 2], 0.0), |([a, b], count), [live, light]| {
                ([a + live, b + light], count + 1.0)
            });
        (count > 0.0).then(|| sum.map(|v| v / count))
    };
    (pixels.chunks(width * BLOCK))
        .flat_map(|rows| (0..width).step_by(BLOCK).filter_map(move |x| mean(rows, x)))
        .collect()
}

fn gap<'a>(pixels: impl Iterator<Item = &'a [f64; 2]> + Clone) -> f64 {
    mean_log(pixels.clone().map(|p| p[1])) - mean_log(pixels.map(|p| p[0]))
}

fn mean_log(values: impl Iterator<Item = f64>) -> f64 {
    let (mut sum, mut count) = (0.0, 0u64);
    for v in values {
        sum += (v.max(0.0) + LOG_FLOOR).log2();
        count += 1;
    }
    if count == 0 {
        0.0
    } else {
        sum / count as f64
    }
}

fn decoded(v: u8) -> f32 {
    deep_canvas::color::srgb_decode(f64::from(v) / 255.0) as f32
}

pub(super) fn mean_log_bgra(bytes: &[u8]) -> f64 {
    mean_log(
        bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|p| luminance([decoded(p[2]), decoded(p[1]), decoded(p[0])])),
    )
}

pub(super) fn still_log(path: &Path) -> Option<f64> {
    let picture = image::load_from_memory(&std::fs::read(path).ok()?)
        .ok()?
        .to_rgba8();
    Some(mean_log(picture.pixels().map(|p| {
        luminance([decoded(p[0]), decoded(p[1]), decoded(p[2])])
    })))
}

#[cfg(test)]
mod tests {
    use deep_scene3d_render::path::{AsLive, Traced};
    use serde_json::{json, Value};

    use super::{luminance, matched, off_exposure, Reference, AS_LIVE, FOCUSED};

    const GROUND: [f32; 3] = [0.7, 0.8, 0.9];
    const SKY: [f32; 3] = [0.2, 0.4, 0.8];
    const BALL: u32 = 7;

    fn pictures(
        live: impl Fn(usize) -> (u32, [f32; 3]),
        light: impl Fn(usize) -> (u32, [f32; 4]),
    ) -> (Reference, Traced) {
        let (ids, shown) = (0..100).map(live).unzip();
        let (found, color) = (0..100).map(light).unzip();
        let reference = Reference {
            ids,
            picks: vec![("ball".into(), BALL)],
            light: shown,
        };
        let traced = Traced {
            ids: found,
            color,
            ground: GROUND,
            ..Traced::default()
        };
        (reference, traced)
    }

    fn on_the_ground(bright: f32) -> Vec<Value> {
        let (reference, traced) = pictures(
            |k| match k < 5 {
                true => (BALL, [0.2; 3]),
                false => (0, GROUND),
            },
            |k| match k < 5 {
                true => (BALL, [0.2 * bright, 0.2 * bright, 0.2 * bright, 1.0]),
                false => (0, [0.0; 4]),
            },
        );
        matched(0, &reference, &traced, None)
    }

    fn before_the_sky(shown: impl Fn(usize) -> [f32; 3]) -> Vec<Value> {
        let (reference, traced) = pictures(
            |k| match k < 30 {
                true => (BALL, [0.2; 3]),
                false => (0, SKY),
            },
            |k| match k < 30 {
                true => (BALL, [0.2, 0.2, 0.2, 1.0]),
                false => {
                    let [r, g, b] = shown(k);
                    (0, [r, g, b, 1.0])
                }
            },
        );
        matched(0, &reference, &traced, Some("sky"))
    }

    fn ev(rows: &[Value], item: &str) -> f64 {
        let row = rows.iter().find(|r| r["item"] == item);
        row.and_then(|r| r["ev"].as_f64()).expect("a row")
    }

    #[test]
    fn a_small_item_on_the_plain_ground_is_judged_by_its_own_light() {
        assert!(ev(&on_the_ground(1.0), "ball").abs() < 1e-6);
        assert!((ev(&on_the_ground(2.0), "ball") - 1.0).abs() < 0.01);
    }

    #[test]
    fn a_medium_on_the_plain_ground_is_counted_as_live_over_that_ground() {
        let puff = |bright: f32| -> Vec<[f32; 4]> {
            let light = [0.2 * bright, 0.2 * bright, 0.2 * bright, 1.0];
            (0..100)
                .map(|k| if k < 5 { light } else { [0.0; 4] })
                .collect()
        };
        let as_live = |bright: f32| {
            let (reference, mut traced) = pictures(
                |k| if k < 5 { (BALL, [0.2; 3]) } else { (0, GROUND) },
                |k| (if k < 5 { BALL } else { 0 }, puff(8.0)[k]),
            );
            traced.size = [10, 10];
            traced.as_live = Some(AsLive {
                color: puff(bright),
                ms: 0.0,
                focused: false,
            });
            let rows = matched(0, &reference, &traced, None);
            rows[0][AS_LIVE].as_f64().expect("a medium's row")
        };
        assert!(as_live(1.0).abs() < 1e-6);
        assert!((as_live(2.0) - 1.0).abs() < 0.01);
    }

    #[test]
    fn a_sky_as_bright_in_other_colors_is_named() {
        let grey = luminance(SKY) as f32;
        let rows = before_the_sky(|_| [grey; 3]);
        assert!(ev(&rows, "ball").abs() < 0.01, "{rows:?}");
        assert!(ev(&rows, "sky").abs() > 0.33, "{rows:?}");
    }

    #[test]
    fn a_sky_partly_behind_puffs_is_judged_by_the_rest() {
        let rows = before_the_sky(|k| if k < 60 { [0.9; 3] } else { SKY });
        assert!(ev(&rows, "sky").abs() < 1e-6, "{rows:?}");
    }

    fn row(ev: f64, as_live: Option<f64>, focused: bool) -> Value {
        let mut r = json!({"ev": ev});
        if let Some(a) = as_live {
            r[AS_LIVE] = json!(a);
        }
        if focused {
            r[FOCUSED] = json!(true);
        }
        r
    }

    #[test]
    fn a_frame_with_a_caustic_item_passes_exposure_only_where_its_live_count_does() {
        assert!(!off_exposure(&row(-0.7, Some(0.1), true), 0.33));
        assert!(off_exposure(&row(-0.7, Some(-0.6), true), 0.33));
        assert!(off_exposure(&row(1.2, Some(0.9), true), 0.33));
        assert!(off_exposure(&row(-0.7, None, true), 0.33));
    }

    #[test]
    fn a_frame_with_a_medium_and_no_caustic_item_still_fails_too_dark() {
        assert!(off_exposure(&row(-0.7, Some(0.1), false), 0.33));
        assert!(!off_exposure(&row(0.7, Some(0.1), false), 0.33));
        assert!(!off_exposure(&row(0.2, None, false), 0.33));
    }
}
