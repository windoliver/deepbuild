use std::collections::BTreeMap;

use deep_canvas::certainty;
use deep_canvas_scene3d::disclosure::{self, Shown, LINE};
use deep_canvas_scene3d::label::Labels;
use deep_canvas_scene3d::look::Look3;
use serde_json::{json, Map, Value};

use crate::film_audit::{FrameAt, TextAt};
use crate::hub::Hub;
use crate::snapshot::{px, Unfit};

pub(crate) const FROM_DOCUMENT: &str = "certainty_line_from_document";
pub(crate) const FROM_COLOR: &str = "certainty_cover_from_color";
pub(crate) const FAINT: &str = "certainty_line_faint";
pub(crate) const PLANTED: [&str; 3] = [FROM_DOCUMENT, FROM_COLOR, FAINT];
const FAINT_OPACITY: f64 = 0.3;
const SAME_COLOR: i32 = 3;

fn unfit() -> Unfit {
    Unfit {
        code: "unsupported_platform",
        path: String::new(),
    }
}

fn size_of(doc: &Value) -> [u16; 2] {
    px([0, 1].map(|k| doc["size"][k].as_f64().unwrap_or(1.0)))
}

fn every_part(doc: &Value) -> BTreeMap<String, f64> {
    ["items", "assemblies"]
        .iter()
        .filter_map(|s| doc.get(s)?.as_object())
        .flat_map(|m| m.keys())
        .map(|id| (id.clone(), 1.0))
        .collect()
}

impl Hub<'_> {
    pub(crate) fn disclosed(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
    ) -> Result<Option<(Value, Shown)>, Unfit> {
        if !certainty::real(doc) || !self.draws_3d(doc) {
            return Ok(None);
        }
        let posed = crate::film::posed(doc, t);
        let at = posed.as_ref().unwrap_or(doc);
        let cover = match self.scenario.module_planted.as_deref() {
            Some(FROM_DOCUMENT) => every_part(at),
            Some(FROM_COLOR) => self.cover_from_color(at, t, size)?,
            _ => self.cover_from_ids(at, t, size)?,
        };
        let shown = disclosure::shown(at, &cover);
        Ok(Some((disclosure::disclosed(doc, &shown), shown)))
    }

    fn cover_from_ids(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
    ) -> Result<BTreeMap<String, f64>, Unfit> {
        let frame = self.evaluate3d(doc, t, size)?;
        let gpu = self.gpu3().ok_or_else(unfit)?;
        let staged = &frame.staged;
        let targets = gpu
            .draw_ids(&staged.scene, &staged.look)
            .ok_or_else(unfit)?;
        Ok(disclosure::cover(
            targets.size,
            &targets.ids,
            &targets.picks,
        ))
    }

    fn cover_from_color(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
    ) -> Result<BTreeMap<String, f64>, Unfit> {
        let frame = self.evaluate3d(doc, t, size)?;
        let rgba = self.gpu3().and_then(|g| g.draw(&frame)).ok_or_else(unfit)?;
        let pixels = (rgba.len() / 4).max(1) as f64;
        let solids = frame.staged.scene.layers.iter().flat_map(|l| &l.solids);
        let mut out = BTreeMap::new();
        for s in solids {
            let near = |p: &[u8]| {
                (0..3).all(|k| (i32::from(p[k]) - i32::from(s.color[k])).abs() <= SAME_COLOR)
            };
            let n = rgba
                .as_chunks::<4>()
                .0
                .iter()
                .filter(|p| near(&p[..]))
                .count();
            out.insert(
                s.id.split('#').next().unwrap_or(&s.id).to_string(),
                n as f64 / pixels,
            );
        }
        Ok(out)
    }

    pub(crate) fn disclosed_texts(&mut self, doc: Option<&Value>, t: i64) -> Map<String, Value> {
        let Some(doc) = doc else {
            return Map::new();
        };
        let Ok(Some((_, shown))) = self.disclosed(doc, t, size_of(doc)) else {
            return Map::new();
        };
        let mut out = Map::new();
        if let Some(line) = shown.line {
            out.insert(LINE.into(), json!(line));
        }
        for (card, text) in shown.badges {
            out.insert(disclosure::badge_id(&card), json!(text));
        }
        out
    }

    pub(crate) fn disclosed_at(&mut self, drawn: &Value, t: i64, mut at: FrameAt) -> FrameAt {
        at.texts.extend(self.line_read(drawn, t));
        at
    }

    fn line_read(&mut self, drawn: &Value, t: i64) -> Option<TextAt> {
        let (doc, shown) = self.disclosed(drawn, t, size_of(drawn)).ok()??;
        shown.line.as_ref()?;
        let look = Look3::from_roles(self.look.light.clone());
        let posed = crate::film::posed(&doc, t);
        let s = deep_canvas_scene3d::scene::evaluate(
            posed.as_ref().unwrap_or(&doc),
            t,
            &look,
            &mut Labels::new(),
        )
        .ok()?;
        let pieces: Vec<_> = s.readouts.iter().filter(|l| l.id == LINE).collect();
        let boxes = pieces
            .iter()
            .filter_map(|l| {
                let c = s.camera.project(l.pos)?;
                let [w, h] = l.quad;
                Some([
                    c[0] - w / 2.0,
                    c[1] - h / 2.0,
                    c[0] + w / 2.0,
                    c[1] + h / 2.0,
                ])
            })
            .collect::<Vec<_>>();
        let first = pieces.first()?;
        let faint = self.scenario.module_planted.as_deref() == Some(FAINT);
        Some(TextAt {
            item: LINE.into(),
            text: pieces.iter().map(|l| l.text.as_str()).collect(),
            opacity: vec![if faint { FAINT_OPACITY } else { 1.0 }; boxes.len()],
            boxes,
            color: first.color,
            ground: s.ground,
            size: first.em,
        })
    }
}
