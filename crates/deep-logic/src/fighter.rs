use std::collections::BTreeMap;

use deep_canvas_physics::nav::V3;
use serde_json::{json, Value};

use crate::grid_bot::Iface;
use crate::piece::{h64, Piece};
use crate::sight::Level;
use crate::track::Given;
use crate::walker::{self, Walker};
use crate::world::World;

const F: i64 = 705_600_000;
const SIXTY_HZ: i64 = F / 60;

#[derive(Clone, Copy, Debug, Default)]
pub struct Plants {
    pub skips_sight: bool,
    pub reaction_in_steps: bool,
    pub error_by_step: bool,
    pub ignores_listing: bool,
}

pub struct Fighter {
    walker: Walker,
    level: Level,
    eye: f64,
    centre: f64,
    fire: usize,
    turns: usize,
    rate: f64,
    pitched: bool,
    me: usize,
    seed: u64,
    reaction: i64,
    error: f64,
    max_turn: f64,
    cone: f64,
    cadence: i64,
    fov: f64,
    range: f64,
    step: i64,
    shots: u64,
    drawn: Option<(f64, f64)>,
    last_fire: Option<i64>,
    since: BTreeMap<usize, i64>,
    plants: Plants,
}

fn wrap(deg: f64) -> f64 {
    let d = deg.rem_euclid(360.0);
    if d > 180.0 {
        d - 360.0
    } else {
        d
    }
}

fn number(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_bool().map(f64::from))
}

fn vec3(v: &Value) -> Option<V3> {
    let a = v.as_array()?;
    Some([
        a.first()?.as_f64()?,
        a.get(1)?.as_f64()?,
        a.get(2)?.as_f64()?,
    ])
}

fn facing(yaw: f64, pitch: f64) -> V3 {
    let (y, p) = (yaw.to_radians(), pitch.to_radians());
    [y.sin() * p.cos(), p.sin(), y.cos() * p.cos()]
}

fn angle(a: V3, b: V3) -> f64 {
    let la = (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt();
    let lb = (b[0] * b[0] + b[1] * b[1] + b[2] * b[2]).sqrt();
    ((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb))
        .clamp(-1.0, 1.0)
        .acos()
        .to_degrees()
}

fn aim(d: V3, error: (f64, f64), pitched: bool) -> (f64, f64) {
    let pitch = if pitched {
        d[1].atan2(d[0].hypot(d[2])).to_degrees() + error.1
    } else {
        0.0
    };
    (d[0].atan2(d[2]).to_degrees() + error.0, pitch)
}

fn look(from: (f64, f64), to: (f64, f64), max_turn: f64, rate: f64) -> [i32; 2] {
    let turn_yaw = wrap(to.0 - from.0).clamp(-max_turn, max_turn);
    let turn_pitch = (to.1 - from.1).clamp(-max_turn, max_turn);
    [
        (-turn_yaw / rate).round() as i32,
        (-turn_pitch / rate).round() as i32,
    ]
}

pub fn aim_error(seed: u64, n: i64, sd: f64) -> (f64, f64) {
    let draw = |part: u8| {
        let mut b = [seed.to_le_bytes(), n.to_le_bytes()].concat();
        b.push(part);
        (h64(&b) >> 11) as f64 / (1u64 << 53) as f64
    };
    let r = (-2.0 * (1.0 - draw(0)).ln()).sqrt() * sd;
    let turn = std::f64::consts::TAU * draw(1);
    (r * turn.cos(), r * turn.sin())
}

impl Fighter {
    pub fn of(
        bot: &Value,
        iface: Option<&Iface>,
        play: Option<&Value>,
        piece: &Piece,
        seed: u64,
        plants: Plants,
    ) -> Result<Option<Fighter>, Value> {
        let Some(params) = bot.get("fighter") else {
            return Ok(None);
        };
        let refuse = |what: String| json!({"ok": false, "code": "bad_input", "what": what});
        let (Some(iface), Some(space)) = (iface, play.and_then(|p| p.get("space"))) else {
            return Err(refuse(
                "the fighter bot plays the space form of a play interface, and the play gives none"
                    .into(),
            ));
        };
        let combat = space.get("combat").unwrap_or(&Value::Null);
        let fire = combat
            .get("fire")
            .and_then(Value::as_str)
            .ok_or_else(|| refuse("the fighter bot fires through the space form's combat.fire, and the interface declares none".into()))?;
        let fire = iface
            .actions
            .iter()
            .position(|a| a.name == fire)
            .ok_or_else(|| refuse(format!("the space form's combat.fire names the action {fire}, which the interface doesn't declare")))?;
        let sight = combat
            .get("sight")
            .ok_or_else(|| refuse("the fighter bot sees through the space form's combat.sight, and the interface declares none".into()))?;
        let walker_params = json!({"walker": {"to": params.get("to").cloned().unwrap_or(json!([])), "max_turn": params.get("max_turn").cloned().unwrap_or(json!(30.0))}});
        let walker = Walker::of(
            &walker_params,
            Some(iface),
            play,
            piece,
            seed,
            (&walker::Rides::default(), walker::Plants::default()),
        )?
        .ok_or_else(|| refuse("the fighter bot walks as the walker does".into()))?;
        let (item, graph) = walker::space_graph(iface, space, piece)?;
        let sha = sight
            .get("shapes")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let bytes = piece.items[item]
            .assets
            .iter()
            .find(|(s, _)| s == sha)
            .map(|(_, b)| b)
            .ok_or_else(|| refuse(format!("combat.sight.shapes is {sha}, and the logic item {} that publishes units.pos names no such asset", piece.items[item].id)))?;
        let level = Level::of(bytes).map_err(|w| refuse(format!("combat.sight.shapes: {w}")))?;
        let now = deep_canvas_physics::nav::graph_source(&graph);
        if level.source != now {
            return Err(
                json!({"ok": false, "code": "nav.stale", "asset_source": level.source, "source": now,
                "what": format!("combat.sight.shapes is stale: its source is {}, and the world's static shapes hash to {now} now; bake it again", level.source)}),
            );
        }
        let turns = walker.turns();
        let rate = walker.look_rate().ok_or_else(|| {
            refuse(
                "the fighter bot aims with a look, and the space form's turn takes a stick".into(),
            )
        })?;
        let f = |k: &str, d: f64| params.get(k).and_then(Value::as_f64).unwrap_or(d);
        let m = |k: &str, d: f64| sight.get(k).and_then(Value::as_f64).unwrap_or(d);
        let step = piece.items[item].step;
        let flicks = |s: f64| (s * F as f64).round() as i64;
        let reaction = f("reaction", 0.3);
        let (error, cone, cadence, fov, range) = (
            f("error", 2.0),
            f("fire_cone", 2.0),
            f("cadence", 0.1),
            f("fov", 90.0),
            f("range", 50.0),
        );
        if reaction < 0.0
            || error < 0.0
            || cone <= 0.0
            || cadence < 0.0
            || fov <= 0.0
            || range <= 0.0
        {
            return Err(refuse("a fighter bot's reaction, error and cadence are 0 or more, and its fire_cone, fov and range above 0".into()));
        }
        Ok(Some(Fighter {
            walker,
            level,
            eye: m("eye", 1.6),
            centre: m("centre", 0.9),
            fire,
            turns,
            rate,
            pitched: iface.publisher("units.pitch").is_some(),
            me: space
                .pointer("/units/self")
                .and_then(Value::as_u64)
                .unwrap_or(0) as usize,
            seed,
            reaction: {
                let per = if plants.reaction_in_steps {
                    SIXTY_HZ
                } else {
                    step
                };
                (flicks(reaction) + per - 1).div_euclid(per)
            },
            error,
            max_turn: f("max_turn", 30.0),
            cone,
            cadence: flicks(cadence),
            fov,
            range,
            step,
            shots: 0,
            drawn: None,
            last_fire: None,
            since: BTreeMap::new(),
            plants,
        }))
    }

    fn visible(&self, world: &World, iface: &Iface, eye: V3, yaw: f64) -> Vec<(usize, V3, f64)> {
        let at = |label: &str| iface.array(world, label).unwrap_or_default();
        let (pos, alive, side) = (at("units.pos"), at("units.alive"), at("units.side"));
        let mine = side.get(self.me).and_then(number);
        let mut out = Vec::new();
        for (j, p) in pos.iter().enumerate() {
            let Some(p) = vec3(p).filter(|_| j != self.me) else {
                continue;
            };
            let living = alive.get(j).and_then(number).is_none_or(|a| a != 0.0);
            if !living || side.get(j).and_then(number) == mine {
                continue;
            }
            let c = [p[0], p[1] + self.centre, p[2]];
            let d = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]];
            let dist = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
            if dist > self.range || wrap(d[0].atan2(d[2]).to_degrees() - yaw).abs() > self.fov / 2.0
            {
                continue;
            }
            if !self.plants.skips_sight && self.level.blocks(eye, c) {
                continue;
            }
            out.push((j, c, dist));
        }
        out
    }

    pub fn act(&mut self, k: i64, world: &World, iface: &Iface) -> Vec<(usize, Option<Given>)> {
        let Some(p) = iface
            .unit(world, "units.pos", self.me)
            .as_ref()
            .and_then(vec3)
        else {
            return Vec::new();
        };
        let read = |label: &str| iface.unit(world, label, self.me).as_ref().and_then(number);
        if read("units.alive") == Some(0.0) {
            return Vec::new();
        }
        let (yaw, pitch) = (
            read("units.yaw").unwrap_or(0.0),
            read("units.pitch").unwrap_or(0.0),
        );
        let eye = [p[0], p[1] + self.eye, p[2]];
        let seen = self.visible(world, iface, eye, yaw);
        self.since.retain(|j, _| seen.iter().any(|s| s.0 == *j));
        for s in &seen {
            self.since.entry(s.0).or_insert(k);
        }
        let Some(&(target, c, _)) = seen
            .iter()
            .min_by(|a, b| a.2.total_cmp(&b.2).then(a.0.cmp(&b.0)))
        else {
            return self.walker.act(k, world, iface);
        };
        let rows = iface.listed(world);
        let listed = |a: usize| rows.iter().any(|r| r[0] as usize == a);
        let mut out = Vec::new();
        if listed(self.walker.moves()) {
            self.walker.send(&mut out, [0, 0]);
        }
        let d = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]];
        let n = if self.plants.error_by_step {
            k
        } else {
            self.shots as i64
        };
        let (e_yaw, e_pitch) = *self
            .drawn
            .get_or_insert_with(|| aim_error(self.seed, n, self.error));
        let (aim_yaw, aim_pitch) = aim(d, (e_yaw, e_pitch), self.pitched);
        let units = look((yaw, pitch), (aim_yaw, aim_pitch), self.max_turn, self.rate);
        if units != [0, 0] && listed(self.turns) {
            out.push((
                self.turns,
                Some(Given::Action {
                    tag: 2,
                    of: 0,
                    values: units,
                }),
            ));
        }
        let ready = k - self.since[&target] >= self.reaction;
        let cooled = self
            .last_fire
            .is_none_or(|t| (k - t) * self.step >= self.cadence);
        let on = angle(facing(yaw, pitch), facing(aim_yaw, aim_pitch)) <= self.cone;
        if ready && cooled && on && (self.plants.ignores_listing || listed(self.fire)) {
            out.push((self.fire, None));
            self.shots += 1;
            self.drawn = None;
            self.last_fire = Some(k);
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::{aim, look};

    #[test]
    fn an_enemy_above_the_eye_pitches_the_look_up_with_a_negative_dy_and_an_unpitched_form_sends_none(
    ) {
        let above = [0.0, 3.0, 4.0];
        let pitched = aim(above, (0.0, 0.0), true);
        assert!((pitched.1 - 36.8699).abs() < 1e-3, "{pitched:?}");
        assert_eq!(look((0.0, 0.0), pitched, 90.0, 0.1), [0, -369]);
        assert_eq!(
            look((0.0, 0.0), aim(above, (0.0, 0.0), false), 90.0, 0.1),
            [0, 0]
        );
        assert_eq!(look((0.0, 50.0), pitched, 10.0, 0.1), [0, 100]);
    }
}
