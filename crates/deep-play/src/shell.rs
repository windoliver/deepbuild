use std::collections::BTreeMap;

use deep_canvas::registry::Sealed;
use deep_canvas::show::{stamp, Writer, WriterKind};
use deep_canvas_marks::look::{self, Look};
use deep_canvas_marks::scene::{Fill, Mark, Record, Rgb};
use deep_canvas_marks::select;
use deep_canvas_motion::eval::{items_where, Validity};
use deep_canvas_motion::program::{Planted, Program, State};
use deep_canvas_motion::shots::At;
use deep_logic::shell::run::{Posed, Screens};
use deep_marks_raster::{Affine, Renderer, Source};
use serde_json::{json, Map, Value};

pub struct Painter<'s, S> {
    renderer: Renderer,
    look: Look,
    evidence: S,
    sealed: &'s Sealed,
    replayed: Option<Replayed>,
}

struct Replayed {
    level: Map<String, Value>,
    program: Program,
    state: State,
    camera: usize,
}

impl Replayed {
    fn of(level: Value) -> Result<Replayed, Value> {
        let program = compiled(&level)?;
        let plan = program.shots.as_deref();
        let camera = plan.and_then(|p| p.camera(level["camera"].as_str()?));
        Ok(Replayed {
            state: program.state(),
            camera: camera.ok_or_else(|| refused("a replay's level has no such camera".into()))?,
            level: level.as_object().cloned().unwrap_or_default(),
            program,
        })
    }

    fn posed(&mut self, t: i64, paths: &[String]) -> Posed {
        self.program.evaluate(t, Validity::Full, &mut self.state);
        let (program, state) = (&self.program, &self.state);
        let plan = program.shots.as_deref().expect("a replay's shot");
        let at = At {
            reduced: false,
            planted: Planted::None,
            indexed: None,
            keyed: &|camera| plan.keyed_pose(camera, program, state),
        };
        let read = |id: &str| paths.iter().any(|p| p.split('/').nth(1) == Some(id));
        let shown = json!({"items": items_where(&self.level, program, state, read)});
        let value = |p: &String| (p.clone(), shown.pointer(&format!("/{p}")).cloned().into());
        Posed {
            camera: (plan.shown(self.camera, program.shot_position(t), &at).pose).core(),
            values: paths.iter().map(value).collect(),
        }
    }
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

fn compiled(doc: &Value) -> Result<Program, Value> {
    let map = doc
        .as_object()
        .ok_or_else(|| refused("a screen's document is an object".into()))?;
    Program::compile(map).map_err(|r| {
        json!({"ok": false, "code": r.code, "path": r.path,
               "what": format!("a screen's document doesn't compile: {}", r.path)})
    })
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

fn pixels(size: [f64; 2]) -> [u16; 2] {
    size.map(|v| v.round().max(1.0) as u16)
}

impl<'s, S: Source> Painter<'s, S> {
    pub fn new(sealed: &'s Sealed, look: Look, evidence: S) -> Painter<'s, S> {
        Painter {
            renderer: Renderer::new(),
            look,
            evidence,
            sealed,
            replayed: None,
        }
    }

    fn drawn(
        &mut self,
        doc: &Value,
        size: [f64; 2],
    ) -> Result<(deep_marks_raster::Drawn, f64, [f64; 2]), Value> {
        let stamped = stamped(&lowered(self.sealed, doc))?;
        let program = compiled(&stamped)?;
        let map = stamped.as_object().expect("a compiled document");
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

    fn page(&mut self, doc: &Value, size: [f64; 2], filled: bool) -> Option<(Vec<u8>, Rgb)> {
        let px = pixels(size);
        let (drawn, s, o) = self.drawn(doc, size).ok()?;
        let k = s / drawn.scale(px);
        let view = Affine::translate((o[0] / s * k, o[1] / s * k)) * Affine::scale(k);
        let part = drawn.part(Some(view), true, false);
        let ground = drawn.frame.ground;
        let rgba = self.renderer.raster(&part, px, filled.then_some(ground));
        Some((rgba, ground))
    }

    pub fn over(&mut self, doc: &Value, size: [f64; 2]) -> Option<Vec<u8>> {
        Some(self.page(doc, size, false)?.0)
    }

    pub fn picture(
        &mut self,
        under: &[Value],
        doc: &Value,
        size: [f64; 2],
        veil: f64,
    ) -> Option<Picture> {
        let px = pixels(size);
        let mut picture: Option<(Vec<u8>, Rgb)> = None;
        for d in under.iter().chain([doc]) {
            let (page, ground) = self.page(d, size, picture.is_none())?;
            picture = Some(match picture {
                None => (page, ground),
                Some((mut base, _)) => {
                    veiled(&mut base, ground, UNDER_VEIL);
                    deep_marks_raster::over(&mut base, &page);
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

    fn replay(&mut self, level: &Value) -> Result<(), Value> {
        self.replayed = Some(Replayed::of(stamped(&lowered(self.sealed, level))?)?);
        Ok(())
    }

    fn posed(&mut self, t: i64, paths: &[String]) -> Posed {
        let replayed = self.replayed.as_mut().expect("a replay");
        replayed.posed(t, paths)
    }
}
