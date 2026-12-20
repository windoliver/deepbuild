use deep_canvas_physics::occurrence::{code, Payload, Raw};
use rapier3d::math::Pose;
use rapier3d::prelude::*;

use crate::{v3, Rapier, Twin};

fn row(kind: &str, me: &str, body: &str, payload: Payload) -> Raw {
    Raw {
        kind: code(kind).expect("a physics kind"),
        a: me.into(),
        a_use: None,
        b: Some(body.into()),
        b_use: None,
        payload,
    }
}

fn refused(kind: &str, me: &str, body: &str, why: &'static str) -> Raw {
    row(kind, me, body, Payload::Refused { why })
}

impl Rapier {
    fn anchor_point(&self, body: &str, name: &str) -> Option<Vector> {
        let (h, local) = self.anchors.get(&format!("{body}#{name}"))?;
        Some(*self.world.bodies[*h].position() * v3(*local))
    }

    pub(crate) fn boards(&mut self) {
        for i in 0..self.walkers.len() {
            let leaving = std::mem::take(&mut self.walkers[i].leaving);
            let boarding = self.walkers[i].boarding.take();
            match (self.walkers[i].state.seated.clone(), boarding) {
                (Some(body), _) if leaving => self.leave_seat(i, &body),
                (None, Some(body)) => self.board_body(i, &body),
                _ => {}
            }
        }
    }

    fn board_body(&mut self, i: usize, body: &str) {
        let me = self.walkers[i].state.id.clone();
        let conf = self.walkers[i].conf.board.clone();
        let Some(seat) = self.anchor_point(body, &conf.seat) else {
            let row = refused("board_refused", &me, body, "no_seat");
            self.walked.push(row);
            return;
        };
        let centre = *self.world.colliders[self.walkers[i].collider].position();
        let centre = centre.translation;
        let exits = conf.exits.iter().filter_map(|e| self.anchor_point(body, e));
        let near = std::iter::once(seat)
            .chain(exits)
            .any(|p| (p - centre).length() <= conf.reach as f32);
        if !near {
            self.walked.push(refused("board_refused", &me, body, "far"));
            return;
        }
        let taken = self
            .walkers
            .iter()
            .any(|w| w.state.seated.as_deref() == Some(body));
        if taken {
            self.walked
                .push(refused("board_refused", &me, body, "taken"));
            return;
        }
        if self.twin != Twin::BoardStaysInWorld {
            let c = self.walkers[i].collider;
            self.world.colliders[c].set_enabled(false);
        }
        let ended = self.walkers[i].sit(body);
        self.walked.extend(ended);
        self.walked.push(row("board", &me, body, Payload::None));
    }

    fn exit_pose(&self, i: usize, p: Vector, rot: Rotation) -> Option<Pose> {
        let wk = &self.walkers[i];
        let shape = self.world.colliders[wk.collider].shared_shape().clone();
        let upright = self.about_up(rot);
        let (snap, offset) = (wk.conf.snap as f32, wk.conf.offset as f32);
        let mut to = p;
        if snap > 0.0 {
            let from = Pose::from_parts(p + self.up * snap, upright) * wk.tall;
            if let Some((toi, _)) =
                self.cast(i, shape.as_ref(), &from, -self.up, 2.0 * snap, offset)
            {
                to = p + self.up * (snap - toi);
            }
        }
        let pose = Pose::from_parts(to, upright);
        let at = pose * wk.tall;
        let clear = self.twin == Twin::LeaveFirstExit
            || self
                .walls(i)
                .intersect_shape(at, shape.as_ref())
                .next()
                .is_none();
        clear.then_some(pose)
    }

    fn leave_seat(&mut self, i: usize, body: &str) {
        let me = self.walkers[i].state.id.clone();
        let Some(h) = self.handle_of(body) else {
            return;
        };
        let rb = &self.world.bodies[h];
        let (speed, rot) = (rb.linvel().length(), *rb.rotation());
        let conf = self.walkers[i].conf.board.clone();
        if speed > conf.leave_below as f32 {
            self.walked
                .push(refused("leave_refused", &me, body, "moving"));
            return;
        }
        let exits = conf.exits.iter().filter_map(|e| self.anchor_point(body, e));
        let points: Vec<Vector> = exits.collect();
        let Some(pose) = points.into_iter().find_map(|p| self.exit_pose(i, p, rot)) else {
            self.walked
                .push(refused("leave_refused", &me, body, "blocked"));
            return;
        };
        let wk = &mut self.walkers[i];
        self.world.colliders[wk.collider].set_enabled(true);
        self.world.bodies[wk.body].set_position(pose, true);
        wk.stand();
        self.walked.push(row("leave", &me, body, Payload::None));
    }

    pub(crate) fn seat(&mut self) {
        let dt = self.world.integration_parameters.dt;
        for i in 0..self.walkers.len() {
            let Some(body) = self.walkers[i].state.seated.clone() else {
                continue;
            };
            let (Some(h), Some(seat)) = (
                self.handle_of(&body),
                self.anchor_point(&body, &self.walkers[i].conf.board.seat),
            ) else {
                continue;
            };
            let rot = *self.world.bodies[h].rotation();
            let wk = &mut self.walkers[i];
            if self.twin == Twin::SeatedMoves {
                let jump = wk.set.take().unwrap_or(0.0);
                wk.drift += (v3(wk.state.wants.map(f64::from)) + self.up * jump) * dt;
            }
            let to = Pose::from_parts(seat + wk.drift, rot);
            self.world.bodies[wk.body].set_position(to, true);
        }
    }
}
