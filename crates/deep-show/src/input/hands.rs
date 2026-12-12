use deep_canvas_input::device::{self as classes, Class, HANDS};
use serde_json::{json, Value};

use crate::shared::FLICKS;

#[cfg(all(feature = "camera-clip", not(debug_assertions)))]
compile_error!("camera.clip is hands@1's test camera backend, for replicas and test builds only, and a release build refuses it");

pub(crate) const CLIP_BUILT: bool =
    cfg!(all(feature = "camera-clip", not(feature = "test-leave-out-camera-backend")));

#[cfg(target_os = "macos")]
pub(crate) mod camera;
pub(crate) mod session;
#[cfg(target_os = "macos")]
pub(crate) mod vision;

pub(crate) const JOINTS: usize = classes::JOINTS;
pub(crate) const MOST_HANDS: usize = 2;
const SLOTS: usize = 4;
const LOST_AFTER: i64 = FLICKS / 4;
const UNIT: f64 = 65_535.0;

#[derive(Clone, Debug)]
pub(crate) struct Detection {
    pub right: Option<bool>,
    pub score: f32,
    pub points: [(f64, f64); JOINTS],
}

#[derive(Clone, Debug)]
pub(crate) struct Frame {
    pub time: (i64, i32),
    pub width: usize,
    pub height: usize,
    pub hands: Vec<Detection>,
    pub detect_ns: u64,
}

impl Frame {
    pub(crate) fn flicks(&self) -> i64 {
        (i128::from(self.time.0) * i128::from(FLICKS) / i128::from(self.time.1.max(1))) as i64
    }
}

#[derive(Clone, Debug)]
struct Seen {
    wrist: (f64, f64),
    side: u8,
    last: i64,
    value: Value,
}

#[derive(Clone, Debug, Default)]
pub(crate) struct Tracker {
    slots: [Option<Seen>; SLOTS],
    pub mirrored: bool,
}

fn unit(v: f64) -> i64 {
    (v.clamp(0.0, 1.0) * UNIT).round() as i64
}

fn side_of(d: &Detection, mirrored: bool) -> u8 {
    let right = d.right.unwrap_or_else(|| {
        let (thumb, pinky) = (d.points[4].0, d.points[17].0);
        (thumb > pinky) != mirrored
    });
    u8::from(right != mirrored)
}

impl Tracker {
    pub(crate) fn new(mirrored: bool) -> Tracker {
        Tracker {
            mirrored,
            ..Tracker::default()
        }
    }

    fn selfie(&self, p: (f64, f64)) -> (f64, f64) {
        match self.mirrored {
            true => p,
            false => (1.0 - p.0, p.1),
        }
    }

    fn value(&self, hand: usize, side: u8, d: &Detection, aspect: i64) -> Value {
        let points: Vec<Value> = (d.points.iter())
            .map(|p| {
                let (x, y) = self.selfie(*p);
                json!({"x": unit(x), "y": unit(y), "z": 0})
            })
            .collect();
        let score = (f64::from(d.score).clamp(0.0, 1.0) * 255.0).round() as i64;
        json!({"hand": hand, "side": side, "score": score, "flags": 0, "aspect": aspect, "points": points})
    }

    pub(crate) fn frame(&mut self, f: &Frame) -> Vec<(i64, Value)> {
        let t = f.flicks();
        let aspect = (f.width as i64 * 1000 + f.height as i64 / 2) / (f.height as i64).max(1);
        let mut taken = [false; SLOTS];
        let mut out = Vec::new();
        for d in f.hands.iter().take(MOST_HANDS) {
            let side = side_of(d, self.mirrored);
            let wrist = self.selfie(d.points[0]);
            let near = (0..SLOTS)
                .filter(|k| !taken[*k])
                .filter_map(|k| Some((k, self.slots[k].as_ref()?)))
                .filter(|(_, s)| s.side == side)
                .map(|(k, s)| (k, (s.wrist.0 - wrist.0).hypot(s.wrist.1 - wrist.1)))
                .min_by(|a, b| a.1.total_cmp(&b.1))
                .map(|(k, _)| k);
            let Some(k) = near.or_else(|| (0..SLOTS).find(|k| self.slots[*k].is_none())) else {
                continue;
            };
            taken[k] = true;
            let value = self.value(k, side, d, aspect);
            out.push((t, value.clone()));
            self.slots[k] = Some(Seen {
                wrist,
                side,
                last: t,
                value,
            });
        }
        for k in 0..SLOTS {
            let gone = (self.slots[k].as_ref()).filter(|s| !taken[k] && t - s.last >= LOST_AFTER);
            if let Some(s) = gone {
                out.push((t, lost(&s.value)));
                self.slots[k] = None;
            }
        }
        out
    }

    pub(crate) fn stop(&mut self, t: i64) -> Vec<(i64, Value)> {
        (self.slots.iter_mut())
            .filter_map(Option::take)
            .map(|s| (t, lost(&s.value)))
            .collect()
    }
}

fn lost(v: &Value) -> Value {
    let mut v = v.clone();
    v["flags"] = json!(1);
    v
}

pub(crate) fn class() -> Class {
    classes::named(HANDS).unwrap_or_else(|| unreachable!("hands@1 is a first-party class"))
}

pub(crate) fn read_clip(path: &str, mirrored: bool) -> Result<(usize, usize, Vec<(i64, Value)>), String> {
    if !CLIP_BUILT {
        return Err(format!("{} is a test backend this build doesn't hold", classes::CLIP));
    }
    #[cfg(target_os = "macos")]
    {
        let mut tracker = Tracker::new(mirrored);
        let mut entries = Vec::new();
        let mut one = 0;
        let frames = vision::clip(path, |f, _| {
            one += usize::from(f.hands.len() == 1);
            entries.extend(tracker.frame(&f));
            true
        })?;
        Ok((frames, one, entries))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (path, mirrored);
        Err(format!("{HANDS} has no camera backend on this platform"))
    }
}

pub(crate) fn command(args: &[String]) -> i32 {
    let Some(path) = args.first() else {
        eprintln!("usage: deep-show hands <clip> [--mirrored]");
        return 2;
    };
    let mirrored = args.iter().any(|a| a == "--mirrored");
    if !CLIP_BUILT {
        println!(
            "{}",
            json!({"clip": path, "code": "backend_missing", "why": format!("this build holds no {}", classes::CLIP)})
        );
        return 3;
    }
    let class = class();
    match read_clip(path, mirrored) {
        Ok((frames, one, entries)) => {
            let entries: Vec<Value> = (entries.iter())
                .map(|(t, v)| {
                    let bytes = class.encode(v).map(|b| deep_canvas_input::track::hex(&b));
                    json!({"t": t, "value": v, "bytes": bytes.unwrap_or_default()})
                })
                .collect();
            println!(
                "{}",
                json!({"clip": path, "backend": classes::CLIP, "frames": frames, "one_hand": one, "entries": entries})
            );
            0
        }
        Err(why) => {
            println!("{}", json!({"clip": path, "code": "clip_unread", "why": why}));
            1
        }
    }
}
