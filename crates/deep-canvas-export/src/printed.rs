use std::collections::BTreeMap;
use std::ops::Range;
use std::sync::Arc;

use deep_canvas::page::{mm_of, size_mm};
use deep_canvas_marks::modules::Run;
use deep_canvas_marks::path::Verb;
use deep_canvas_marks::scene::{self, Drawn, Fill, Frame, Line, Mark, Rgb, Scope};
use deep_text::outlines::{outline_of, Cmd};
use deep_text::Shaped;
use serde_json::Value;

type Planned = (String, Result<Vec<Ink>, String>);

pub const MM_PER_INCH: f64 = 25.4;
pub const PT_PER_INCH: f64 = 72.0;
pub const MITER_LIMIT: f64 = 4.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sheet {
    pub size: [f64; 2],
    pub margin: f64,
    pub dpi: u16,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Refused {
    pub code: &'static str,
    pub path: String,
    pub why: String,
}

fn refused<T>(code: &'static str, path: &str, why: String) -> Result<T, Refused> {
    Err(Refused {
        code,
        path: path.to_string(),
        why,
    })
}

impl Sheet {
    pub fn read(page: &Value, path: &str) -> Result<Sheet, Refused> {
        let Some(o) = page.as_object() else {
            return refused("bad_doc", path, "a page is an object".into());
        };
        if !matches!(o.get("landscape"), None | Some(Value::Bool(_))) {
            return refused(
                "bad_doc",
                &format!("{path}/landscape"),
                "landscape is true or false".into(),
            );
        }
        let Some(size) = size_mm(page) else {
            return refused(
                "bad_doc",
                &format!("{path}/size"),
                "a page's size is a4, a3, a2, letter or [mm, mm]".into(),
            );
        };
        let margin = match o.get("margin") {
            None => 0.0,
            Some(m) => match mm_of(m).filter(|m| *m >= 0.0 && 2.0 * m < size[0].min(size[1])) {
                Some(m) => m,
                None => {
                    return refused(
                        "bad_doc",
                        &format!("{path}/margin"),
                        "a margin is a length in mm under half the page's shorter side".into(),
                    )
                }
            },
        };
        let dpi = match o.get("dpi") {
            None => 300,
            Some(d) => match d
                .as_u64()
                .and_then(|d| u16::try_from(d).ok())
                .filter(|d| *d >= 1)
            {
                Some(d) => d,
                None => {
                    return refused(
                        "bad_doc",
                        &format!("{path}/dpi"),
                        "dpi is a whole number from 1 to 65535".into(),
                    )
                }
            },
        };
        Ok(Sheet { size, margin, dpi })
    }

    pub fn points(&self) -> [f64; 2] {
        self.size.map(|mm| mm * PT_PER_INCH / MM_PER_INCH)
    }

    pub fn pixels(&self) -> [u32; 2] {
        self.size
            .map(|mm| (mm * f64::from(self.dpi) / MM_PER_INCH).round() as u32)
    }

    pub fn px_per_m(&self) -> f64 {
        f64::from(self.dpi) * 1000.0 / MM_PER_INCH
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Ink {
    Fill {
        item: String,
        verbs: Vec<Verb>,
        color: Rgb,
        alpha: f64,
        even_odd: bool,
        clip: Option<[f64; 4]>,
    },
    Stroke {
        item: String,
        verbs: Vec<Verb>,
        width: f64,
        color: Rgb,
        alpha: f64,
        round: bool,
        dash: Option<f64>,
        clip: Option<[f64; 4]>,
    },
    Picture(Picture),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Picture {
    pub marks: Range<usize>,
    pub item: String,
    pub why: String,
}

impl Ink {
    pub fn item(&self) -> Option<&str> {
        match self {
            Ink::Fill { item, .. } | Ink::Stroke { item, .. } => Some(item),
            Ink::Picture(_) => None,
        }
    }
}

pub fn item_of(id: &str) -> &str {
    id.split('#').next().unwrap_or(id)
}

struct Scoped {
    alpha: f64,
    clip: Option<[f64; 4]>,
    halo: Option<deep_canvas_marks::fx::Halo>,
}

fn meet(a: Option<[f64; 4]>, b: [f64; 4]) -> Option<[f64; 4]> {
    let Some(a) = a else { return Some(b) };
    let (x0, y0) = (a[0].max(b[0]), a[1].max(b[1]));
    let (x1, y1) = (
        (a[0] + a[2]).min(b[0] + b[2]),
        (a[1] + a[3]).min(b[1] + b[3]),
    );
    Some([x0, y0, (x1 - x0).max(0.0), (y1 - y0).max(0.0)])
}

fn scoped(d: &Drawn) -> Result<Scoped, String> {
    let mut out = Scoped {
        alpha: 1.0,
        clip: None,
        halo: None,
    };
    if let Some(c) = d.clip {
        out.clip = meet(out.clip, c);
    }
    for s in &d.scopes {
        match s {
            Scope::Opacity {
                alpha,
                blend: None,
                effect: None,
                ..
            } => out.alpha *= alpha,
            Scope::Opacity {
                alpha,
                effect: Some(e),
                ..
            } => match e.paint.as_deref() {
                Some(deep_canvas_marks::fx::Part::Halo(h))
                    if h.blur == 0.0
                        && e.passes.is_empty()
                        && !e.backdrop
                        && e.medium.is_none() =>
                {
                    out.alpha *= alpha;
                    out.halo = Some(h.clone());
                }
                _ => return Err("effect".into()),
            },
            Scope::Opacity { blend: Some(_), .. } => return Err("blend".into()),
            Scope::Clip { rect, radius, .. } if *radius == 0.0 => out.clip = meet(out.clip, *rect),
            Scope::Cover { .. } => {}
            Scope::Clip { .. } | Scope::Shape { .. } => return Err("clip".into()),
            Scope::Mask { .. } => return Err("mask".into()),
            Scope::Matte { .. } => return Err("matte".into()),
        }
    }
    Ok(out)
}

fn circle(c: [f64; 2], r: f64) -> Vec<Verb> {
    let k = 0.552_284_749_830_793_6 * r;
    let [x, y] = c;
    vec![
        Verb::Move([x + r, y]),
        Verb::Cubic([x + r, y + k], [x + k, y + r], [x, y + r]),
        Verb::Cubic([x - k, y + r], [x - r, y + k], [x - r, y]),
        Verb::Cubic([x - r, y - k], [x - k, y - r], [x, y - r]),
        Verb::Cubic([x + k, y - r], [x + r, y - k], [x + r, y]),
        Verb::Close,
    ]
}

fn rounded(b: [f64; 4], r: f64) -> Vec<Verb> {
    let [x, y, w, h] = b;
    let r = r.min(w / 2.0).min(h / 2.0).max(0.0);
    if r == 0.0 {
        return vec![
            Verb::Move([x, y]),
            Verb::Line([x + w, y]),
            Verb::Line([x + w, y + h]),
            Verb::Line([x, y + h]),
            Verb::Close,
        ];
    }
    let k = 0.552_284_749_830_793_6 * r;
    vec![
        Verb::Move([x + r, y]),
        Verb::Line([x + w - r, y]),
        Verb::Cubic([x + w - r + k, y], [x + w, y + r - k], [x + w, y + r]),
        Verb::Line([x + w, y + h - r]),
        Verb::Cubic(
            [x + w, y + h - r + k],
            [x + w - r + k, y + h],
            [x + w - r, y + h],
        ),
        Verb::Line([x + r, y + h]),
        Verb::Cubic([x + r - k, y + h], [x, y + h - r + k], [x, y + h - r]),
        Verb::Line([x, y + r]),
        Verb::Cubic([x, y + r - k], [x + r - k, y], [x + r, y]),
        Verb::Close,
    ]
}

fn moved(verbs: &[Verb], d: [f64; 2]) -> Vec<Verb> {
    let m = |p: [f64; 2]| [p[0] + d[0], p[1] + d[1]];
    verbs
        .iter()
        .map(|v| match *v {
            Verb::Move(p) => Verb::Move(m(p)),
            Verb::Line(p) => Verb::Line(m(p)),
            Verb::Quad(a, p) => Verb::Quad(m(a), m(p)),
            Verb::Cubic(a, b, p) => Verb::Cubic(m(a), m(b), m(p)),
            Verb::Close => Verb::Close,
        })
        .collect()
}

fn verb_of(c: &Cmd, at: [f64; 2]) -> Verb {
    let m = |p: [f64; 2]| [p[0] + at[0], p[1] + at[1]];
    match *c {
        Cmd::Move(p) => Verb::Move(m(p)),
        Cmd::Line(p) => Verb::Line(m(p)),
        Cmd::Quad(a, p) => Verb::Quad(m(a), m(p)),
        Cmd::Cubic(a, b, p) => Verb::Cubic(m(a), m(b), m(p)),
        Cmd::Close => Verb::Close,
    }
}

fn solid(fill: &Fill) -> Result<Rgb, String> {
    match fill {
        Fill::Solid(c) => Ok(*c),
        _ => Err("gradient".into()),
    }
}

fn length_of(verbs: &[Verb]) -> f64 {
    let mut at = [0.0, 0.0];
    let mut start = at;
    let mut total = 0.0;
    let dist = |a: [f64; 2], b: [f64; 2]| {
        let [x, y] = [b[0] - a[0], b[1] - a[1]];
        deep_canvas::ops::sqrt(x * x + y * y)
    };
    for v in verbs {
        let to = match *v {
            Verb::Move(p) => {
                at = p;
                start = p;
                continue;
            }
            Verb::Line(p) => p,
            Verb::Quad(a, p) => {
                total += dist(at, a) + dist(a, p);
                at = p;
                continue;
            }
            Verb::Cubic(a, b, p) => {
                total += dist(at, a) + dist(a, b) + dist(b, p);
                at = p;
                continue;
            }
            Verb::Close => start,
        };
        total += dist(at, to);
        at = to;
    }
    total
}

fn subpaths(verbs: &[Verb]) -> Vec<Vec<Verb>> {
    let mut out: Vec<Vec<Verb>> = Vec::new();
    for v in verbs {
        if matches!(v, Verb::Move(_)) || out.is_empty() {
            out.push(Vec::new());
        }
        out.last_mut().expect("a subpath").push(*v);
    }
    out
}

fn stroked(
    item: &str,
    verbs: Vec<Verb>,
    line: &Line,
    alpha: f64,
    clip: Option<[f64; 4]>,
) -> Result<Vec<Ink>, String> {
    if line.profile.is_some() {
        return Err("tapered stroke".into());
    }
    let color = solid(&line.paint)?;
    let alpha = alpha * line.opacity;
    let one = |verbs: Vec<Verb>, dash: Option<f64>| Ink::Stroke {
        item: item.to_string(),
        verbs,
        width: line.width,
        color,
        alpha,
        round: false,
        dash,
        clip,
    };
    Ok(match line.dashes {
        None => vec![one(verbs, None)],
        Some(n) => subpaths(&verbs)
            .into_iter()
            .map(|sub| {
                let dash = length_of(&sub) / (2.0 * f64::from(n.max(1)) - 1.0);
                one(sub, Some(dash))
            })
            .collect(),
    })
}

fn text_inks(
    item: &str,
    shaped: &Shaped,
    origin: [f64; 2],
    color: Rgb,
    runs: &[scene::TextRun],
    s: &Scoped,
) -> Result<Vec<Ink>, String> {
    let mut out: Vec<Ink> = Vec::new();
    for g in &shaped.glyphs {
        let cmds = outline_of(g).ok_or_else(|| "a glyph with no outline".to_string())?;
        if cmds.is_empty() {
            continue;
        }
        let grapheme = g.grapheme;
        let at = [origin[0] + f64::from(g.x), origin[1] + f64::from(g.y)];
        let verbs: Vec<Verb> = cmds.iter().map(|c| verb_of(c, at)).collect();
        if let Some(h) = &s.halo {
            let verbs = moved(&verbs, h.offset);
            match out.last_mut() {
                Some(Ink::Stroke { verbs: v, .. }) => v.extend(verbs),
                _ => out.push(Ink::Stroke {
                    item: item.to_string(),
                    verbs,
                    width: 2.0 * h.width,
                    color: h.color,
                    alpha: s.alpha * h.opacity,
                    round: true,
                    dash: None,
                    clip: s.clip,
                }),
            }
            continue;
        }
        let paint = scene::run_paint(runs, grapheme, None, color).1;
        let alpha = s.alpha * scene::run_opacity(runs, grapheme);
        match out.last_mut() {
            Some(Ink::Fill {
                verbs: v,
                color: c,
                alpha: a,
                ..
            }) if *c == paint && *a == alpha => v.extend(verbs),
            _ => out.push(Ink::Fill {
                item: item.to_string(),
                verbs,
                color: paint,
                alpha,
                even_odd: false,
                clip: s.clip,
            }),
        }
    }
    if s.halo.is_none() {
        for d in &shaped.decorations {
            let [x, y, w, h] = d.rect.map(f64::from);
            out.push(Ink::Fill {
                item: item.to_string(),
                verbs: rounded([origin[0] + x, origin[1] + y, w, h], 0.0),
                color: scene::run_paint(runs, d.grapheme, None, color).1,
                alpha: s.alpha * scene::run_opacity(runs, d.grapheme),
                even_odd: false,
                clip: s.clip,
            });
        }
    }
    Ok(out)
}

pub fn inks(
    d: &Drawn,
    runs: &BTreeMap<String, Arc<Run>>,
    shape: &mut dyn FnMut(&scene::TextSpec) -> Option<Arc<Shaped>>,
) -> Result<Vec<Ink>, String> {
    let s = scoped(d)?;
    let item = d.mark.item().to_string();
    let fill = |verbs: Vec<Verb>, color: Rgb, alpha: f64, even_odd: bool| Ink::Fill {
        item: item.clone(),
        verbs,
        color,
        alpha,
        even_odd,
        clip: s.clip,
    };
    if s.halo.is_some() && !matches!(d.mark, Mark::Text { .. }) {
        return Err("effect".into());
    }
    Ok(match &d.mark {
        Mark::Rect {
            bounds,
            radius,
            fill: f,
            ..
        } => vec![fill(rounded(*bounds, *radius), solid(f)?, s.alpha, false)],
        Mark::Circle {
            center,
            r,
            inner_r,
            color,
            ..
        } => {
            let mut verbs = circle(*center, *r);
            if *inner_r > 0.0 {
                verbs.extend(circle(*center, *inner_r));
            }
            vec![fill(verbs, *color, s.alpha, *inner_r > 0.0)]
        }
        Mark::Path {
            geometry,
            offset,
            color,
            ..
        } => {
            let verbs = moved(&geometry.verbs, *offset);
            let mut out = Vec::new();
            if geometry.fill {
                out.push(fill(verbs.clone(), *color, s.alpha, false));
            }
            if let Some(width) = geometry.stroke {
                out.push(Ink::Stroke {
                    item: item.clone(),
                    verbs,
                    width,
                    color: *color,
                    alpha: s.alpha,
                    round: false,
                    dash: None,
                    clip: s.clip,
                });
            }
            out
        }
        Mark::Shape {
            verbs,
            fill: f,
            stroke,
            ..
        } => {
            let mut out = Vec::new();
            if let Some((paint, a)) = f {
                out.push(fill(verbs.clone(), solid(paint)?, s.alpha * a, false));
            }
            if let Some(line) = stroke {
                out.extend(stroked(&item, verbs.clone(), line, s.alpha, s.clip)?);
            }
            out
        }
        Mark::Text {
            spec,
            origin,
            color,
            runs: text_runs,
            ..
        } => {
            if spec.pixel().is_some() {
                return Err("pixel text".into());
            }
            let owner = item_of(&item);
            let shaped = match runs.get(owner).filter(|r| r.spec == *spec) {
                Some(r) => r.shaped.clone(),
                None => shape(spec).ok_or_else(|| "unshaped text".to_string())?,
            };
            text_inks(&item, &shaped, *origin, *color, text_runs, &s)?
        }
        Mark::Image { .. } => return Err("image".into()),
    })
}

pub fn plan(
    frame: &Frame,
    runs: &BTreeMap<String, Arc<Run>>,
    pictured: &BTreeMap<String, String>,
    shape: &mut dyn FnMut(&scene::TextSpec) -> Option<Arc<Shaped>>,
) -> Vec<Ink> {
    let marks: Vec<&Drawn> = frame
        .layers
        .iter()
        .flat_map(|l| l.marks.iter().map(|m| &**m))
        .collect();
    let mut planned: Vec<Option<Planned>> = Vec::with_capacity(marks.len());
    for d in &marks {
        if d.unseen() {
            planned.push(None);
            continue;
        }
        let item = item_of(d.mark.item()).to_string();
        let inks = match pictured.get(&item) {
            Some(why) => Err(why.clone()),
            None => inks(d, runs, shape),
        };
        planned.push(Some((item, inks)));
    }
    let mut why: BTreeMap<String, String> = BTreeMap::new();
    for (item, inks) in planned.iter().flatten() {
        if let Err(w) = inks {
            why.entry(item.clone()).or_insert_with(|| w.clone());
        }
    }
    let mut out: Vec<Ink> = Vec::new();
    for (k, entry) in planned.into_iter().enumerate() {
        let Some((item, inks)) = entry else { continue };
        match (why.get(&item), inks) {
            (None, Ok(inks)) => out.extend(inks),
            (w, _) => match out.last_mut() {
                Some(Ink::Picture(p)) if p.item == item => p.marks.end = k + 1,
                _ => out.push(Ink::Picture(Picture {
                    marks: k..k + 1,
                    why: w.cloned().unwrap_or_default(),
                    item,
                })),
            },
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use deep_canvas_marks::key::ContentKey;
    use deep_canvas_marks::scene::{Layer, MarkList};
    use serde_json::json;

    fn frame(marks: Vec<Drawn>) -> Frame {
        Frame {
            size: [800.0, 600.0],
            ground: [255, 255, 255],
            layers: vec![Layer {
                id: "base".into(),
                marks: marks.into_iter().map(Arc::new).collect::<MarkList>(),
                key: ContentKey([0; 16]),
            }],
            grouped: Vec::new(),
        }
    }

    fn rect(item: &str, bounds: [f64; 4]) -> Drawn {
        Drawn {
            mark: Mark::Rect {
                item: item.into(),
                bounds,
                radius: 0.0,
                fill: Fill::Solid([10, 20, 30]),
            },
            clip: None,
            scopes: Vec::new(),
        }
    }

    #[test]
    fn an_a4_landscape_page_is_297_by_210_mm_and_3508_by_2480_px_at_300_dpi() {
        let s = Sheet::read(
            &json!({"size": "a4", "landscape": true, "margin": "10mm"}),
            "page",
        )
        .unwrap();
        assert_eq!(s.size, [297.0, 210.0]);
        assert_eq!(s.margin, 10.0);
        assert_eq!(s.pixels(), [3508, 2480]);
        let [w, h] = s.points();
        assert!(
            (w - 841.89).abs() < 0.01 && (h - 595.28).abs() < 0.01,
            "{w} {h}"
        );
        assert_eq!(s.px_per_m().round(), 11_811.0);
    }

    #[test]
    fn a_page_wider_margin_than_half_its_side_is_refused_naming_the_margin() {
        let r = Sheet::read(
            &json!({"size": [100, 50], "margin": 25}),
            "items/p/params/page",
        )
        .unwrap_err();
        assert_eq!(r.path, "items/p/params/page/margin");
    }

    #[test]
    fn a_rect_is_one_fill_path_and_an_image_beside_it_is_a_picture_of_its_own_item() {
        let image = Drawn {
            mark: Mark::Image {
                item: "photo".into(),
                asset: "a".into(),
                bounds: [100.0, 100.0, 50.0, 50.0],
                fit: deep_canvas_marks::scene::ImageFit::Fill,
                sampling: Default::default(),
                crop: None,
                opacity: 1.0,
                adjust: Default::default(),
                tile: None,
                turn: 0.0,
                grid: None,
            },
            clip: None,
            scopes: Vec::new(),
        };
        let f = frame(vec![rect("bar", [10.0, 20.0, 30.0, 40.0]), image]);
        let inks = plan(&f, &BTreeMap::new(), &BTreeMap::new(), &mut |_| None);
        assert_eq!(inks.len(), 2);
        match &inks[0] {
            Ink::Fill {
                item, verbs, color, ..
            } => {
                assert_eq!(item, "bar");
                assert_eq!(*color, [10, 20, 30]);
                assert_eq!(verbs[2], Verb::Line([40.0, 60.0]));
            }
            other => panic!("{other:?}"),
        }
        match &inks[1] {
            Ink::Picture(p) => {
                assert_eq!((p.item.as_str(), p.why.as_str()), ("photo", "image"));
                assert_eq!(p.marks, 1..2);
            }
            other => panic!("{other:?}"),
        }
    }
}
