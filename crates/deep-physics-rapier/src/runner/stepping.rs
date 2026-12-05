use std::collections::BTreeMap;

use super::{issue, Run, Track};
use crate::scene::Scene;
use crate::Rapier;
use deep_canvas_physics::backend::{Backend, Hit, Query, Targets};
use deep_canvas_physics::doc::World;
use deep_canvas_physics::motor::{self, Falls};
use deep_canvas_physics::{occurrence, track};
use serde_json::{json, Value};

pub struct Live {
    pub(super) w: World,
    pub(super) b: Rapier,
    pub(super) scene: Option<Scene>,
    pub(super) rank: BTreeMap<String, u32>,
    pub(super) track: Track,
    pub(super) document: track::Document,
    pub steps: u64,
}

impl Run {
    pub fn live(&self, call: &Value) -> Result<Live, Value> {
        let (world, scene) = self
            .subject(call)
            .unwrap_or_else(|| Err(json!({"ok": false, "code": "bad_input"})))?;
        let (w, b) = self.build(&world)?;
        let rank = occurrence::ranks(&w);
        Ok(Live {
            w,
            b,
            scene,
            rank,
            track: Track::default(),
            document: track::Document {
                planted: self.module,
                ..track::Document::of(&call["scene"])
            },
            steps: 0,
        })
    }
}

impl Live {
    pub fn step_flicks(&self) -> i64 {
        occurrence::step_flicks(&self.w)
    }

    pub fn track(&mut self, track: &[Value]) {
        let derived = track::from_controls(&self.w, self.step_flicks(), track, &self.document);
        self.track = Track::of(derived.into_iter().map(|(_, e)| e).collect());
    }

    pub fn step(&mut self) -> Result<Vec<Value>, Value> {
        self.step_following(&BTreeMap::new())
    }

    pub fn step_following(
        &mut self,
        follows: &BTreeMap<String, [f64; 3]>,
    ) -> Result<Vec<Value>, Value> {
        let k = self.steps + 1;
        let mut targets = self
            .scene
            .as_ref()
            .map_or_else(Targets::default, |s| s.targets(k));
        targets
            .poses
            .extend(follows.iter().map(|(b, p)| (b.clone(), *p)));
        let inputs = self
            .track
            .by_step
            .get(&(k - 1))
            .map_or(&[][..], Vec::as_slice);
        motor::step(&mut self.b, &self.w, Falls::WithSpeed, inputs, &targets)
            .map_err(|r| json!({"ok": false, "issues": [issue(&r)]}))?;
        self.steps = k;
        let rows = occurrence::sorted(k as u32, self.b.occurrences(), &self.rank);
        Ok(occurrence::timed(&occurrence::listed(&rows), &self.w))
    }

    pub fn cast(&self, q: &Query, groups: u32) -> Vec<(u32, u32, Hit)> {
        let mut out: Vec<(u32, u32, Hit)> = self
            .b
            .query(q, groups)
            .into_iter()
            .map(|h| {
                let id = self.rank.get(&h.shape.body).copied().unwrap_or(u32::MAX);
                (id, h.shape.index as u32, h)
            })
            .collect();
        out.sort_by(|a, b| {
            a.2.distance
                .total_cmp(&b.2.distance)
                .then(a.0.cmp(&b.0))
                .then(a.1.cmp(&b.1))
        });
        out
    }
}
