use std::sync::Arc;

use deep_canvas::show::JSON_EXACT_INTEGER;
use deep_canvas_drawn::hand::{drifted, ruling, Drift, Hand, Ruling, EXACT};
pub use deep_canvas_drawn::spec::Look;
use serde_json::{Map, Value};

use crate::boil::{self, Boil};
use crate::drawn::{outlines, polyline, read_look, role_color, View};
use crate::key::KeyBuilder;
use crate::look::document_theme;
use crate::modules::Drawing;
use crate::outline::{circle, rect};
use crate::path::Verb;
use crate::scene::{object_or_empty, Drawn, Fill, Frame, Layer, Line, Mark, Palette, Refused};
use crate::warp::pointwise;

pub const PAPER: &str = "#paper";
const DATA: [&str; 4] = ["axis@1", "marks@1", "scale@1", "series@1"];

pub struct Pen<'a> {
    pub look: &'a Look,
    pub items: &'a Map<String, Value>,
    pub seed: u64,
    pub boil: Option<(Boil, u32)>,
    pub zoom: f64,
    pub dressed: bool,
}

pub fn boil_of(look: &Look, seed: u64) -> Option<Boil> {
    boil::read(&look.def, seed).ok().flatten()
}

impl Pen<'_> {
    pub fn draw(&self, frame: &mut Frame) {
        if self.look.hands.is_empty() && self.boil.is_none() {
            return;
        }
        for layer in &mut frame.layers {
            let mut out: Vec<Arc<Drawn>> = Vec::with_capacity(layer.marks.len());
            for drawn in layer.marks.iter() {
                match self.by_hand(&drawn.mark) {
                    Some(marks) => out.extend(marks.into_iter().map(|mark| {
                        Arc::new(Drawn {
                            mark,
                            clip: drawn.clip,
                            scopes: drawn.scopes.clone(),
                        })
                    })),
                    None => out.push(drawn.clone()),
                }
            }
            layer.marks = out.into_iter().collect();
            if layer.key.0 != [0; 16] {
                let drawing = self.boil.map_or(-1, |(_, k)| i64::from(k));
                let key = KeyBuilder::new("hand@marks2d.1")
                    .bytes(&layer.key.0)
                    .int(drawing)
                    .finish();
                layer.key = key;
            }
        }
    }

    fn hand_of(&self, item: &str) -> Option<(&Map<String, Value>, &Hand)> {
        let item = self.items.get(item)?;
        if DATA.contains(&item.get("kind")?.as_str()?) {
            return None;
        }
        let stroke = item.pointer("/params/paint/stroke")?.as_object()?;
        let name = stroke.get("line").and_then(Value::as_str);
        let hand = self.look.hands.get(name.unwrap_or("line"));
        Some((stroke, hand.or(self.boil.map(|_| &EXACT))?))
    }

    fn by_hand(&self, mark: &Mark) -> Option<Vec<Mark>> {
        let (verbs, fill, mut line) = match mark {
            Mark::Shape {
                verbs,
                fill,
                stroke: Some(line),
                ..
            } => (verbs.clone(), fill.clone(), line.clone()),
            Mark::Path {
                geometry,
                offset,
                color,
                ..
            } => {
                let verbs = pointwise(&geometry.verbs, |p| [p[0] + offset[0], p[1] + offset[1]]);
                let fill = geometry.fill.then_some((Fill::Solid(*color), 1.0));
                let line = Line {
                    width: geometry.stroke?,
                    paint: Fill::Solid(*color),
                    opacity: 1.0,
                    dashes: None,
                    profile: None,
                };
                (verbs, fill, line)
            }
            _ => return None,
        };
        let id = mark.item();
        let (stroke, hand) = self.hand_of(id)?;
        if !stroke.get("width").is_some_and(Value::is_number) {
            line.width = hand.width.map_or(line.width, |width| width * self.zoom);
        }
        if !(self.dressed && stroke.contains_key("line")) {
            line.opacity *= hand.opacity;
        }
        let shape = |verbs, fill, stroke| Mark::Shape {
            item: id.to_string(),
            verbs,
            fill,
            stroke,
        };
        let parts = outlines(&verbs);
        let under = fill.map(|fill| shape(verbs, Some(fill), None));
        let strokes = (0..hand.passes).map(|pass| {
            let drawn = parts.iter().enumerate();
            let verbs: Vec<Verb> = drawn
                .flat_map(|(part, outline)| {
                    let drifts = self.drifts(hand, &format!("{id}/{part}/{pass}"));
                    polyline(&drifted(outline, hand.segment * self.zoom, &drifts))
                })
                .collect();
            shape(verbs, None, Some(line.clone()))
        });
        Some(under.into_iter().chain(strokes).collect())
    }

    fn drifts(&self, hand: &Hand, key: &str) -> Vec<Drift> {
        let wobble = Drift {
            seed: self.seed & JSON_EXACT_INTEGER,
            key: key.to_string(),
            reach: hand.wobble * self.zoom,
        };
        let boil = self.boil.as_ref().map(|(boil, k)| Drift {
            seed: boil.seed & JSON_EXACT_INTEGER,
            key: format!("{key}/{k}"),
            reach: boil.amount_px * self.zoom,
        });
        std::iter::once(wobble).chain(boil).collect()
    }
}

pub fn paper(
    look: &Look,
    palette: &Palette,
    view: Option<&View>,
    size: [f64; 2],
) -> Result<Option<Layer>, Refused> {
    let Some(ruled) = &look.ruled else {
        return Ok(None);
    };
    let view = view.copied().unwrap_or(View::NONE);
    let offset = [0, 1].map(|i| view.center[i] - view.target[i] * view.k);
    let marks = ruling(ruled, size, size, (view.k, offset))
        .into_iter()
        .map(|ruling| {
            let (part, verbs, role, fill, stroke) = match ruling {
                Ruling::Lines { part, runs, ink } => {
                    let runs = runs.into_iter();
                    let verbs = runs.flat_map(|[a, b]| [Verb::Move(a), Verb::Line(b)]);
                    let stroke = (ink.width, ink.opacity);
                    (part, verbs.collect(), ink.role, None, Some(stroke))
                }
                Ruling::Holes {
                    centers,
                    radius,
                    role,
                    opacity,
                } => {
                    let verbs = centers.into_iter().flat_map(|c| circle(c, radius, 0.0));
                    let role = role.to_string();
                    (
                        "holes",
                        verbs.collect::<Vec<_>>(),
                        role,
                        Some(opacity),
                        None,
                    )
                }
            };
            let paint = Fill::Solid(role_color(palette, &role, "look/ground/params")?);
            Ok(Arc::new(Drawn {
                mark: Mark::Shape {
                    item: format!("{PAPER}.{part}"),
                    verbs,
                    fill: fill.map(|opacity| (paint.clone(), opacity)),
                    stroke: stroke.map(|(width, opacity)| Line {
                        width,
                        paint,
                        opacity,
                        dashes: None,
                        profile: None,
                    }),
                },
                clip: None,
                scopes: Vec::new(),
            }))
        })
        .collect::<Result<Vec<_>, Refused>>()?;
    Ok((!marks.is_empty()).then(|| on_paper(marks)))
}

fn on_paper(marks: impl IntoIterator<Item = Arc<Drawn>>) -> Layer {
    Layer {
        id: PAPER.to_string(),
        marks: marks.into_iter().collect(),
        key: KeyBuilder::new("paper@marks2d.1").finish(),
    }
}

pub fn page(
    look: &crate::look::Look,
    doc: &Map<String, Value>,
    view: Option<&View>,
    size: [f64; 2],
) -> Result<Option<Layer>, Refused> {
    let theme = document_theme(doc);
    let named = doc.get("look").and_then(|own| own.get("asset")).is_some();
    if !named && theme == "light" {
        return Ok(None);
    }
    let palette = look.palette(theme);
    let drawn = (look.drawing.as_deref()).filter(|def| named && def["basis"] == "drawing");
    let drawn = drawn.map_or(Ok(None), |def| read_look(def, size))?;
    let drawn = drawn.as_deref();
    let ruling = drawn.map_or(Ok(None), |look| paper(look, &palette, view, size))?;
    let paper = drawn.and_then(|look| look.paper.as_ref());
    let role = paper.map_or("ground", |paper| paper.role.as_str());
    let color = role_color(&palette, role, "look/ground/params")?;
    let sheet = Arc::new(Drawn {
        mark: Mark::Shape {
            item: format!("{PAPER}.sheet"),
            verbs: rect([0.0, 0.0, size[0], size[1]], 0.0),
            fill: Some((Fill::Solid(color), 1.0)),
            stroke: None,
        },
        clip: None,
        scopes: Vec::new(),
    });
    let ruling = ruling.iter().flat_map(|layer| layer.marks.iter().cloned());
    let layer = on_paper(std::iter::once(sheet).chain(ruling));
    Ok(Some(unseen(layer, view)))
}

pub fn unseen(mut layer: Layer, view: Option<&View>) -> Layer {
    let Some(view) = view else {
        return layer;
    };
    let (scale, offset) = view.to_world();
    let marks = layer.marks.iter().map(|drawn| {
        let mut drawn = (**drawn).clone();
        if let Mark::Shape { verbs, stroke, .. } = &mut drawn.mark {
            *verbs = pointwise(verbs, |p| [0, 1].map(|i| p[i] * scale + offset[i]));
            if let Some(line) = stroke {
                line.width *= scale;
            }
        }
        Arc::new(drawn)
    });
    layer.marks = marks.collect();
    layer
}

fn hand_drawn(frame: &mut Frame, look: &Look, doc: &Map<String, Value>, boil: Option<(Boil, u32)>) {
    Pen {
        look,
        items: object_or_empty(doc.get("items")),
        seed: deep_canvas::document::seed(doc),
        boil,
        zoom: 1.0,
        dressed: false,
    }
    .draw(frame);
}

pub fn draw_at(frame: &mut Frame, look: &Look, doc: &Map<String, Value>, t: i64) {
    let boil = boil_of(look, deep_canvas::document::seed(doc));
    let boil = boil.map(|boil| (boil, boil.drawing(t, false)));
    hand_drawn(frame, look, doc, boil);
}

pub fn still(drawing: &Drawing, look: &Look, doc: &Value, boil: Option<(Boil, u32)>) -> Drawing {
    let mut frame = drawing.frame.clone();
    hand_drawn(&mut frame, look, object_or_empty(Some(doc)), boil);
    Drawing {
        frame,
        runs: drawing.runs.clone(),
        animated: drawing.animated.clone(),
        built: drawing.built,
        damage: Vec::new(),
        basis: None,
    }
}

pub fn live(
    frame: &mut Frame,
    (look, palette): (Option<&Look>, &Palette),
    (doc, items): (&Map<String, Value>, &Map<String, Value>),
    view: Option<&View>,
    (t, held): (i64, bool),
) -> Result<(), Refused> {
    let Some(look) = look else {
        return Ok(());
    };
    let seed = deep_canvas::document::seed(doc);
    let boil = boil_of(look, seed);
    Pen {
        look,
        items,
        seed,
        boil: boil.map(|boil| (boil, boil.drawing(t, held))),
        zoom: view.map_or(1.0, |view| view.k),
        dressed: true,
    }
    .draw(frame);
    if let Some(paper) = paper(look, palette, view, frame.size)? {
        frame.layers.insert(0, paper);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use deep_canvas::show::{stamp, Writer, WriterKind};

    use super::*;
    use crate::drawn::through;
    use crate::scene::{self, Record, Type};

    fn look(line: Value, ground: Value) -> Arc<Look> {
        let boil = json!({"hz": 8, "amount_px": 0.5, "cycle": 3});
        let def = json!({"lines": {"line": line}, "ground": ground, "time": {"boil": boil}});
        read_look(&def, [640.0, 360.0])
            .expect("reads")
            .expect("a look")
    }

    fn pencil() -> Value {
        json!({"kind": "pencil", "width": 2, "wobble_px": 0.8, "segment_px": 12, "passes": 2,
               "opacity": 0.9})
    }

    fn palette() -> Palette {
        let roles = [("ground", 250), ("ink", 20), ("rule", 200), ("margin", 180)];
        roles.map(|(role, v)| (role.to_string(), [v; 3])).into()
    }

    fn page() -> Map<String, Value> {
        let stroke = json!({"role": "ink", "width": 4});
        let doc = json!({"format": 1, "id": "page", "size": [640, 360],
                         "layers": {"main": {"order": "a0"}}, "items": {
            "house": {"id": "house", "kind": "path@1", "layer": "main", "order": "a1",
                      "params": {"d": "M 100 100 L 300 120 L 280 240", "paint": {"stroke": stroke}}},
            "card": {"id": "card", "kind": "rect@1", "layer": "main", "order": "a2",
                     "params": {"box": [350, 60, 120, 80],
                                "paint": {"fill": {"role": "margin"}, "stroke": stroke}}}
        }});
        doc.as_object().expect("an object").clone()
    }

    fn seen(view: Option<&View>) -> Map<String, Value> {
        let mut items = page()["items"].as_object().expect("items").clone();
        if let Some(view) = view {
            through(view, &mut items);
        }
        items
    }

    fn undressed(look: &Arc<Look>, view: Option<&View>) -> Frame {
        let ty = Type {
            drawn: Some(look.clone()),
            ..Type::default()
        };
        let (none, record) = (scene::Planted::None, Record::default());
        let on = (&palette(), &ty);
        scene::frame_planted(&page(), &seen(view), on, &record, 1.0, none).expect("a frame")
    }

    fn drawn(look: &Arc<Look>, view: Option<View>, t: i64) -> Frame {
        let view = view.as_ref();
        let mut frame = undressed(look, view);
        let on = (Some(&**look), &palette());
        live(&mut frame, on, (&page(), &seen(view)), view, (t, false)).expect("drawn");
        frame
    }

    fn strokes(frame: &Frame, id: &str) -> Vec<(Vec<Verb>, Line)> {
        let marks = frame.layers.iter().flat_map(|l| l.marks.iter());
        let of = |d: &Arc<Drawn>| match &d.mark {
            Mark::Shape {
                item,
                verbs,
                stroke: Some(line),
                ..
            } if item == id => Some((verbs.clone(), line.clone())),
            _ => None,
        };
        marks.filter_map(of).collect()
    }

    const SECOND: i64 = deep_canvas::grammar::FLICKS_PER_SECOND;

    #[test]
    fn a_pencil_draws_its_passes_over_an_exact_fill_at_the_strokes_own_width() {
        let frame = drawn(&look(pencil(), Value::Null), None, 0);
        let card = strokes(&frame, "card");
        assert_eq!(card.len(), 2);
        assert_ne!(card[0].0, card[1].0);
        assert!(card.iter().all(|(_, l)| (l.width, l.opacity) == (4.0, 0.9)));
        let marks = frame.layers.iter().flat_map(|l| l.marks.iter());
        let fills = marks.filter_map(|d| match &d.mark {
            Mark::Shape { verbs, fill, .. } => fill.as_ref().map(|_| verbs.clone()),
            _ => None,
        });
        let exact = rect([350.0, 60.0, 120.0, 80.0], 0.0);
        assert_eq!(fills.collect::<Vec<_>>(), [exact]);
    }

    #[test]
    fn a_page_keeps_its_hand_when_it_is_presented() {
        let look = look(pencil(), Value::Null);
        let mut payload = page();
        payload.remove("layers");
        for item in payload["items"]
            .as_object_mut()
            .expect("items")
            .values_mut()
        {
            item.as_object_mut().expect("an item").remove("layer");
        }
        let writer = Writer {
            kind: WriterKind::Agent,
            id: "t1".into(),
        };
        let doc = "01jb501e0000000000000000001";
        let stored = stamp(Value::Object(payload), doc, &writer, "Agent").expect("a document");
        let house = |doc: &Map<String, Value>| {
            let mut frame = undressed(&look, None);
            draw_at(&mut frame, &look, doc, 0);
            strokes(&frame, "house")
        };
        assert_eq!(
            house(&page()),
            house(stored.as_object().expect("an object"))
        );
    }

    #[test]
    fn the_boil_moves_a_pencil_and_repeats_and_holds_the_paper() {
        let paper = json!({"kind": "paper", "params": {"rules": {"pitch": 24, "first": 48}}});
        let look = look(pencil(), paper);
        let at = |eighths: i64| drawn(&look, None, eighths * SECOND / 8);
        let [a, b, again] = [at(0), at(1), at(3)];
        assert_ne!(strokes(&a, "house"), strokes(&b, "house"));
        assert_eq!(strokes(&a, "house"), strokes(&again, "house"));
        assert_eq!(a.layers[0].id, PAPER);
        assert_eq!(a.layers[0].marks, b.layers[0].marks);
        assert_eq!(strokes(&a, "#paper.rules")[0].1.width, 1.0);
    }

    #[test]
    fn a_camera_scales_the_hand_and_the_paper_with_the_page() {
        let paper = json!({"kind": "paper", "params": {"rules": {"pitch": 24, "first": 48}}});
        let look = look(pencil(), paper);
        let view = View {
            target: [200.0, 150.0],
            k: 2.0,
            center: [320.0, 180.0],
        };
        let (still, seen) = (drawn(&look, None, 0), drawn(&look, Some(view), 0));
        let on_page = |verbs: &[Verb]| {
            let (scale, offset) = view.to_world();
            pointwise(verbs, |p| [0, 1].map(|i| p[i] * scale + offset[i]))
        };
        let near = |a: &[Verb], b: &[Verb]| {
            let ends = |v: &[Verb]| -> Vec<[f64; 2]> {
                let points = outlines(v).into_iter().flat_map(|o| o.points);
                points.collect()
            };
            let (a, b) = (ends(a), ends(b));
            let apart =
                |(p, q): (&[f64; 2], &[f64; 2])| deep_canvas::ops::hypot(p[0] - q[0], p[1] - q[1]);
            a.len() == b.len() && a.iter().zip(&b).map(apart).all(|d| d < 1e-6)
        };
        for id in ["house", "card"] {
            for (own, zoomed) in strokes(&still, id).iter().zip(&strokes(&seen, id)) {
                assert!(near(&own.0, &on_page(&zoomed.0)), "{id}");
                assert_eq!(zoomed.1.width, 2.0 * own.1.width);
            }
        }
        let rules = strokes(&seen, "#paper.rules").remove(0);
        assert_eq!(rules.1.width, 2.0);
        let first = outlines(&on_page(&rules.0))[0].points[0][1];
        assert_eq!((first - 48.5) % 24.0, 0.0);
    }

    #[test]
    fn a_page_lies_on_its_ground_in_its_theme_with_and_without_rules() {
        let rules = json!({"rules": {"pitch": 24, "first": 48}});
        let ruled = json!({"basis": "drawing", "ground": {"kind": "paper", "params": rules}});
        let night = [("ground", 10), ("ink", 240), ("rule", 60), ("margin", 80)];
        let laid = |def: Option<&Value>, own: Value, k: f64| {
            let look = crate::look::Look {
                light: palette(),
                dark: night.map(|(role, v)| (role.to_string(), [v; 3])).into(),
                drawing: def.cloned().map(Arc::new),
                ..Default::default()
            };
            let view = View {
                target: [300.0, 60.0],
                k,
                center: [320.0, 180.0],
            };
            let mut doc = page();
            doc.insert("look".into(), own);
            let layer = super::page(&look, &doc, Some(&view), [640.0, 360.0]).expect("drawn")?;
            let ground = match &layer.marks[0].mark {
                Mark::Shape { fill, .. } => fill.clone().map(|(fill, _)| fill),
                _ => None,
            };
            Some((ground, layer.marks.len()))
        };
        let ground = |v: u8, marks: usize| Some((Some(Fill::Solid([v; 3])), marks));
        let named = |theme: &str| json!({"asset": "own@1", "theme": theme});
        assert_eq!(laid(Some(&ruled), named("light"), 1.0), ground(250, 2));
        assert_eq!(laid(Some(&ruled), named("light"), 40.0), ground(250, 1));
        assert_eq!(laid(Some(&ruled), named("dark"), 1.0), ground(10, 2));
        assert_eq!(laid(None, named("light"), 1.0), ground(250, 1));
        let session = |own| laid(Some(&ruled), own, 1.0);
        assert_eq!(session(json!({"theme": "dark"})), ground(10, 1));
        assert_eq!(session(json!({"theme": "light"})), None);
    }

    #[test]
    fn an_exact_line_and_a_flat_ground_leave_the_frame_as_it_was() {
        let def = json!({"lines": {"line": {"kind": "exact", "width": 2}}});
        let plain = read_look(&def, [640.0, 360.0])
            .expect("reads")
            .expect("a look");
        let frame = drawn(&plain, None, SECOND);
        let before = undressed(&plain, None);
        assert_eq!(frame.layers.len(), 1);
        assert_eq!(strokes(&frame, "card").len(), 1);
        assert_eq!(frame.layers[0].marks, before.layers[0].marks);
    }
}
