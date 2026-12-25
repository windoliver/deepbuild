use serde_json::{json, Value};

use super::{LevelRun, Posed, Run};
use crate::shell::replay::{Replay, Span};
use crate::shell::rules::PLAYING;

pub struct Replaying {
    pub span: Span,
    pub level: Value,
    shown: i64,
}

impl LevelRun {
    pub(super) fn heed(&self, replays: &[Replay], k: i64) -> Option<Span> {
        let emitted = self.rec.occurrences(&self.piece);
        (replays.iter().enumerate())
            .filter(|(_, r)| r.matches(&emitted))
            .map(|(i, r)| r.span(i, k, self.step))
            .find(|s| s.from < s.end)
    }

    pub(super) fn keep_shown(&mut self, replays: &[Replay], due: Option<Span>, k: i64) {
        let longest = replays.iter().map(|r| r.before).max().unwrap_or(0);
        let earliest = k * self.step - longest;
        let from = due.map_or(earliest, |d| d.from.min(earliest));
        self.rec.keep_from(&self.piece, from);
    }

    fn replayed(&self, doc: &Value, replay: &Replay, span: &Span, held: bool) -> Value {
        if !held {
            let arrays = self.rec.arrays_from(&self.piece, span.from);
            return replay.level(doc, span, arrays);
        }
        let after = (span.hold + 1) * self.step;
        let mut arrays = self.rec.arrays_from(&self.piece, after);
        for array in arrays.values_mut() {
            array["steps"][0]["step"] = json!(0);
        }
        replay.level(doc, span, arrays)
    }
}

impl Run<'_> {
    pub fn next_replayed(&self) -> Option<i64> {
        let Some(r) = &self.replaying else {
            return self.held().then_some(0);
        };
        let next = r.shown + 1;
        (self.shell.replays[r.span.replay].shown_at(&r.span, next) < r.span.end).then_some(next)
    }

    pub fn replay_screen(&self) -> Option<usize> {
        let span = self.replaying.as_ref().map_or(self.due, |r| Some(r.span))?;
        Some(self.shell.replays[span.replay].screen)
    }

    fn held(&self) -> bool {
        let plays = self.state.screen == PLAYING && self.transition == 0;
        let ran = self.level.as_ref().map_or(0, |l| l.steps);
        plays && self.due.is_some_and(|d| ran > d.hold)
    }

    pub(super) fn replayed_time(&self) -> Option<i64> {
        let r = self.replaying.as_ref()?;
        Some(self.shell.replays[r.span.replay].shown_at(&r.span, r.shown))
    }

    pub(super) fn turn_replay(&mut self) -> Result<bool, Value> {
        let next = self.next_replayed();
        if let (Some(r), Some(next)) = (&mut self.replaying, next) {
            r.shown = next;
            return Ok(false);
        }
        if self.replaying.is_some() {
            self.end_replay();
            return Ok(true);
        }
        let due = next.and_then(|_| self.due.take());
        let (Some(span), Some(level)) = (due, self.level.as_ref()) else {
            return Ok(false);
        };
        let replay = &self.shell.replays[span.replay];
        let doc = &self.shell.levels[level.index].doc;
        let mut shown = level.replayed(doc, replay, &span, self.plants.replay_draws_held_state);
        if self.plants.replay_framed_at_held_step {
            let held = level.replayed(doc, replay, &span, true);
            self.screens.replay(&held)?;
            let at = self.screens.posed(span.from, &[]).camera;
            let shot = &mut shown["shots"]["replay"];
            shot["target"] = json!(at.target);
            shot["view_width"] = json!(at.view_width);
            shot["orbit"] =
                json!({"azimuth": at.azimuth, "elevation": at.elevation, "distance": at.distance});
        }
        self.screens.replay(&shown)?;
        self.replaying = Some(Replaying {
            span,
            level: shown,
            shown: 0,
        });
        self.state.start_replay(span.replay, replay.screen);
        self.layer(None);
        Ok(true)
    }

    pub(super) fn end_replay(&mut self) {
        self.replaying = None;
        self.state.end_replay();
        self.layer(None);
    }

    pub(super) fn replayed_row(&mut self) -> Value {
        let (Some(t), Some(r)) = (self.replayed_time(), &self.replaying) else {
            return Value::Null;
        };
        let camera = &self.shell.replays[r.span.replay].camera;
        let Posed { camera: c, values } = self.screens.posed(t, &self.paths);
        let pose = json!({"position": c.position, "target": c.target, "fov": c.fov, "view_width": c.view_width, "roll": c.roll});
        json!({"t": t, "camera": camera, "pose": pose, "values": values})
    }
}
