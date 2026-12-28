use std::sync::Arc;

use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas_effects::interp::Image;
use deep_canvas_motion::looks::{self, Timeline, Worn};
use deep_canvas_motion::shots::{Kind, Transition};
use deep_canvas_scene3d::samples;
use deep_canvas_scene3d::scene::revision_key;
use deep_effects_render::samples::Shutter;
use serde_json::{json, Value};

use crate::film_operator;
use crate::hub::Hub;
use crate::scene3d::{Frame3d, Layers};
use crate::snapshot::Unfit;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Class {
    Live,
    Back,
    Export,
}

pub(crate) struct Window {
    transition: Transition,
    progress: f64,
}

#[derive(Default)]
pub(crate) struct Sides {
    pub(crate) own: Option<Value>,
    pub(crate) next: Option<(Value, Window)>,
}

pub(crate) fn in_look(doc: &Value, look: Option<&str>) -> Value {
    let mut out = doc.clone();
    let shots = out["shots"].as_object_mut().into_iter().flatten();
    for shot in shots.filter_map(|(_, shot)| shot.as_object_mut()) {
        shot.remove("look");
        shot.remove("regions");
    }
    if let Some(name) = look {
        let mut own = out["look"].as_object().cloned().unwrap_or_default();
        own.insert("asset".into(), json!(name));
        out["look"] = Value::Object(own);
    }
    out
}

impl Hub<'_> {
    pub(crate) fn looks3d(&mut self, doc: &Value) -> Result<Option<Arc<Timeline>>, Unfit> {
        let Some(map) = (doc.as_object()).filter(|_| !looks::named(doc).is_empty()) else {
            return Ok(None);
        };
        let revision = revision_key(map);
        if let Some((_, looks)) =
            (self.programs.borrow().looks.as_ref()).filter(|k| k.0 == revision)
        {
            return Ok(Some(looks.clone()));
        }
        let worn = Worn::of(doc, |name| {
            let dressed = self.look3(&in_look(doc, Some(name)));
            dressed.map(|d| (d.json, ())).map_err(|u| u.code)
        });
        let worn = worn.map_err(|r| Unfit {
            code: r.code,
            path: r.path,
        })?;
        let looks = worn.map(|Worn { mut timeline, .. }| {
            film_operator::place(&mut timeline, doc);
            Arc::new(timeline)
        });
        self.programs.borrow_mut().looks = looks.clone().map(|looks| (revision, looks));
        Ok(looks)
    }

    pub(crate) fn sides3d(&mut self, doc: &Value, t: i64) -> Result<Sides, Unfit> {
        let Some(looks) = self.looks3d(doc)? else {
            return Ok(Sides::default());
        };
        let t = looks.position(t);
        let sides = looks.sides(t);
        let next = looks.window_at(t).and_then(|(window, progress)| {
            let mixes = matches!(window.kind, Kind::Operator(_)) || sides[0].look != sides[1].look;
            let window = Window {
                transition: window.clone(),
                progress,
            };
            mixes.then(|| (in_look(doc, sides[1].look), window))
        });
        Ok(Sides {
            own: Some(in_look(doc, sides[0].look)),
            next,
        })
    }

    pub(crate) fn exposes3d(&mut self, doc: &Value, t: i64) -> Result<bool, Unfit> {
        let Sides { own, next } = self.sides3d(doc, t)?;
        let dressed = self.look3(own.as_ref().unwrap_or(doc))?;
        Ok(next.is_some() || samples::asked(&dressed.json))
    }

    pub(crate) fn staged3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
        class: Class,
    ) -> Result<Frame3d, Unfit> {
        let (posed, held) = self.posed3d(doc, (t, t), size);
        let held = held.as_deref();
        let mut frame = self.evaluate3d_held(posed.as_ref().unwrap_or(doc), t, size, held)?;
        let dressed = self.look3(doc)?;
        if class == Class::Live || !samples::asked(&dressed.json) {
            return Ok(frame);
        }
        let looks = &dressed.look.samples;
        let in_hold = held.is_some_and(|program| samples::held(program, t));
        let blur = (dressed.look.shutter()).filter(|_| class == Class::Export && !in_hold);
        let fps = FLICKS_PER_SECOND as f64 / self.frame_length(doc) as f64;
        let shot = (looks.export, blur.as_ref());
        let own = &mut frame.staged.scene;
        let mut moment = |at: i64| self.moment3d(doc, (t, at), size);
        frame.shutter = Shutter::open(own, looks, shot, (t, fps), &mut moment)?;
        Ok(frame)
    }

    pub(crate) fn mixed(
        &self,
        doc: &Value,
        window: &Window,
        sides: [&Image; 2],
    ) -> Result<Vec<[f64; 4]>, Unfit> {
        let (transition, p) = (&window.transition, window.progress);
        if let (Kind::Operator(op), false) = (&transition.kind, self.reduced_motion) {
            return film_operator::pass(doc, &transition.id, op, p, sides, &self.role_colors());
        }
        let fade =
            |(a, b): (&[f64; 4], &[f64; 4])| std::array::from_fn(|c| a[c] + (b[c] - a[c]) * p);
        Ok(sides[0].px.iter().zip(&sides[1].px).map(fade).collect())
    }

    pub(crate) fn mixed_layers(
        &self,
        doc: &Value,
        window: &Window,
        [own, next]: [Layers; 2],
    ) -> Result<Layers, Unfit> {
        let toned = [&own, &next].map(|l| film_operator::image(&l.toned, l.size));
        let toned = self.mixed(doc, window, [&toned[0], &toned[1]])?;
        let light = [&own, &next].map(Layers::light);
        let light = self.mixed(doc, window, [&light[0], &light[1]])?;
        Ok(Layers {
            toned: film_operator::rgba(&toned),
            color: (light.iter().flatten())
                .flat_map(|v| (*v as f32).to_le_bytes())
                .collect(),
            ..own
        })
    }
}
