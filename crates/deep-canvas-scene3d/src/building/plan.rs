use deep_canvas::ops::{cos, hypot, rad, sin};
use deep_canvas::registry::{Raised, Registrar, Report};
use serde_json::{json, Value};

use super::sheet::{self, Field};
use super::{items, kind_of, mitre, num, openings, plan_of, v2, Plan, EPS};
use crate::geom::{Mesh, V2};

pub const KIND: &str = "plan.overlay";
pub const SHEET: &str = "plan.sheet";
pub const SHEET_KIND: &str = "plan.sheet@1";

pub const OFF_INK: &str = "plan.off_ink";
pub const CONTROL: &str = "plan.control";
pub const SHARE: &str = "plan.share";
pub const DOCUMENTED: &str = "plan.not_on_sheet";

pub const DOOR_MOVED: &str = "door_built_0_40_along";
pub const DOOR_SHIFT: f64 = 0.40;
pub const SCALE_OFF: &str = "plan_read_scale_5pct_off";
pub const MARKS_DOCUMENTED: &str = "plan_read_marks_inferred_documented";
pub const PLANTED: [&str; 3] = [DOOR_MOVED, SCALE_OFF, MARKS_DOCUMENTED];

const STEP: f64 = 0.05;
const MARGIN: f64 = 0.2;
const COARSE: f64 = 0.02;
const FINE: f64 = 0.0025;
const FLAT: f64 = 0.0005;
const WORST: usize = 16;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Limits {
    pub section_height: f64,
    pub tolerance: f64,
    pub share_min: f64,
    pub offset_max: f64,
    pub control_shift: f64,
}

pub const DEFAULTS: Limits = Limits {
    section_height: 1.2,
    tolerance: 0.07,
    share_min: 0.7,
    offset_max: 0.16,
    control_shift: 0.5,
};

fn refusal(field: &str, actual: &Value, what: String) -> Value {
    json!({"code": "plan.loosened", "check": KIND, "field": field, "path": field,
           "actual": actual, "what": what, "severity": "error"})
}

pub fn limits(input: &Value) -> Result<Limits, Vec<Value>> {
    let mut l = DEFAULTS;
    let mut refused = Vec::new();
    let rows: [(&str, &mut f64, f64, f64, &str); 5] = [
        (
            "section_height",
            &mut l.section_height,
            EPS,
            f64::INFINITY,
            "a height above the floor, m",
        ),
        (
            "tolerance",
            &mut l.tolerance,
            EPS,
            DEFAULTS.tolerance,
            "at most the check's 0.07 m: a brief may only tighten it",
        ),
        (
            "share_min",
            &mut l.share_min,
            DEFAULTS.share_min,
            1.0,
            "at least the check's 0.7, at most 1: a brief may only tighten it",
        ),
        (
            "offset_max",
            &mut l.offset_max,
            0.0,
            DEFAULTS.offset_max,
            "at most the check's 0.16 m: a brief may only tighten it",
        ),
        (
            "control_shift",
            &mut l.control_shift,
            EPS,
            DEFAULTS.control_shift,
            "at most the check's 0.5 m: a brief may only tighten it",
        ),
    ];
    for (field, slot, lo, hi, what) in rows {
        let Some(v) = input.get(field) else { continue };
        match v
            .as_f64()
            .filter(|x| x.is_finite() && (lo..=hi).contains(x))
        {
            Some(x) => *slot = x,
            None => refused.push(refusal(field, v, format!("{field} {v} refused: {what}"))),
        }
    }
    if refused.is_empty() {
        Ok(l)
    } else {
        Err(refused)
    }
}

pub struct Sheet {
    pub field: Field,
    pub m_per_px: f64,
    pub origin: V2,
    pub ink: Vec<bool>,
    pub luma: Vec<f32>,
}

impl Sheet {
    pub fn px(&self, p: V2) -> V2 {
        [
            self.origin[0] + p[0] / self.m_per_px,
            self.origin[1] + p[1] / self.m_per_px,
        ]
    }

    pub fn distance(&self, p: V2) -> f64 {
        self.field.at(self.px(p)) * self.m_per_px
    }
}

fn pair(v: Option<&Value>) -> Option<V2> {
    v2(v).filter(|p| p[0].is_finite() && p[1].is_finite())
}

pub fn calibrated(calibrate: &Value) -> Result<f64, String> {
    let length = calibrate
        .get("length")
        .and_then(Value::as_f64)
        .filter(|l| l.is_finite() && *l > 0.0)
        .ok_or("calibrate/length")?;
    let (a, b) = match calibrate.get("bar").and_then(Value::as_array) {
        Some(bar) if bar.len() == 2 => (
            pair(bar.first()).ok_or("calibrate/bar")?,
            pair(bar.get(1)).ok_or("calibrate/bar")?,
        ),
        Some(_) => return Err("calibrate/bar".into()),
        None => (
            pair(calibrate.get("a")).ok_or("calibrate/a")?,
            pair(calibrate.get("b")).ok_or("calibrate/b")?,
        ),
    };
    let px = hypot(b[0] - a[0], b[1] - a[1]);
    if px < 1.0 {
        return Err("calibrate/b".into());
    }
    Ok(length / px)
}

pub fn open(params: &Value, bytes: &[u8], planted: Option<&str>) -> Result<Sheet, String> {
    // #5882: a PDF's page, rendered at the sheet's dpi; anything else is read as a PNG.
    let raster = if bytes.starts_with(b"%PDF-") {
        let page = match params.get("page") {
            None => 1,
            Some(p) => p.as_u64().filter(|p| *p >= 1).ok_or("page")? as usize,
        };
        let dpi = params
            .get("dpi")
            .and_then(Value::as_f64)
            .filter(|d| d.is_finite() && *d > 0.0)
            .ok_or("dpi")?;
        super::pdf::render(bytes, page, dpi)?
    } else {
        sheet::read(bytes).ok_or("image")?
    };
    let calibrate = params.get("calibrate").ok_or("calibrate")?;
    let read = calibrated(calibrate)?;
    let m_per_px = if planted == Some(SCALE_OFF) {
        1.05 * read
    } else {
        read
    };
    let origin = match params.get("origin") {
        None => [0.0, 0.0],
        Some(o) => pair(Some(o)).ok_or("origin")?,
    };
    let below = match params.get("ink_below") {
        None => 0.5,
        Some(v) => v
            .as_f64()
            .filter(|x| (0.0..=1.0).contains(x))
            .ok_or("ink_below")?,
    } as f32;
    let ink: Vec<bool> = raster.luma.iter().map(|&y| y < below).collect();
    Ok(Sheet {
        field: Field::of(&ink, raster.w, raster.h),
        m_per_px,
        origin,
        ink,
        luma: raster.luma,
    })
}

#[derive(Clone, Copy, Debug)]
pub struct Sample {
    pub item: usize,
    pub along: f64,
    pub p: V2,
}

pub struct Samples {
    pub ids: Vec<String>,
    pub at: Vec<Sample>,
}

impl Samples {
    fn index(&mut self, id: &str) -> usize {
        match self.ids.iter().position(|i| i == id) {
            Some(k) => k,
            None => {
                self.ids.push(id.to_string());
                self.ids.len() - 1
            }
        }
    }

    fn segment(&mut self, item: usize, from: V2, to: V2, along: impl Fn(V2) -> f64) {
        self.owned(from, to, along, |_| item);
    }

    fn owned(&mut self, from: V2, to: V2, along: impl Fn(V2) -> f64, owner: impl Fn(V2) -> usize) {
        let len = hypot(to[0] - from[0], to[1] - from[1]);
        if len < EPS {
            return;
        }
        let n = (len / STEP).ceil().max(1.0) as usize;
        for k in 0..n {
            let t = (k as f64 + 0.5) / n as f64;
            let p = [
                from[0] + (to[0] - from[0]) * t,
                from[1] + (to[1] - from[1]) * t,
            ];
            self.at.push(Sample {
                item: owner(p),
                along: along(p),
                p,
            });
        }
    }
}

struct Wall {
    id: String,
    plan: Plan,
    at: V2,
    w: [f64; 2],
    trims: [[f64; 2]; 2],
    gaps: Vec<Gap>,
}

struct Gap {
    id: String,
    u: [f64; 2],
    at: f64,
    width: f64,
}

impl Wall {
    fn point(&self, u: f64, w: f64) -> V2 {
        [
            self.at[0] + self.plan.a[0] + self.plan.d[0] * u + self.plan.n[0] * w,
            self.at[1] + self.plan.a[1] + self.plan.d[1] * u + self.plan.n[1] * w,
        ]
    }

    fn along(&self, p: V2) -> f64 {
        (p[0] - self.at[0] - self.plan.a[0]) * self.plan.d[0]
            + (p[1] - self.at[1] - self.plan.a[1]) * self.plan.d[1]
    }

    fn across(&self, p: V2) -> f64 {
        (p[0] - self.at[0] - self.plan.a[0]) * self.plan.n[0]
            + (p[1] - self.at[1] - self.plan.a[1]) * self.plan.n[1]
    }
}

fn leaves(doc: &Value, id: &str, p: &Value, end: V2) -> Option<V2> {
    let me = json!({"params": p});
    super::neighbours(doc, id, &me)
        .into_iter()
        .find_map(|(_, w)| {
            let (wa, wb) = (v2(w.pointer("/params/a"))?, v2(w.pointer("/params/b"))?);
            let (from, to) = if super::near(wa, end) {
                (wa, wb)
            } else if super::near(wb, end) {
                (wb, wa)
            } else {
                return None;
            };
            let l = hypot(to[0] - from[0], to[1] - from[1]);
            (l > EPS).then(|| [(to[0] - from[0]) / l, (to[1] - from[1]) / l])
        })
}

fn wall_of(doc: &Value, id: &str, item: &Value, cut: f64) -> Result<Wall, String> {
    let p = item.get("params").cloned().unwrap_or(json!({}));
    let plan = plan_of(&p)?;
    let t = num(&p, "thickness", 0.2)?;
    let (w0, w1) = match p.get("justify").and_then(Value::as_str).unwrap_or("center") {
        "left" => (0.0, t),
        "right" => (-t, 0.0),
        _ => (-t / 2.0, t / 2.0),
    };
    let b = [
        plan.a[0] + plan.d[0] * plan.len,
        plan.a[1] + plan.d[1] * plan.len,
    ];
    let limit = 10.0 * t;
    let (at_a, at_b) = (leaves(doc, id, &p, plan.a), leaves(doc, id, &p, b));
    let ua = |w: f64| at_a.map_or(0.0, |e| mitre(plan.d, e, plan.n, w).clamp(-limit, limit));
    let ub = |w: f64| {
        at_b.map_or(0.0, |e| {
            mitre([-plan.d[0], -plan.d[1]], e, plan.n, w).clamp(-limit, limit)
        })
    };
    let trims = [[ua(w0), ub(w0)], [ua(w1), ub(w1)]];
    let mut gaps = Vec::new();
    for (oid, o) in openings(doc, id) {
        let q = o.get("params").cloned().unwrap_or(json!({}));
        let (at, width) = (num(&q, "at_along", 0.0)?, num(&q, "width", 0.9)?);
        let v0 = num(&q, "sill", 0.0)?;
        let v1 = v0 + num(&q, "height", 2.1)?;
        if (v0..v1).contains(&cut) {
            gaps.push(Gap {
                id: oid.clone(),
                u: [at - width / 2.0, at + width / 2.0],
                at,
                width,
            });
        }
    }
    gaps.sort_by(|x, y| x.u[0].total_cmp(&y.u[0]));
    Ok(Wall {
        id: id.to_string(),
        at: [super::pos(item)[0], super::pos(item)[2]],
        plan,
        w: [w0, w1],
        trims,
        gaps,
    })
}

fn walls(doc: &Value, named: &[String], cut: f64) -> Result<Vec<Wall>, (String, String)> {
    let parent_of = |id: &str| {
        doc.pointer(&format!("/items/{id}/parent"))
            .and_then(Value::as_str)
            .map(str::to_string)
    };
    let under = |id: &str| {
        let mut at = id.to_string();
        for _ in 0..64 {
            if named.contains(&at) {
                return true;
            }
            match parent_of(&at) {
                Some(p) => at = p,
                None => return false,
            }
        }
        false
    };
    let mut out = Vec::new();
    for (id, item) in items(doc) {
        if kind_of(item) != "arch.wall@1" || !under(id) {
            continue;
        }
        out.push(wall_of(doc, id, item, cut).map_err(|f| (id.clone(), f))?);
    }
    Ok(out)
}

fn declared(walls: &[Wall]) -> Samples {
    let mut s = Samples {
        ids: Vec::new(),
        at: Vec::new(),
    };
    for wall in walls {
        let k = s.index(&wall.id);
        for (side, w) in wall.w.into_iter().enumerate() {
            let [start, end] = [wall.trims[side][0], wall.plan.len - wall.trims[side][1]];
            let mut runs = vec![[start, end]];
            for g in &wall.gaps {
                runs = runs
                    .into_iter()
                    .flat_map(|[a, b]| [[a, b.min(g.u[0])], [a.max(g.u[1]), b]])
                    .filter(|[a, b]| b - a > EPS)
                    .collect();
            }
            for [a, b] in runs {
                s.segment(k, wall.point(a, w), wall.point(b, w), |p| wall.along(p));
            }
        }
        for g in &wall.gaps {
            let j = s.index(&g.id);
            for u in g.u {
                s.segment(j, wall.point(u, wall.w[0]), wall.point(u, wall.w[1]), |p| {
                    wall.along(p)
                });
            }
        }
    }
    s
}

type Built = (Samples, Vec<[V2; 2]>);

fn slice(m: &Mesh, y: f64) -> Vec<[V2; 2]> {
    let mut out = Vec::new();
    for tri in m.indices.as_chunks::<3>().0 {
        let v = [0, 1, 2].map(|k| m.positions[tri[k] as usize]);
        let mut cross = Vec::with_capacity(2);
        for (i, j) in [(0, 1), (1, 2), (2, 0)] {
            let (p, q) = (v[i], v[j]);
            if (p[1] > y) != (q[1] > y) {
                let t = (y - p[1]) / (q[1] - p[1]);
                cross.push([p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t]);
            }
        }
        if let [a, b] = cross[..] {
            out.push([a, b]);
        }
    }
    out
}

fn section(
    doc: &Value,
    walls: &[Wall],
    cut: f64,
    planted: Option<&str>,
) -> Result<Built, (String, String)> {
    let mut s = Samples {
        ids: Vec::new(),
        at: Vec::new(),
    };
    let mut cuts = Vec::new();
    for wall in walls {
        let item = doc
            .pointer(&format!("/items/{}", wall.id))
            .cloned()
            .unwrap_or(Value::Null);
        let m = super::build(doc, &wall.id, &item, planted).map_err(|f| (wall.id.clone(), f))?;
        let k = s.index(&wall.id);
        let gaps: Vec<usize> = wall.gaps.iter().map(|g| s.index(&g.id)).collect();
        for [a, b] in slice(&m, cut) {
            let (a, b) = (
                [a[0] + wall.at[0], a[1] + wall.at[1]],
                [b[0] + wall.at[0], b[1] + wall.at[1]],
            );
            let mid = [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0];
            let len = hypot(b[0] - a[0], b[1] - a[1]);
            let lengthwise = len > EPS
                && ((b[0] - a[0]) * wall.plan.d[0] + (b[1] - a[1]) * wall.plan.d[1]).abs()
                    > 0.5 * len;
            let reach = 2.0 * wall.w[0].abs().max(wall.w[1].abs());
            let owner = |p: V2| {
                let u = wall.along(if lengthwise { p } else { mid });
                wall.gaps
                    .iter()
                    .zip(&gaps)
                    .find_map(|(g, &j)| {
                        let inside = if lengthwise {
                            u > g.u[0] + EPS && u < g.u[1] - EPS
                        } else {
                            (u - g.at).abs() <= g.width && wall.across(mid).abs() <= reach
                        };
                        inside.then_some(j)
                    })
                    .unwrap_or(k)
            };
            s.owned(a, b, |p| wall.along(p), owner);
            cuts.push([a, b]);
        }
    }
    Ok((s, cuts))
}

#[derive(Clone, Debug)]
pub struct Fit {
    pub shift: V2,
    pub share: f64,
    pub dist: Vec<f64>,
}

fn cost(sheet: &Sheet, samples: &[Sample], shift: V2, cap: f64) -> f64 {
    let total: f64 = samples
        .iter()
        .map(|s| {
            sheet
                .distance([s.p[0] + shift[0], s.p[1] + shift[1]])
                .min(cap)
        })
        .sum();
    total / samples.len().max(1) as f64
}

fn grid(centre: V2, half: f64, step: f64, radius: f64) -> Vec<V2> {
    let n = (half / step).round() as i64;
    let mut out = Vec::new();
    for i in -n..=n {
        for j in -n..=n {
            let p = [centre[0] + i as f64 * step, centre[1] + j as f64 * step];
            if hypot(p[0], p[1]) <= radius + 1e-12 {
                out.push(p);
            }
        }
    }
    out
}

pub fn fit(sheet: &Sheet, samples: &[Sample], l: &Limits) -> Fit {
    let cap = l.offset_max.max(l.tolerance * 2.0);
    let best_of = |points: Vec<V2>| -> Vec<(V2, f64)> {
        points
            .into_iter()
            .map(|p| (p, cost(sheet, samples, p, cap)))
            .collect()
    };
    let coarse = best_of(grid([0.0, 0.0], l.offset_max, COARSE, l.offset_max));
    let start = coarse
        .iter()
        .min_by(|a, b| a.1.total_cmp(&b.1))
        .map_or([0.0, 0.0], |c| c.0);
    let fine = best_of(grid(start, 2.0 * COARSE, FINE, l.offset_max));
    let low = fine.iter().map(|f| f.1).fold(f64::INFINITY, f64::min);
    let flat: Vec<V2> = fine
        .iter()
        .filter(|f| f.1 <= low + FLAT)
        .map(|f| f.0)
        .collect();
    let n = flat.len().max(1) as f64;
    let mut shift = [
        flat.iter().map(|p| p[0]).sum::<f64>() / n,
        flat.iter().map(|p| p[1]).sum::<f64>() / n,
    ];
    let r = hypot(shift[0], shift[1]);
    if r > l.offset_max {
        shift = [shift[0] * l.offset_max / r, shift[1] * l.offset_max / r];
    }
    let dist: Vec<f64> = samples
        .iter()
        .map(|s| sheet.distance([s.p[0] + shift[0], s.p[1] + shift[1]]))
        .collect();
    let on = dist.iter().filter(|d| **d <= l.tolerance).count();
    Fit {
        shift,
        share: on as f64 / dist.len().max(1) as f64,
        dist,
    }
}

pub const TOWARD: [&str; 8] = ["+x", "+x+z", "+z", "-x+z", "-x", "-x-z", "-z", "+x-z"];

pub struct Control {
    pub toward: &'static str,
    pub shift: V2,
    pub share: f64,
}

pub fn controls(sheet: &Sheet, samples: &[Sample], l: &Limits) -> Vec<Control> {
    TOWARD
        .iter()
        .enumerate()
        .map(|(k, toward)| {
            let a = rad(45.0 * k as f64);
            let shift = [l.control_shift * cos(a), l.control_shift * sin(a)];
            let moved: Vec<Sample> = samples
                .iter()
                .map(|s| Sample {
                    p: [s.p[0] + shift[0], s.p[1] + shift[1]],
                    ..*s
                })
                .collect();
            Control {
                toward,
                shift,
                share: fit(sheet, &moved, l).share,
            }
        })
        .collect()
}

pub struct Item {
    pub id: String,
    pub share: f64,
    pub at: f64,
    pub distance: f64,
}

pub fn by_item(samples: &Samples, f: &Fit, l: &Limits) -> Vec<Item> {
    let mut out: Vec<Item> = samples
        .ids
        .iter()
        .enumerate()
        .map(|(k, id)| {
            let mine: Vec<(f64, f64)> = samples
                .at
                .iter()
                .zip(&f.dist)
                .filter(|(s, _)| s.item == k)
                .map(|(s, d)| (s.along, *d))
                .collect();
            let on = mine.iter().filter(|(_, d)| *d <= l.tolerance).count();
            let worst = mine
                .iter()
                .copied()
                .max_by(|a, b| a.1.total_cmp(&b.1))
                .unwrap_or((0.0, 0.0));
            Item {
                id: id.clone(),
                share: on as f64 / mine.len().max(1) as f64,
                at: worst.0,
                distance: worst.1,
            }
        })
        .collect();
    out.sort_by(|a, b| b.distance.total_cmp(&a.distance));
    out
}

fn round(x: f64) -> f64 {
    (x * 1e4).round() / 1e4
}

pub struct Pass {
    pub name: &'static str,
    pub fit: Fit,
    pub controls: Vec<Control>,
    pub items: Vec<Item>,
}

impl Pass {
    pub fn run(name: &'static str, sheet: &Sheet, samples: &Samples, l: &Limits) -> Pass {
        let fit = fit(sheet, &samples.at, l);
        let fitted: Vec<Sample> = samples
            .at
            .iter()
            .map(|s| Sample {
                p: [s.p[0] + fit.shift[0], s.p[1] + fit.shift[1]],
                ..*s
            })
            .collect();
        let controls = controls(sheet, &fitted, l);
        let items = by_item(samples, &fit, l);
        Pass {
            name,
            fit,
            controls,
            items,
        }
    }

    pub fn offset(&self) -> V2 {
        [-self.fit.shift[0], -self.fit.shift[1]]
    }

    pub fn best_control(&self) -> Option<&Control> {
        self.controls
            .iter()
            .max_by(|a, b| a.share.total_cmp(&b.share))
    }

    pub fn failing(&self, l: &Limits) -> Vec<&Item> {
        self.items
            .iter()
            .filter(|i| i.share < l.share_min)
            .collect()
    }

    pub fn holds(&self, l: &Limits) -> bool {
        let control = self.best_control().map_or(0.0, |c| c.share);
        self.fit.share >= l.share_min
            && hypot(self.fit.shift[0], self.fit.shift[1]) <= l.offset_max + 1e-9
            && self.fit.share >= control + MARGIN
            && self.failing(l).is_empty()
    }

    pub fn result(&self, l: &Limits) -> Value {
        let control = self.best_control();
        let worst: Vec<Value> = self
            .items
            .iter()
            .filter(|i| i.distance > l.tolerance)
            .take(WORST)
            .map(|i| json!({"item": i.id, "at": round(i.at), "distance": round(i.distance), "share": round(i.share)}))
            .collect();
        let offset = self.offset();
        json!({
            "pass": self.name,
            "holds": self.holds(l),
            "share": round(self.fit.share),
            "offset": [round(offset[0]), round(offset[1])],
            "fit": round(hypot(offset[0], offset[1])),
            "control_share": round(control.map_or(0.0, |c| c.share)),
            "control": control.map(|c| c.toward),
            "control_offset": control.map(|c| [round(c.shift[0]), round(c.shift[1])]),
            "worst": worst,
        })
    }

    pub fn raised(&self, sheet_id: &str, l: &Limits) -> Vec<(String, Raised, Value)> {
        let mut out = Vec::new();
        let name = self.name;
        for i in self.failing(l) {
            out.push((
                i.id.clone(),
                Raised {
                    actual: Some(json!(round(i.distance))),
                    code: OFF_INK,
                    severity: "error",
                    path: format!("items/{}", i.id),
                    what: format!(
                        "{name} pass: {} stands {:.2} m from the sheet's ink at {:.2} m along, with {:.0}% of its samples within {} m (at least {:.0}% needed)",
                        i.id,
                        i.distance,
                        i.at,
                        i.share * 100.0,
                        l.tolerance,
                        l.share_min * 100.0
                    ),
                    fix_ops: None,
                },
                json!({"pass": name, "distance": round(i.distance), "at": round(i.at), "share": round(i.share)}),
            ));
        }
        if self.fit.share < l.share_min {
            out.push((
                sheet_id.to_string(),
                Raised {
                    actual: Some(json!(round(self.fit.share))),
                    code: SHARE,
                    severity: "error",
                    path: format!("items/{sheet_id}"),
                    what: format!(
                        "{name} pass: {:.0}% of the walls' samples lie within {} m of ink, under {:.0}%",
                        self.fit.share * 100.0,
                        l.tolerance,
                        l.share_min * 100.0
                    ),
                    fix_ops: None,
                },
                json!({"pass": name, "share": round(self.fit.share)}),
            ));
        }
        if let Some(c) = self.best_control() {
            if self.fit.share < c.share + MARGIN {
                out.push((
                    sheet_id.to_string(),
                    Raised {
                        actual: Some(json!(round(c.share))),
                        code: CONTROL,
                        severity: "error",
                        path: format!("items/{sheet_id}"),
                        what: format!(
                            "{name} pass: the control shifted {} m {} lands {:.0}% on ink against the build's {:.0}%, within {MARGIN} of it: the walls follow no line of the sheet",
                            l.control_shift,
                            c.toward,
                            c.share * 100.0,
                            self.fit.share * 100.0
                        ),
                        fix_ops: None,
                    },
                    json!({"pass": name, "control": c.toward, "control_share": round(c.share), "share": round(self.fit.share)}),
                ));
            }
        }
        out
    }
}

fn faded(sheet: &Sheet) -> Vec<u8> {
    let mut rgb = vec![0u8; sheet.field.w * sheet.field.h * 3];
    for (k, y) in sheet.luma.iter().enumerate() {
        let g = if sheet.ink[k] {
            (120.0 + 60.0 * y) as u8
        } else {
            (230.0 + 25.0 * y.min(1.0)) as u8
        };
        rgb[3 * k..3 * k + 3].copy_from_slice(&[g, g, g]);
    }
    rgb
}

fn dot(sheet: &Sheet, rgb: &mut [u8], p: V2, radius: f64, color: [u8; 3]) {
    let (w, h) = (sheet.field.w as i64, sheet.field.h as i64);
    let r = radius.ceil() as i64;
    for dy in -r..=r {
        for dx in -r..=r {
            if (dx * dx + dy * dy) as f64 > radius * radius {
                continue;
            }
            let (x, y) = (p[0].floor() as i64 + dx, p[1].floor() as i64 + dy);
            if x < 0 || y < 0 || x >= w || y >= h {
                continue;
            }
            let at = 3 * (y * w + x) as usize;
            rgb[at..at + 3].copy_from_slice(&color);
        }
    }
}

fn overlay(sheet: &Sheet, samples: &Samples, pass: &Pass, l: &Limits) -> Vec<u8> {
    let mut rgb = faded(sheet);
    let failing: Vec<&str> = pass.failing(l).iter().map(|i| i.id.as_str()).collect();
    let radius = (0.02 / sheet.m_per_px).clamp(1.5, 5.0);
    for (s, d) in samples.at.iter().zip(&pass.fit.dist) {
        let p = sheet.px([s.p[0] + pass.fit.shift[0], s.p[1] + pass.fit.shift[1]]);
        let color = if *d <= l.tolerance {
            [0, 150, 70]
        } else if failing.contains(&samples.ids[s.item].as_str()) {
            [220, 30, 30]
        } else {
            [240, 150, 0]
        };
        dot(sheet, &mut rgb, p, radius, color);
    }
    sheet::write_rgb(sheet.field.w, sheet.field.h, &rgb)
}

fn cut(sheet: &Sheet, cuts: &[[V2; 2]], pass: &Pass) -> Vec<u8> {
    let mut rgb = faded(sheet);
    let radius = (0.012 / sheet.m_per_px).clamp(1.0, 3.0);
    for [a, b] in cuts {
        let (a, b) = (
            sheet.px([a[0] + pass.fit.shift[0], a[1] + pass.fit.shift[1]]),
            sheet.px([b[0] + pass.fit.shift[0], b[1] + pass.fit.shift[1]]),
        );
        let n = (hypot(b[0] - a[0], b[1] - a[1]) * 2.0).ceil().max(1.0) as usize;
        for k in 0..=n {
            let t = k as f64 / n as f64;
            let p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            dot(sheet, &mut rgb, p, radius, [20, 60, 200]);
        }
    }
    sheet::write_rgb(sheet.field.w, sheet.field.h, &rgb)
}

fn blocked(code: &str, path: String, ids: Vec<String>, ask: &str) -> Value {
    json!({"code": code, "kind": KIND, "ids": ids, "path": path, "ask": ask})
}

pub const NOT_ON_SHEET: [(&str, &str); 5] = [
    ("arch.level@1", "height"),
    ("arch.wall@1", "height"),
    ("arch.opening@1", "sill"),
    ("arch.opening@1", "height"),
    ("arch.roof@1", "type"),
];

fn inferred(
    doc: &Value,
    walls: &[Wall],
    level: Option<&str>,
    planted: Option<&str>,
) -> (Vec<Value>, Vec<(String, Raised, Value)>) {
    let mut ids: Vec<String> = level.map(str::to_string).into_iter().collect();
    for w in walls {
        ids.push(w.id.clone());
        ids.extend(openings(doc, &w.id).into_iter().map(|(id, _)| id.clone()));
    }
    ids.extend(
        items(doc)
            .filter(|(_, i)| kind_of(i) == "arch.roof@1")
            .map(|(id, _)| id.clone()),
    );
    let read = if planted == Some(MARKS_DOCUMENTED) {
        "documented"
    } else {
        "inferred"
    };
    let (mut listed, mut raised) = (Vec::new(), Vec::new());
    for id in ids {
        let Some(item) = doc.pointer(&format!("/items/{id}")) else {
            continue;
        };
        let marked = deep_canvas::certainty::mark(doc, &id).map(|m| m.kind);
        for (kind, field) in NOT_ON_SHEET {
            if kind_of(item) != kind {
                continue;
            }
            let value = item
                .pointer(&format!("/params/{field}"))
                .cloned()
                .unwrap_or(Value::Null);
            let path = format!("items/{id}/params/{field}");
            listed.push(
                json!({"item": id, "path": format!("params/{field}"), "value": value,
                               "certainty": read, "marked": marked}),
            );
            let by = if read == "documented" {
                Some("the check's read")
            } else if marked == Some("documented") {
                Some("its item's certainty mark")
            } else {
                None
            };
            if let Some(by) = by {
                raised.push((
                    id.clone(),
                    Raised {
                        actual: Some(json!("documented")),
                        code: DOCUMENTED,
                        severity: "error",
                        path: path.clone(),
                        what: format!(
                            "{id}'s {field} is marked documented by {by}, but a plan sheet doesn't give it: it is inferred"
                        ),
                        fix_ops: None,
                    },
                    json!({"item": id, "path": path, "certainty": "documented"}),
                ));
            }
        }
    }
    (listed, raised)
}

pub fn report(lowered: &Value, input: &Value) -> Report {
    let mut out = Report::default();
    let l = match limits(input) {
        Ok(l) => l,
        Err(refused) => {
            out.refused = refused;
            return out;
        }
    };
    let planted = input.get("planted").and_then(Value::as_str);
    let Some(sheet_id) = input.get("sheet").and_then(Value::as_str) else {
        out.blocked.push(blocked(
            "plan.no_sheet",
            "sheet".into(),
            vec![],
            "name the plan.sheet the walls are read from",
        ));
        return out;
    };
    let Some(sheet_item) = lowered
        .pointer(&format!("/items/{sheet_id}"))
        .filter(|i| kind_of(i) == SHEET_KIND)
    else {
        out.blocked.push(blocked(
            "ref_unresolved",
            "sheet".into(),
            vec![sheet_id.into()],
            "name a plan.sheet item of the document",
        ));
        return out;
    };
    let params = sheet_item.get("params").cloned().unwrap_or(json!({}));
    let bytes = params
        .get("image")
        .and_then(Value::as_str)
        .and_then(|sha| input.pointer(&format!("/assets/{sha}")))
        .and_then(Value::as_str)
        .and_then(deep_canvas::base64::decode);
    let Some(bytes) = bytes else {
        out.blocked.push(blocked(
            "asset_missing",
            format!("items/{sheet_id}/params/image"),
            vec![sheet_id.into()],
            "keep the sheet's PNG in the evidence store",
        ));
        return out;
    };
    let sheet = match open(&params, &bytes, planted) {
        Ok(s) => s,
        Err(field) => {
            out.blocked.push(blocked(
                "plan.sheet_unreadable",
                format!("items/{sheet_id}/params/{field}"),
                vec![sheet_id.into()],
                "give the sheet a non-interlaced PNG, or a PDF page in range drawn as vector paths with a dpi, and a calibration from a printed dimension or a scale bar",
            ));
            return out;
        }
    };
    let named: Vec<String> = input
        .get("items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect();
    let unbuilt = |out: &mut Report, (id, field): (String, String)| {
        out.blocked.push(blocked(
            "bad_doc",
            format!("items/{id}/{field}"),
            vec![id],
            "give the wall a plan it can build",
        ));
    };
    let walls = match walls(lowered, &named, l.section_height) {
        Ok(w) if !w.is_empty() => w,
        Ok(_) => {
            out.blocked.push(blocked(
                "plan.no_walls",
                "items".into(),
                named,
                "name walls, or items that hold walls",
            ));
            return out;
        }
        Err(e) => {
            unbuilt(&mut out, e);
            return out;
        }
    };
    let plan = declared(&walls);
    let (built, cuts) = match section(lowered, &walls, l.section_height, planted) {
        Ok(s) => s,
        Err(e) => {
            unbuilt(&mut out, e);
            return out;
        }
    };
    let level = params.get("level").and_then(Value::as_str);
    let (listed, documented) = inferred(lowered, &walls, level, planted);
    for (name, samples) in [("plan", &plan), ("section", &built)] {
        let pass = Pass::run(name, &sheet, samples, &l);
        let mut row = pass.result(&l);
        row["sheet"] = json!(sheet_id);
        row["m_per_px"] = json!(sheet.m_per_px);
        row["share_min"] = json!(l.share_min);
        row["tolerance"] = json!(l.tolerance);
        row["offset_max"] = json!(l.offset_max);
        row["control_shift"] = json!(l.control_shift);
        row["section_height"] = json!(l.section_height);
        row["inferred"] = json!(listed);
        row["overlay"] = json!(deep_canvas::base64::encode(&overlay(
            &sheet, samples, &pass, &l
        )));
        if name == "section" {
            row["cut"] = json!(deep_canvas::base64::encode(&cut(&sheet, &cuts, &pass)));
        }
        out.raised.extend(pass.raised(sheet_id, &l));
        out.results.push(row);
    }
    out.raised.extend(documented);
    out
}

pub const PICTURES: [&str; 2] = ["overlay", "cut"];

fn issues(out: Report) -> Vec<(String, Raised)> {
    let unread = out.blocked.into_iter().chain(out.refused).map(|b| {
        let id = b["ids"][0].as_str().unwrap_or_default().to_string();
        let raised = Raised {
            actual: None,
            code: "plan.unreadable",
            severity: "error",
            path: b["path"].as_str().unwrap_or_default().to_string(),
            what: format!("what plan.overlay can't read: {}", b["code"]),
            fix_ops: None,
        };
        (id, raised)
    });
    out.raised
        .into_iter()
        .map(|(id, raised, _)| (id, raised))
        .chain(unread)
        .collect()
}

const KIT_M_PER_PX: f64 = 0.02;
const KIT_ORIGIN: V2 = [30.0, 30.0];
const KIT_ROOM: f64 = 3.0;

fn kit_sheet(hatch: bool) -> Vec<u8> {
    let (w, h) = (220, 220);
    let m = KIT_M_PER_PX;
    let ring = |p: V2, lo: f64, hi: f64| {
        let within = |v: f64| v >= lo - m && v <= hi + m;
        let near = |v: f64| (v - lo).abs() <= m || (v - hi).abs() <= m;
        within(p[0]) && within(p[1]) && (near(p[0]) || near(p[1]))
    };
    let mut rgb = vec![255u8; w * h * 3];
    for j in 0..h {
        for i in 0..w {
            let p = [
                (i as f64 + 0.5 - KIT_ORIGIN[0]) * m,
                (j as f64 + 0.5 - KIT_ORIGIN[1]) * m,
            ];
            let ink = ring(p, -0.1, KIT_ROOM + 0.1)
                || ring(p, 0.1, KIT_ROOM - 0.1)
                || (hatch && (p[0] + p[1]).rem_euclid(0.1) < 2.0 * m);
            if ink {
                rgb[3 * (j * w + i)..3 * (j * w + i) + 3].fill(0);
            }
        }
    }
    sheet::write_rgb(w, h, &rgb)
}

fn kit_room(title: &str, png: &[u8], partitions: &[f64], ceiling: &str) -> Value {
    let px = |p: V2| {
        [
            KIT_ORIGIN[0] + p[0] / KIT_M_PER_PX,
            KIT_ORIGIN[1] + p[1] / KIT_M_PER_PX,
        ]
    };
    let wall = |a: V2, b: V2, order: String| {
        json!({"kind": "arch.wall@1", "name": "Wall", "order": order,
               "params": {"a": a, "b": b, "thickness": 0.2, "height": 2.7, "justify": "center", "outside": "left", "cut_height": 1.2}})
    };
    let mut items = json!({
        "cam": {"kind": "camera@1", "name": "Camera", "order": "a0",
                "params": {"projection": "isometric", "target": [1.5, 1, 1.5], "view_width": 8}},
        "l1": {"kind": "arch.level@1", "name": "Ground", "order": "a1",
               "params": {"elevation": 0, "height": 2.7}, "certainty": {"kind": ceiling}},
        "sheet": {"kind": SHEET_KIND, "name": "Plan", "order": "a2",
                  "params": {"image": deep_canvas::canon::sha256_hex(png), "license": {"id": "CC0-1.0"},
                             "calibrate": {"a": px([0.0, -0.5]), "b": px([KIT_ROOM, -0.5]), "length": KIT_ROOM},
                             "origin": KIT_ORIGIN, "level": "l1"}},
    });
    let r = KIT_ROOM;
    let walls = [
        [[0.0, 0.0], [r, 0.0]],
        [[r, 0.0], [r, r]],
        [[r, r], [0.0, r]],
        [[0.0, r], [0.0, 0.0]],
    ];
    let partitions = partitions.iter().map(|x| [[*x, 0.0], [*x, r]]);
    for (k, [a, b]) in walls.into_iter().chain(partitions).enumerate() {
        items[format!("w{k}")] = wall(a, b, format!("b{k}"));
    }
    for (id, item) in items.as_object_mut().into_iter().flatten() {
        item["id"] = json!(id);
    }
    json!({"format": 1, "profile": "figure", "title": title, "description": title, "size": [480, 360],
           "camera": "cam", "requires": {"modules": {"scene3d": "^1", "building": "^1"}}, "items": items})
}

struct KitCase {
    name: &'static str,
    title: &'static str,
    hatch: bool,
    partitions: &'static [f64],
    ceiling: &'static str,
    share_min: Option<f64>,
    codes: &'static [&'static str],
}

const KIT_CASES: [KitCase; 5] = [
    KitCase {
        name: "plan-wall-off-ink",
        title: "A partition the plan sheet doesn't draw",
        hatch: false,
        partitions: &[1.5],
        ceiling: "inferred",
        share_min: None,
        codes: &[OFF_INK],
    },
    KitCase {
        name: "plan-share-low",
        title: "Three partitions the plan sheet doesn't draw",
        hatch: false,
        partitions: &[0.75, 1.5, 2.25],
        ceiling: "inferred",
        share_min: None,
        codes: &[OFF_INK, SHARE],
    },
    KitCase {
        name: "plan-on-hatch",
        title: "A room on a plan sheet's dense hatch",
        hatch: true,
        partitions: &[],
        ceiling: "inferred",
        share_min: None,
        codes: &[CONTROL],
    },
    KitCase {
        name: "plan-ceiling-documented",
        title: "A room whose ceiling height is marked documented",
        hatch: false,
        partitions: &[],
        ceiling: "documented",
        share_min: None,
        codes: &[DOCUMENTED],
    },
    KitCase {
        name: "plan-brief-loosened",
        title: "A brief that loosens share_min",
        hatch: false,
        partitions: &[],
        ceiling: "inferred",
        share_min: Some(0.5),
        codes: &["plan.unreadable"],
    },
];

fn fixtures(r: &mut Registrar) {
    let (lines, hatch) = (kit_sheet(false), kit_sheet(true));
    for c in &KIT_CASES {
        let png = if c.hatch { &hatch } else { &lines };
        let walls: Vec<String> = (0..4 + c.partitions.len())
            .map(|k| format!("w{k}"))
            .collect();
        let mut check = json!({"kind": KIND, "sheet": "sheet", "items": walls});
        if let Some(x) = c.share_min {
            check["share_min"] = json!(x);
        }
        r.fixture(c.name, kit_room(c.title, png, c.partitions, c.ceiling), None)
            .planted()
            .sidecar(json!({"checks": [check], "codes": c.codes,
                            "covers": {"kinds": [SHEET_KIND], "fields": [format!("{SHEET_KIND}/params/calibrate")]}}))
            .fixture_assets(vec![png.clone()]);
    }
}

pub fn register(r: &mut Registrar) {
    r.check(
        KIND,
        "any",
        &[OFF_INK, CONTROL, SHARE, DOCUMENTED, "plan.unreadable"],
        |l, i| issues(report(l, i)),
    )
    .check_report(report);
    r.code(
        OFF_INK,
        "A wall or an opening of the build whose samples, at the pass's best-fit shift, lie farther than tolerance from the plan sheet's ink at more than 1 − share_min of them: the wall stands off the line the drawing gives it.",
        "Move the item onto the sheet's line: by the distance the issue names, at the place along it the issue names.",
        false,
    );
    r.code(
        SHARE,
        "Under share_min of the build's wall samples lie within tolerance of the plan sheet's ink at the best-fit shift.",
        "Read the walls again off the sheet, and check its calibration against a printed dimension.",
        false,
    );
    r.code(
        CONTROL,
        "The build lands on the sheet's ink about as well as a copy of it shifted control_shift away: within 0.2 of the best control's share, so it follows no wall line of the drawing.",
        "Read the walls off the sheet's wall lines, not a hatch or a texture.",
        false,
    );
    r.code(
        DOCUMENTED,
        "A value a plan sheet doesn't give, such as a ceiling height, a sill height or a roof's form, marked documented.",
        "Mark the item that carries it inferred, or cite the drawing that gives it.",
        false,
    );
    r.code(
        "plan.unreadable",
        "What plan.overlay can't read: no sheet, an image that isn't a PNG it reads, a calibration that isn't a printed dimension or a scale bar, no walls among the items, or a brief that loosens a threshold.",
        "Name a plan.sheet with a PNG and a calibration, name walls, and keep the check's thresholds or tighten them.",
        false,
    );
    fixtures(r);
}
