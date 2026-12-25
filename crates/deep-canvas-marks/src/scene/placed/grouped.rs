use std::sync::Arc;

use deep_canvas::ops;
use serde_json::{Map, Value};

use super::enlarged::{enlarged, zoomed};
use crate::data::grouped::Held;
use crate::path;
use crate::place::Place;
use crate::places::View;
use crate::scene::{Drawn, Mark, Refused, Scope};

#[derive(Clone, Debug)]
pub struct Grouped {
    pub id: String,
    pub held: Arc<Held>,
    pub(super) grown: Option<Place>,
    pub(super) camera: Option<Place>,
    pub(super) clip: Option<[f64; 4]>,
    pub(super) scopes: Vec<Scope>,
}

impl PartialEq for Grouped {
    fn eq(&self, other: &Grouped) -> bool {
        self.id == other.id && self.held.field.id() == other.held.field.id()
    }
}

impl Grouped {
    pub fn seen(&self, view: &View) -> View {
        let size = |place: &Option<Place>| place.map_or(1.0, |p| p.size());
        let by = size(&self.grown) * size(&self.camera);
        let within = view.within.map(|[x, y, w, h]| {
            let (from, to) = (self.back([x, y]), self.back([x + w, y + h]));
            [from[0], from[1], to[0] - from[0], to[1] - from[1]]
        });
        View {
            zoom: view.zoom * by,
            level: view.level.map(|zoom| zoom * by),
            within,
            ..*view
        }
    }

    pub fn bucket(&self, view: &View) -> i32 {
        self.held.bucket(&self.seen(view))
    }

    pub fn marks(&self, view: &View) -> Result<Vec<Drawn>, Refused> {
        let marks = self.held.marks(&self.seen(view))?.into_iter();
        let grown = |mark| match &self.grown {
            Some(place) => enlarged(mark, place),
            None => mark,
        };
        let on_page = |mark| match &self.camera {
            Some(camera) => zoomed(mark, camera),
            None => mark,
        };
        Ok(marks
            .map(|mark| Drawn {
                mark: on_page(grown(mark)),
                clip: self.clip,
                scopes: self.scopes.clone(),
            })
            .collect())
    }

    fn topmost(&self, view: &View, at: [f64; 2]) -> Result<Option<String>, Refused> {
        let holds = |mark: &Mark| match mark {
            Mark::Circle { center, r, .. } => {
                ops::hypot(at[0] - center[0], at[1] - center[1]) <= *r
            }
            Mark::Shape { verbs, .. } => {
                let lines: Vec<_> = path::flatten(verbs, 1e-3 / view.zoom)
                    .into_iter()
                    .map(|line| line.points)
                    .collect();
                deep_canvas_geo::layer::inside(&lines, at)
            }
            _ => false,
        };
        let marks = self.marks(view)?;
        let found = marks.iter().rev().find(|drawn| holds(&drawn.mark));
        Ok(found.map(|drawn| drawn.mark.item().to_string()))
    }

    pub fn report(
        &self,
        view: &View,
        rect: [f64; 4],
        pick: Option<[f64; 2]>,
    ) -> Result<Map<String, Value>, Refused> {
        let seen = self.seen(view);
        let from = self.back([rect[0], rect[1]]);
        let to = self.back([rect[0] + rect[2], rect[1] + rect[3]]);
        let rect = [from[0], from[1], to[0] - from[0], to[1] - from[1]];
        let mut out = self.held.report(&seen, rect, &|at| self.shown(at))?;
        if let Some(at) = pick {
            let name = self.topmost(view, at)?;
            let picked = (self.held).picked((&seen, rect), name.as_deref(), self.back(at))?;
            out.insert("picked".into(), picked);
        }
        Ok(out)
    }

    pub fn back(&self, at: [f64; 2]) -> [f64; 2] {
        let back = |place: &Option<Place>, at| place.and_then(|p| p.back(at)).unwrap_or(at);
        back(&self.grown, back(&self.camera, at))
    }

    pub fn shown(&self, at: [f64; 2]) -> [f64; 2] {
        let on = |place: &Option<Place>, at| place.map_or(at, |p| p.at(at));
        on(&self.camera, on(&self.grown, at))
    }
}
