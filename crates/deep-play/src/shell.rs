use std::collections::BTreeMap;

use deep_canvas::registry::Sealed;
use deep_canvas::show::{stamp, Writer, WriterKind};
use deep_canvas_marks::look::{self, Look};
use deep_canvas_marks::scene::{Fill, Mark, Record, Rgb};
use deep_canvas_marks::select;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;
use deep_logic::shell::run::Screens;
use deep_marks_raster::{Affine, Renderer, Source};
use serde_json::{json, Value};

pub struct Painter<'s, S> {
    renderer: Renderer,
    look: Look,
    evidence: S,
    sealed: &'s Sealed,
}

pub struct Picture {
    pub rgba: Vec<u8>,
    pub size: [u16; 2],
}

fn refused(what: String) -> Value {
    json!({"ok": false, "code": "not_drawn", "what": what})
}

pub fn clean_look() -> Look {
    let def = look::shipped("clean").expect("the clean look ships");
    let bundled: Vec<&str> = deep_text::FACES.iter().map(|f| f.file).collect();
    look::resolve(&def, &bundled).expect("the clean look resolves")
}

fn lowered(sealed: &Sealed, doc: &Value) -> Value {
    let mut doc = doc.clone();
    let items = doc.get_mut("items").and_then(Value::as_object_mut);
    for item in items.into_iter().flat_map(|m| m.values_mut()) {
        let kind = item["kind"].as_str().unwrap_or("").to_string();
        if let (Some(core), Some(draw)) = (sealed.draws_as(&kind), sealed.draw_of(&kind)) {
            item["params"] = draw(&item["params"]);
            item["kind"] = json!(core);
        }
    }
    doc
}

pub fn stamped(doc: &Value) -> Result<Value, Value> {
    if doc.get("layers").is_some() {
        return Ok(doc.clone());
    }
    let writer = Writer {
        kind: WriterKind::Agent,
        id: "shell".into(),
    };
    let title = doc
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("shell screen")
        .to_string();
    stamp(doc.clone(), "doc-shell", &writer, &title)
        .map_err(|issues| json!({"ok": false, "code": "bad_doc", "what": format!("a screen's document can't be stamped: {issues:?}")}))
}

const UNDER_VEIL: f64 = 0.85;

pub fn veiled(rgba: &mut [u8], ground: Rgb, veil: f64) {
    let a = veil.clamp(0.0, 1.0);
    for p in rgba.as_chunks_mut::<4>().0 {
        for c in 0..3 {
            p[c] = (f64::from(p[c]) * (1.0 - a) + f64::from(ground[c]) * a).round() as u8;
        }
    }
}

impl<'s, S: Source> Painter<'s, S> {
    pub fn new(sealed: &'s Sealed, look: Look, evidence: S) -> Painter<'s, S> {
        Painter {
            renderer: Renderer::new(),
            look,
            evidence,
            sealed,
        }
    }

    fn drawn(
        &mut self,
        doc: &Value,
        size: [f64; 2],
    ) -> Result<(deep_marks_raster::Drawn, f64, [f64; 2]), Value> {
        let stamped = stamped(&lowered(self.sealed, doc))?;
        let map = stamped
            .as_object()
            .ok_or_else(|| refused("a screen's document is an object".into()))?;
        let program = Program::compile(map)
            .map_err(|r| json!({"ok": false, "code": r.code, "what": format!("a screen's document doesn't compile: {}", r.path), "path": r.path}))?;
        let mut state = program.state();
        program.evaluate(0, Validity::Full, &mut state);
        let shown = deep_canvas_motion::eval::shown_doc(map, &program, &state);
        let map = shown.as_object().unwrap_or(map);
        let drawn = self
            .renderer
            .prepare(map, 0, &self.look, &Record::default(), &self.evidence)
            .map_err(|u| json!({"ok": false, "code": u.code, "what": format!("a screen's document doesn't draw: {}", u.path), "path": u.path}))?;
        let [dw, dh] = drawn.frame.size;
        let s = (size[0] / dw).min(size[1] / dh);
        let offset = [(size[0] - dw * s) / 2.0, (size[1] - dh * s) / 2.0];
        Ok((drawn, s, offset))
    }

    pub fn boxes(
        &mut self,
        doc: &Value,
        size: [f64; 2],
    ) -> Result<BTreeMap<String, [f64; 4]>, Value> {
        let (drawn, s, o) = self.drawn(doc, size)?;
        let texts = select::texts(&drawn.frame, &mut deep_text::Shaper::new());
        let px = |b: [f64; 4]| [o[0] + b[0] * s, o[1] + b[1] * s, b[2] * s, b[3] * s];
        Ok(drawn
            .boxes()
            .into_iter()
            .map(|(id, b)| {
                let b = match texts.iter().find(|t| t.item == id) {
                    Some(t) => {
                        let r = t.rect;
                        let (x0, y0) = (b[0].min(r[0]), b[1].min(r[1]));
                        let (x1, y1) = (
                            (b[0] + b[2]).max(r[0] + r[2]),
                            (b[1] + b[3]).max(r[1] + r[3]),
                        );
                        [x0, y0, x1 - x0, y1 - y0]
                    }
                    None => b,
                };
                (id, px(b))
            })
            .collect())
    }

    pub fn picture(
        &mut self,
        under: &[Value],
        doc: &Value,
        size: [f64; 2],
        veil: f64,
    ) -> Option<Picture> {
        let px = [
            size[0].round().max(1.0) as u16,
            size[1].round().max(1.0) as u16,
        ];
        let mut picture: Option<(Vec<u8>, Rgb)> = None;
        for d in under.iter().chain([doc]) {
            let (drawn, s, o) = self.drawn(d, size).ok()?;
            let k = s / drawn.scale(px);
            let view = Affine::translate((o[0] / s * k, o[1] / s * k)) * Affine::scale(k);
            let ground = drawn.frame.ground;
            let part = drawn.part(Some(view), true, false);
            picture = Some(match picture {
                None => (self.renderer.raster(&part, px, Some(ground)), ground),
                Some((mut base, _)) => {
                    veiled(&mut base, ground, UNDER_VEIL);
                    deep_marks_raster::over(&mut base, &self.renderer.raster(&part, px, None));
                    (base, ground)
                }
            });
        }
        let (mut rgba, ground) = picture?;
        if veil > 0.0 {
            veiled(&mut rgba, ground, veil);
        }
        Some(Picture { rgba, size: px })
    }

    pub fn texts(
        &mut self,
        doc: &Value,
        size: [f64; 2],
    ) -> Result<BTreeMap<String, String>, Value> {
        let (drawn, _, _) = self.drawn(doc, size)?;
        let texts = select::texts(&drawn.frame, &mut deep_text::Shaper::new());
        Ok(texts.into_iter().map(|t| (t.item, t.source)).collect())
    }

    pub fn colors(
        &mut self,
        doc: &Value,
        size: [f64; 2],
    ) -> Result<(Rgb, BTreeMap<String, Rgb>), Value> {
        let (drawn, _, _) = self.drawn(doc, size)?;
        let mut out = BTreeMap::new();
        for mark in drawn.frame.layers.iter().flat_map(|l| &l.marks) {
            let (item, color) = match &mark.mark {
                Mark::Rect {
                    item,
                    fill: Fill::Solid(c),
                    ..
                } => (item, *c),
                Mark::Text { item, color, .. } => (item, *color),
                Mark::Circle { item, color, .. } => (item, *color),
                Mark::Shape {
                    item,
                    fill: Some((Fill::Solid(c), _)),
                    ..
                } => (item, *c),
                _ => continue,
            };
            let id = item.split('#').next().unwrap_or_default().to_string();
            out.entry(id).or_insert(color);
        }
        Ok((drawn.frame.ground, out))
    }
}

impl<S: Source> Screens for Painter<'_, S> {
    fn boxes(&mut self, doc: &Value, size: [f64; 2]) -> Result<BTreeMap<String, [f64; 4]>, Value> {
        Painter::boxes(self, doc, size)
    }

    fn frame(&mut self, _: &[Value], _: &Value, _: [f64; 2], _: f64) -> Option<String> {
        None
    }

    fn texts(&mut self, doc: &Value, size: [f64; 2]) -> Result<BTreeMap<String, String>, Value> {
        Painter::texts(self, doc, size)
    }

    fn colors(
        &mut self,
        doc: &Value,
        size: [f64; 2],
    ) -> Result<(Rgb, BTreeMap<String, Rgb>), Value> {
        Painter::colors(self, doc, size)
    }

    fn recording(&mut self, _: &[String]) -> Option<String> {
        None
    }
}
