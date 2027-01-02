use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use deep_canvas::page::is_page;
use deep_canvas::schedule::{Scheduler, Session as DocSession};
use deep_canvas_export::printed::{
    self as plan, Ink, Sheet, MITER_LIMIT, MM_PER_INCH, PT_PER_INCH,
};
use deep_canvas_marks::data::geo::is_regions;
use deep_canvas_marks::modules::Drawing;
use deep_canvas_marks::path::Verb;
use deep_canvas_marks::scene::{Frame, ImageFit, Layer, Mark, MarkList, Scope};
use deep_canvas_scene3d::{vector, views};
use serde_json::{json, Value};

use super::{temp_of, Job};
use crate::frames::Painted;
use crate::hub::Hub;
use crate::over3d::Class;

mod pdf;
mod png;
mod series;
mod svg;

const FORMATS: [&str; 3] = ["pdf", "svg", "png"];
const SHAPE_SLACK: f64 = 0.005;
const DPI_SLACK: f64 = 0.05;
const EDGE_PX: f64 = 2.0;
const PNG_DPI_STEP: f64 = MM_PER_INCH / 1000.0;

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Laid {
    Fill {
        item: String,
        verbs: Vec<Verb>,
        color: [u8; 3],
        alpha: f64,
        even_odd: bool,
        touches: bool,
        clip: Option<[f64; 4]>,
    },
    Stroke {
        item: String,
        verbs: Vec<Verb>,
        width: f64,
        color: [u8; 3],
        alpha: f64,
        round: bool,
        dash: Option<f64>,
        clip: Option<[f64; 4]>,
    },
    Image {
        item: String,
        rgba: Vec<u8>,
        pixels: [u32; 2],
        rect: [f64; 4],
        clip: Option<[f64; 4]>,
    },
}

impl Laid {
    fn item(&self) -> &str {
        match self {
            Laid::Fill { item, .. } | Laid::Stroke { item, .. } | Laid::Image { item, .. } => item,
        }
    }

    fn shows(&self, [w, h]: [f64; 2]) -> bool {
        let (clip, around) = match self {
            Laid::Fill { clip, verbs, .. } => (clip, bounds_of(verbs, 0.0)),
            Laid::Stroke {
                clip, verbs, width, ..
            } => (clip, bounds_of(verbs, width * MITER_LIMIT / 2.0)),
            Laid::Image { clip, rect, .. } => (clip, *rect),
        };
        let seen = clip.map_or(around, |c| meet(Some(around), c).unwrap_or(c));
        let [_, _, sw, sh] = meet(Some(seen), [0.0, 0.0, w, h]).unwrap_or(seen);
        sw > 0.0 && sh > 0.0
    }

    fn clip_mut(&mut self) -> &mut Option<[f64; 4]> {
        match self {
            Laid::Fill { clip, .. } | Laid::Stroke { clip, .. } | Laid::Image { clip, .. } => clip,
        }
    }
}

fn bounds_of(verbs: &[Verb], grow: f64) -> [f64; 4] {
    let (mut lo, mut hi) = ([f64::INFINITY; 2], [f64::NEG_INFINITY; 2]);
    let mut reach = |p: [f64; 2]| {
        lo = [lo[0].min(p[0]), lo[1].min(p[1])];
        hi = [hi[0].max(p[0]), hi[1].max(p[1])];
    };
    for v in verbs {
        match *v {
            Verb::Move(p) | Verb::Line(p) => reach(p),
            Verb::Quad(a, p) => [a, p].into_iter().for_each(&mut reach),
            Verb::Cubic(a, b, p) => [a, b, p].into_iter().for_each(&mut reach),
            Verb::Close => {}
        }
    }
    let [w, h] = [hi[0] - lo[0], hi[1] - lo[1]];
    [lo[0] - grow, lo[1] - grow, w + 2.0 * grow, h + 2.0 * grow]
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Page {
    pub size: [f64; 2],
    pub laid: Vec<Laid>,
}

pub(crate) fn planted() -> Option<String> {
    cfg!(debug_assertions)
        .then(|| std::env::var("DEEP_1372_PLANT").ok())
        .flatten()
}

fn plants(name: &str) -> bool {
    planted().is_some_and(|p| p == name)
}

fn format_of(page: &Value) -> Result<&'static str, Value> {
    let named = page.get("format").and_then(Value::as_str).unwrap_or("pdf");
    FORMATS.into_iter().find(|f| *f == named).ok_or_else(|| {
        json!({"code": "bad_target", "path": "target/page/format", "format": page["format"],
            "why": "a page's format is pdf, svg or png"})
    })
}

fn page_frame(doc: &Value) -> Result<(String, Sheet), Value> {
    let items = doc.get("items").and_then(Value::as_object);
    let paged: Vec<&String> = items
        .into_iter()
        .flatten()
        .filter(|(_, i)| is_page(i))
        .map(|(id, _)| id)
        .collect();
    let [id] = paged[..] else {
        return Err(json!({"code": "no_page", "frames": paged,
            "why": "a page export prints the one frame whose params hold page {size, landscape, margin, dpi}"}));
    };
    let path = format!("items/{id}/params/page");
    let sheet = Sheet::read(&doc["items"][id]["params"]["page"], &path)
        .map_err(|r| json!({"code": r.code, "path": r.path, "why": r.why}))?;
    Ok((id.clone(), sheet))
}

struct Place {
    origin: [f64; 2],
    u_per_mm: f64,
}

impl Place {
    fn on(id: &str, [x, y, w, h]: [f64; 4], sheet: &Sheet) -> Result<Place, Value> {
        let k = [w / sheet.size[0], h / sheet.size[1]];
        let shaped = k[0] > 0.0 && (k[1] / k[0] - 1.0).abs() <= SHAPE_SLACK;
        if !shaped {
            return Err(
                json!({"code": "page_shape", "item": id, "box": [x, y, w, h], "size_mm": sheet.size,
                "why": format!("{id}'s box is {w} × {h} u, not the shape of its {} × {} mm sheet", sheet.size[0], sheet.size[1])}),
            );
        }
        Ok(Place {
            origin: [x, y],
            u_per_mm: k[0],
        })
    }

    fn mm(&self, u: f64) -> f64 {
        u / self.u_per_mm
    }

    fn dpi(&self) -> f64 {
        self.u_per_mm * MM_PER_INCH
    }

    fn p(&self, [x, y]: [f64; 2]) -> [f64; 2] {
        [self.mm(x - self.origin[0]), self.mm(y - self.origin[1])]
    }

    fn rect(&self, [x, y, w, h]: [f64; 4]) -> [f64; 4] {
        let [a, b] = self.p([x, y]);
        [a, b, self.mm(w), self.mm(h)]
    }

    fn verbs(&self, verbs: &[Verb]) -> Vec<Verb> {
        verbs
            .iter()
            .map(|v| match *v {
                Verb::Move(a) => Verb::Move(self.p(a)),
                Verb::Line(a) => Verb::Line(self.p(a)),
                Verb::Quad(c, a) => Verb::Quad(self.p(c), self.p(a)),
                Verb::Cubic(b, c, a) => Verb::Cubic(self.p(b), self.p(c), self.p(a)),
                Verb::Close => Verb::Close,
            })
            .collect()
    }
}

fn meet(a: Option<[f64; 4]>, b: [f64; 4]) -> Option<[f64; 4]> {
    let Some([x, y, w, h]) = a else {
        return Some(b);
    };
    let x0 = x.max(b[0]);
    let y0 = y.max(b[1]);
    let x1 = (x + w).min(b[0] + b[2]);
    let y1 = (y + h).min(b[1] + b[3]);
    Some([x0, y0, (x1 - x0).max(0.0), (y1 - y0).max(0.0)])
}

fn laid_of(ink: Ink, place: &Place) -> Option<Laid> {
    Some(match ink {
        Ink::Fill {
            item,
            verbs,
            color,
            alpha,
            even_odd,
            clip,
        } => Laid::Fill {
            item: plan::item_of(&item).to_string(),
            verbs: place.verbs(&verbs),
            color,
            alpha,
            even_odd,
            touches: false,
            clip: clip.map(|c| place.rect(c)),
        },
        Ink::Stroke {
            item,
            verbs,
            width,
            color,
            alpha,
            round,
            dash,
            clip,
        } => Laid::Stroke {
            item: plan::item_of(&item).to_string(),
            verbs: place.verbs(&verbs),
            width: place.mm(width),
            color,
            alpha,
            round,
            dash: dash.map(|d| place.mm(d)),
            clip: clip.map(|c| place.rect(c)),
        },
        Ink::Picture(_) => return None,
    })
}

fn frame_rect(frame: &Frame, doc: &Value, id: &str) -> [f64; 4] {
    let clipped = frame
        .layers
        .iter()
        .flat_map(|l| l.marks.iter())
        .find_map(|d| {
            d.scopes.iter().find_map(|s| match s {
                Scope::Clip { item, rect, .. } if item == id => Some(*rect),
                _ => None,
            })
        });
    clipped.unwrap_or_else(|| {
        let item = &doc["items"][id];
        let pos = |k: usize| {
            item.pointer(&format!("/at/pos/{k}"))
                .and_then(Value::as_f64)
        };
        let b = |k: usize| {
            item.pointer(&format!("/params/box/{k}"))
                .and_then(Value::as_f64)
        };
        [
            pos(0).unwrap_or(0.0) + b(0).unwrap_or(0.0),
            pos(1).unwrap_or(0.0) + b(1).unwrap_or(0.0),
            b(2).unwrap_or(0.0),
            b(3).unwrap_or(0.0),
        ]
    })
}

fn kept(frame: &Frame, keep: &dyn Fn(usize) -> bool) -> Frame {
    let mut at = 0;
    let mut layers = Vec::with_capacity(frame.layers.len());
    for l in &frame.layers {
        let mut marks = Vec::new();
        for m in l.marks.iter() {
            if keep(at) {
                marks.push(m.clone());
            }
            at += 1;
        }
        layers.push(Layer {
            id: l.id.clone(),
            marks: marks.into_iter().collect::<MarkList>(),
            key: l.key,
        });
    }
    Frame {
        size: frame.size,
        ground: frame.ground,
        layers,
        grouped: Vec::new(),
    }
}

pub(super) fn cut(painted: &Painted, keep: &dyn Fn(usize) -> bool) -> Painted {
    let drawing = painted.drawing.as_ref().map(|d| {
        Arc::new(Drawing {
            frame: kept(&d.frame, keep),
            runs: d.runs.clone(),
            animated: d.animated.clone(),
            built: 0,
            damage: Vec::new(),
            basis: None,
        })
    });
    Painted {
        drawing,
        boxes: Vec::new(),
        status: None,
        size: painted.size,
        camera: painted.camera,
        evaluated: painted.evaluated.clone(),
        noise: painted.noise.clone(),
    }
}

pub(super) fn changed(
    end: &[u8],
    start: &[u8],
    size: [u32; 2],
    around: Option<&[[f64; 4]]>,
) -> Option<([u32; 4], Vec<u8>)> {
    let (w, h) = (size[0] as usize, size[1] as usize);
    let differs = |i: usize| end[i * 4..i * 4 + 4] != start[i * 4..i * 4 + 4];
    let near = |i: usize| {
        let (x, y) = (i % w, i / w);
        (y.saturating_sub(1)..(y + 2).min(h))
            .flat_map(move |v| (x.saturating_sub(1)..(x + 2).min(w)).map(move |u| v * w + u))
    };
    let block = |i: usize| near(i).all(differs);
    let within = |i: usize, [x0, y0, x1, y1]: [f64; 4]| {
        let (x, y) = ((i % w) as f64 + 0.5, (i / w) as f64 + 0.5);
        x > x0 - EDGE_PX && x < x1 + EDGE_PX && y > y0 - EDGE_PX && y < y1 + EDGE_PX
    };
    let own = |i: usize| {
        around.is_none_or(|boxes| boxes.iter().any(|b| within(i, *b)) || near(i).any(block))
    };
    let kept: Vec<bool> = (0..w * h).map(|i| differs(i) && own(i)).collect();
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0, 0);
    for y in 0..h {
        for x in 0..w {
            if kept[y * w + x] {
                x0 = x0.min(x);
                y0 = y0.min(y);
                x1 = x1.max(x + 1);
                y1 = y1.max(y + 1);
            }
        }
    }
    if x1 <= x0 {
        return None;
    }
    let mut out = Vec::with_capacity((x1 - x0) * (y1 - y0) * 4);
    for y in y0..y1 {
        for x in x0..x1 {
            let i = (y * w + x) * 4;
            if kept[y * w + x] {
                out.extend([end[i], end[i + 1], end[i + 2], 255]);
            } else {
                out.extend([0, 0, 0, 0]);
            }
        }
    }
    Some((
        [x0 as u32, y0 as u32, (x1 - x0) as u32, (y1 - y0) as u32],
        out,
    ))
}

struct Printed {
    page: Page,
    pictures: Vec<Value>,
    paths: usize,
    items: Vec<String>,
}

struct Shot<'s, 'a> {
    sched: &'s Scheduler<'a>,
    session: &'s DocSession,
    t: i64,
    painted: &'s Painted,
}

struct Laying<'p> {
    place: Place,
    sheet: &'p Sheet,
    laid: Vec<Laid>,
    pictures: Vec<Value>,
}

impl Laying<'_> {
    fn on_sheet(&self, [x, y, w, h]: [f64; 4]) -> bool {
        x < self.sheet.size[0] && y < self.sheet.size[1] && x + w > 0.0 && y + h > 0.0
    }

    fn picture(
        &mut self,
        (item, why): (&str, &str),
        (end, start): (&[u8], &[u8]),
        (px, size): ([u16; 2], [f64; 2]),
        around: Option<&[[f64; 4]]>,
    ) -> Result<(), Value> {
        let k = [0, 1].map(|i| size[i] / f64::from(px[i]));
        let Some((r, rgba)) = changed(end, start, px.map(u32::from), around) else {
            return Ok(());
        };
        let [x, y, w, h] = r.map(f64::from);
        let rect = self.place.rect([x * k[0], y * k[1], w * k[0], h * k[1]]);
        if !self.on_sheet(rect) {
            return Ok(());
        }
        let dpi = self.place.dpi() / k[0].max(k[1]);
        if short(dpi, self.sheet.dpi) {
            return Err(below(item, dpi, self.sheet.dpi));
        }
        let pixels = [r[2], r[3]];
        self.pictures
            .push(json!({"item": item, "why": why, "dpi": dpi, "pixels": pixels, "rect_mm": rect}));
        self.laid.push(Laid::Image {
            item: item.to_string(),
            rgba,
            pixels,
            rect,
            clip: None,
        });
        Ok(())
    }
}

fn short(dpi: f64, floor: u16) -> bool {
    dpi + DPI_SLACK < f64::from(floor) && !plants("inset_dpi_unchecked") && !plants("writer_in_px")
}

fn hidden(doc: &Value, ids: &[String]) -> Value {
    let mut out = doc.clone();
    if let Some(items) = out.get_mut("items").and_then(Value::as_object_mut) {
        for id in ids {
            if items[id]["kind"] == views::KIND {
                items.remove(id);
            } else {
                items[id]["visible"] = json!(false);
            }
        }
    }
    out
}

fn three_d(doc: &Value) -> Vec<String> {
    let items = doc.get("items").and_then(Value::as_object);
    let drawn = |(id, item): &(&String, &Value)| {
        item["kind"] == views::KIND
            || deep_canvas_scene3d::scene::has_3d(&json!({"items": {id.as_str(): item}}))
    };
    items
        .into_iter()
        .flatten()
        .filter(drawn)
        .map(|(id, _)| id.clone())
        .collect()
}

fn below(item: &str, dpi: f64, floor: u16) -> Value {
    json!({"code": "art_below_dpi", "item": item, "dpi": dpi, "floor": floor,
        "why": format!("{item} prints at {dpi:.1} dpi, under the page's {floor}")})
}

fn sheet_path([w, h]: [f64; 2]) -> Vec<Verb> {
    vec![
        Verb::Move([0.0, 0.0]),
        Verb::Line([w, 0.0]),
        Verb::Line([w, h]),
        Verb::Line([0.0, h]),
        Verb::Close,
    ]
}

impl Hub<'_> {
    fn print_cut(
        &mut self,
        shot: &Shot<'_, '_>,
        doc: &Value,
        keep: Option<usize>,
        px: [u16; 2],
    ) -> Result<Vec<u8>, Value> {
        let &Shot { t, painted, .. } = shot;
        let cut = cut(painted, &|k| keep.is_some_and(|most| k < most));
        let caption = self.renderer.caption.take();
        let drawn = if keep.is_none() {
            self.rgba3d(doc, (t, false), &cut, Some(px), Class::Export)
                .map(|(rgba, _)| rgba)
        } else {
            let sides = crate::film::program_of(shot.sched, shot.session)
                .and_then(|p| crate::film::sides(&p, doc, t, false));
            match sides {
                Some(sides) => self
                    .film_rgba(&cut, Some(px), &sides, doc, (true, Some(t)))
                    .map(|(rgba, _, _)| rgba),
                None => self
                    .canonical_rgba(&cut, doc, Some(px), true)
                    .map(|(rgba, _, _)| rgba),
            }
        };
        self.renderer.caption = caption;
        drawn.map_err(unfit)
    }

    fn lay_view(
        &mut self,
        shot: &Shot<'_, '_>,
        doc: &Value,
        page: &str,
        laying: &mut Laying<'_>,
    ) -> Result<(), Value> {
        let solids = three_d(doc);
        if solids.is_empty() {
            return Ok(());
        }
        let size = shot.painted.size.map(f64::from);
        let px = crate::snapshot::px(shot.painted.size);
        let bare = self.print_cut(shot, &hidden(doc, &solids), None, px)?;
        let sky = [bare[0], bare[1], bare[2]];
        if let Some(Laid::Fill { color, .. }) = laying.laid.first_mut() {
            *color = sky;
        }
        if bare.as_chunks::<4>().0.iter().any(|p| p[..3] != sky) {
            let lit = doc["items"].as_object().into_iter().flatten();
            let named = lit.clone().find(|(_, i)| i["kind"] == "sky@1");
            let item = named.map_or(page, |(id, _)| id.as_str());
            let none = vec![0; bare.len()];
            laying.picture((item, "background"), (&bare, &none), (px, size), None)?;
        }
        let scene = self.scene3d_at(doc, shot.t, px).map_err(unfit)?;
        let wrong = planted().and_then(|p| vector::Wrong::named(&p));
        let v = vector::vectors(&scene, wrong);
        let k = [0, 1].map(|i| size[i] / f64::from(px[i]));
        let mut drawn: BTreeSet<String> = BTreeSet::new();
        for d in &v.drawn {
            let at = |p: [f64; 2]| laying.place.p([p[0] * k[0], p[1] * k[1]]);
            let laid = match d {
                vector::Drawn::Face(f) => {
                    let mut verbs: Vec<Verb> =
                        f.points.iter().map(|p| Verb::Line(at(*p))).collect();
                    verbs[0] = Verb::Move(at(f.points[0]));
                    verbs.push(Verb::Close);
                    Laid::Fill {
                        item: plan::item_of(&f.item).to_string(),
                        verbs,
                        color: f.color,
                        alpha: 1.0,
                        even_odd: false,
                        touches: true,
                        clip: None,
                    }
                }
                vector::Drawn::Piece(p) => Laid::Stroke {
                    item: plan::item_of(&p.item).to_string(),
                    verbs: vec![Verb::Move(at(p.ends[0])), Verb::Line(at(p.ends[1]))],
                    width: laying.place.mm(p.width * k[0]),
                    color: p.color,
                    alpha: 1.0,
                    round: true,
                    dash: None,
                    clip: None,
                },
            };
            drawn.insert(laid.item().to_string());
            laying.laid.push(laid);
        }
        let whys: BTreeMap<&str, &str> = v
            .pictured
            .iter()
            .map(|(id, why)| (plan::item_of(id), why.as_str()))
            .collect();
        let mut pictured: Vec<String> = solids
            .into_iter()
            .filter(|id| whys.contains_key(id.as_str()) || !drawn.contains(id))
            .collect();
        pictured.sort_by_key(|id| doc["items"][id]["kind"] == views::KIND);
        if pictured.is_empty() {
            return Ok(());
        }
        let boxes: Vec<[f64; 4]> = v.around.values().copied().flatten().collect();
        let mut before = self.print_cut(shot, &hidden(doc, &pictured), None, px)?;
        for (n, id) in pictured.iter().enumerate() {
            let after = self.print_cut(shot, &hidden(doc, &pictured[n + 1..]), None, px)?;
            let why = whys.get(id.as_str()).copied().unwrap_or("3D view");
            let own = v.around.iter().filter(|(k, _)| plan::item_of(k) == id);
            let own: Option<Vec<[f64; 4]>> = own.map(|(_, b)| *b).collect();
            let around = own.filter(|o| !o.is_empty()).map(|_| boxes.as_slice());
            laying.picture((id, why), (&after, &before), (px, size), around)?;
            before = after;
        }
        Ok(())
    }

    fn art_at_size(&self, frame: &Frame, place: &Place, floor: u16) -> Result<(), Value> {
        for d in frame.layers.iter().flat_map(|l| l.marks.iter()) {
            let Mark::Image {
                item,
                asset,
                bounds,
                fit,
                crop,
                grid: None,
                ..
            } = &d.mark
            else {
                continue;
            };
            let size = crate::evidence::read(&self.scenario.evidence, asset).and_then(|bytes| {
                image::ImageReader::new(std::io::Cursor::new(bytes))
                    .with_guessed_format()
                    .ok()?
                    .into_dimensions()
                    .ok()
            });
            let Some((w, h)) = size else { continue };
            let native = crop.map_or([f64::from(w), f64::from(h)], |[_, _, w, h]| [w, h]);
            let k = [bounds[2] / native[0], bounds[3] / native[1]];
            let u_per_px = match fit {
                ImageFit::Contain => k[0].min(k[1]),
                ImageFit::Cover | ImageFit::Fill => k[0].max(k[1]),
                ImageFit::None => 1.0,
            };
            let dpi = place.dpi() / u_per_px;
            if short(dpi, floor) {
                return Err(below(plan::item_of(item), dpi, floor));
            }
        }
        Ok(())
    }

    fn printed_page(
        &mut self,
        sched: &mut Scheduler<'_>,
        session: &mut DocSession,
        (doc, t): (&Value, i64),
        (page, sheet, format): (&str, &Sheet, &str),
    ) -> Result<Printed, Value> {
        let painted = self
            .export_evaluated(sched, session, doc, (t, false))
            .map_err(unfit)?;
        let shot = Shot {
            sched,
            session,
            t,
            painted: &painted,
        };
        let shown = crate::played::at(doc, t);
        let shown = shown.as_ref();
        let drawing = painted
            .drawing
            .clone()
            .ok_or_else(|| json!({"code": "no_drawing"}))?;
        let frame = &drawing.frame;
        let mut place = Place::on(page, frame_rect(frame, shown, page), sheet)?;
        if plants("writer_in_px") {
            let per_inch = match format {
                "png" => f64::from(sheet.dpi),
                _ => PT_PER_INCH,
            };
            place.u_per_mm = per_inch / MM_PER_INCH;
        }
        self.art_at_size(frame, &place, sheet.dpi)?;
        let ground = self.look.ground_of(shown);
        let mut laying = Laying {
            place,
            sheet,
            laid: vec![Laid::Fill {
                item: page.to_string(),
                verbs: sheet_path(sheet.size),
                color: ground,
                alpha: 1.0,
                even_odd: false,
                touches: false,
                clip: None,
            }],
            pictures: Vec::new(),
        };
        if let Some(paper) = self.paper_on(shown, frame.size).map_err(unfit)? {
            let paper = Frame {
                layers: vec![paper],
                ..kept(frame, &|_| false)
            };
            for ink in plan::plan(&paper, &BTreeMap::new(), &BTreeMap::new(), &mut |_| None) {
                let mut laid = laid_of(ink, &laying.place);
                if let Some(Laid::Fill { item, .. } | Laid::Stroke { item, .. }) = &mut laid {
                    *item = page.to_string();
                }
                laying.laid.extend(laid);
            }
        }
        self.lay_view(&shot, shown, page, &mut laying)?;
        let noisy: BTreeMap<String, String> = shown["items"]
            .as_object()
            .into_iter()
            .flatten()
            .filter(|(_, item)| item.pointer("/params/paint/fill/noise").is_some())
            .map(|(id, _)| (id.clone(), "noise fill".to_string()))
            .collect();
        let mut shaper: Option<deep_text::Shaper> = None;
        let mut shape = |spec: &deep_canvas_marks::scene::TextSpec| {
            let s = spec.shaper_spec()?;
            Some(shaper.get_or_insert_with(deep_text::Shaper::new).shape(&s))
        };
        let inks = plan::plan(frame, &drawing.runs, &noisy, &mut shape);
        let px_per_u = f64::from(sheet.dpi) / laying.place.dpi();
        let px = frame
            .size
            .map(|s| (s * px_per_u - 1e-6).ceil().clamp(1.0, 65_535.0) as u16);
        let mut last: Option<(usize, Vec<u8>)> = None;
        for ink in inks {
            let Ink::Picture(pic) = ink else {
                let mut laid = laid_of(ink, &laying.place);
                if let Some(Laid::Fill {
                    item,
                    alpha,
                    touches,
                    ..
                }) = &mut laid
                {
                    *touches = *alpha >= 1.0 && is_regions(&shown["items"][item.as_str()]);
                }
                laying.laid.extend(laid);
                continue;
            };
            let start = match last.take().filter(|(k, _)| *k == pic.marks.start) {
                Some((_, image)) => image,
                None => self.print_cut(&shot, shown, Some(pic.marks.start), px)?,
            };
            let end = self.print_cut(&shot, shown, Some(pic.marks.end), px)?;
            let of = (&*pic.item, &*pic.why);
            laying.picture(of, (&end, &start), (px, frame.size), None)?;
            last = Some((pic.marks.end, end));
        }
        let Laying {
            mut laid,
            mut pictures,
            ..
        } = laying;
        let margin = sheet.margin;
        let area = [
            margin,
            margin,
            sheet.size[0] - 2.0 * margin,
            sheet.size[1] - 2.0 * margin,
        ];
        if margin > 0.0 {
            for l in laid.iter_mut().filter(|l| l.item() != page) {
                let c = l.clip_mut();
                *c = meet(*c, area);
            }
        }
        laid.retain(|l| l.shows(sheet.size));
        if plants("flattens_page") {
            let pixels = sheet.pixels();
            let whole = Page {
                size: sheet.size,
                laid,
            };
            let rgba = png::raster(&whole, pixels);
            pictures = vec![json!({"item": page, "dpi": sheet.dpi})];
            laid = vec![Laid::Image {
                item: page.to_string(),
                rgba,
                pixels,
                rect: [0.0, 0.0, sheet.size[0], sheet.size[1]],
                clip: None,
            }];
        }
        let paths = laid
            .iter()
            .filter(|l| !matches!(l, Laid::Image { .. }))
            .map(|l| l.item().to_string())
            .collect::<Vec<_>>();
        let items: BTreeSet<String> = paths.iter().cloned().collect();
        Ok(Printed {
            page: Page {
                size: sheet.size,
                laid,
            },
            pictures,
            paths: paths.len(),
            items: items.into_iter().collect(),
        })
    }

    pub(super) fn export_printed(
        &mut self,
        job: &Job,
        page: &Value,
        doc: &Value,
    ) -> Result<Value, Value> {
        let started = Instant::now();
        let format = format_of(page)?;
        let (frame_id, sheet) = page_frame(doc)?;
        let rows = match &job.series {
            Value::Null => vec![series::Row::still(match &job.range {
                super::Span::Still(at) => self
                    .resolve_time(&job.doc, at)
                    .map_err(|code| json!({"code": code}))?,
                super::Span::Marker(id) => self.marker_at(job, doc, id)?,
                _ => 0,
            })],
            asked => self.series_rows(asked, doc)?,
        };
        let out = PathBuf::from(&job.out);
        let unwritable = |_| json!({"code": "export_unwritable"});
        if !job.series.is_null() {
            std::fs::create_dir_all(&out).map_err(unwritable)?;
        }
        let mut sched = Scheduler::new(&self.startup.sealed, self.options());
        let mut pages: Vec<Value> = Vec::with_capacity(rows.len());
        for (k, row) in rows.iter().enumerate() {
            let file = match job.series {
                Value::Null => out.clone(),
                _ => out.join(format!("page-{}.{format}", k + 1)),
            };
            let written = self
                .print_row(&mut sched, (doc, row), (&frame_id, &sheet, format), &file)
                .map_err(|mut why| {
                    if plants("writes_failed_page") {
                        let _ = std::fs::write(&file, b"");
                    }
                    why["page"] = json!(k + 1);
                    why["written"] = json!(k);
                    why
                })?;
            let mut listed = json!({"page": k + 1, "row": row.key,
                "file": file.file_name().map(|f| f.to_string_lossy().into_owned())});
            for (key, value) in written {
                listed[key] = value;
            }
            pages.push(listed);
        }
        Ok(
            json!({"target": "page", "format": format, "frame": frame_id,
            "size_mm": sheet.size, "margin_mm": sheet.margin, "dpi": sheet.dpi,
            "points": sheet.points(), "pixels": sheet.pixels(), "pages": pages,
            "timing": {"wall": started.elapsed().as_secs_f64()}}),
        )
    }

    fn print_row(
        &mut self,
        sched: &mut Scheduler<'_>,
        (doc, row): (&Value, &series::Row),
        (page, sheet, format): (&str, &Sheet, &str),
        file: &Path,
    ) -> Result<serde_json::Map<String, Value>, Value> {
        let unwritable = |_| json!({"code": "export_unwritable"});
        let mut shown = row.applied(doc, self.startup.sealed.kinds_ref())?;
        if let Some(items) = shown.get_mut("items").and_then(Value::as_object_mut) {
            deep_canvas::page::lower(items);
        }
        self.inline_tables(&mut shown)
            .map_err(|r| json!({"code": r.code, "path": r.path}))?;
        if let Some(issue) = self.inline_vectors(&mut shown).first() {
            return Err(
                json!({"code": issue.code, "path": issue.path, "issues": [issue.to_json()]}),
            );
        }
        let _ = self.column_view(&mut shown, row.t);
        let mut session: DocSession = self.new_session(&shown);
        session.load(sched, &shown);
        let p = self.printed_page(sched, &mut session, (&shown, row.t), (page, sheet, format))?;
        let bytes = match format {
            "pdf" => pdf::write(&p.page, sheet.margin),
            "svg" => svg::write(&p.page).map(String::into_bytes),
            _ => {
                let pixels = sheet.pixels();
                png::encode(&png::raster(&p.page, pixels), pixels, sheet.dpi)
            }
        }
        .map_err(|why| json!({"code": "export_unwritable", "why": why}))?;
        let temp = temp_of(file);
        std::fs::write(&temp, &bytes).map_err(unwritable)?;
        let checked = match planted() {
            Some(_) => Ok(Value::Null),
            None => print_fidelity(format, &temp, sheet, &p),
        };
        let fidelity = checked.inspect_err(|_| {
            let _ = std::fs::remove_file(&temp);
        })?;
        std::fs::rename(&temp, file).map_err(unwritable)?;
        let images = match plants("receipt_omits_image") {
            true => Vec::new(),
            false => p.pictures,
        };
        let listed = json!({"bytes": bytes.len(), "paths": p.paths, "items": p.items,
            "images": images, "fidelity": fidelity, "elements": series::elements(&shown, page)});
        Ok(match listed {
            Value::Object(o) => o,
            _ => serde_json::Map::new(),
        })
    }
}

fn unfit(u: crate::snapshot::Unfit) -> Value {
    json!({"code": u.code, "path": u.path})
}

fn print_fidelity(format: &str, file: &Path, sheet: &Sheet, p: &Printed) -> Result<Value, Value> {
    let bytes = std::fs::read(file).map_err(|_| json!({"code": "export_unwritable"}))?;
    let fail =
        |why: String| json!({"code": "export.fidelity", "reader": "dieline_reader", "why": why});
    let read = match format {
        "pdf" => deep_dieline_reader::page_of_pdf(&bytes),
        "svg" => deep_dieline_reader::page_of_svg(&String::from_utf8_lossy(&bytes)),
        _ => deep_dieline_reader::page_of_png(&bytes),
    }
    .map_err(fail)?;
    let within = match format {
        "png" => MM_PER_INCH / f64::from(sheet.dpi),
        _ => 0.01,
    };
    if (0..2).any(|k| (read.size[k] - sheet.size[k]).abs() > within) {
        return Err(fail(format!(
            "the page reads {:?} mm, and was laid {:?} mm",
            read.size, sheet.size
        )));
    }
    if format == "png" {
        let laid = f64::from(sheet.dpi);
        if read.dpi.is_none_or(|d| (d - laid).abs() > PNG_DPI_STEP) {
            return Err(fail(format!(
                "the png reads {:?} dpi, and was laid at {laid}",
                read.dpi
            )));
        }
        return Ok(
            json!({"check": "export.fidelity", "reader": "dieline_reader", "size_mm": read.size, "dpi": read.dpi}),
        );
    }
    let items: BTreeSet<&str> = read.paths.iter().map(|(i, _)| i.as_str()).collect();
    let lost: Vec<&String> = p
        .items
        .iter()
        .filter(|i| !items.contains(i.as_str()))
        .collect();
    if !lost.is_empty() || items.len() != p.items.len() {
        return Err(fail(format!("the page reads no path of {lost:?}")));
    }
    let images: Vec<&str> = read.images.iter().map(|i| i.item.as_str()).collect();
    let listed: Vec<&str> = p
        .pictures
        .iter()
        .filter_map(|i| i["item"].as_str())
        .collect();
    if images != listed {
        return Err(fail(format!(
            "the page reads the images {images:?}, and its receipt lists {listed:?}"
        )));
    }
    let coarse = read
        .images
        .iter()
        .find(|i| i.dpi + 0.5 < f64::from(sheet.dpi));
    if let Some(i) = coarse {
        return Err(below(&i.item, i.dpi, sheet.dpi));
    }
    Ok(
        json!({"check": "export.fidelity", "reader": "dieline_reader", "size_mm": read.size,
        "paths": read.paths.len(), "images": read.images.len()}),
    )
}
