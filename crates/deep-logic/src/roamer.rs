use deep_canvas_physics::nav::{self, V3};
use serde_json::{json, Value};

use crate::grid_bot::{missing, Iface};
use crate::piece::{h64, Piece};
use crate::track::Given;
use crate::walker::{space_graph, tilt};
use crate::world::World;

const REPEAT: u64 = 95;
const WRITTEN_STEP_M: f64 = 0.25;
const ACTION_ODDS: u64 = 4;

pub struct Roamer {
    pub nodes: Vec<V3>,
    seed: u64,
    round: u64,
    from: i64,
    toward: Option<[f64; 2]>,
    me: usize,
    moves: usize,
    move_right: bool,
    acts: Vec<usize>,
    stick: [i32; 2],
    act: Option<usize>,
    writes_position: bool,
    offset: [f64; 2],
}

impl Roamer {
    pub fn of(
        bot: &Value,
        iface: Option<&Iface>,
        play: Option<&Value>,
        piece: &Piece,
        seed: u64,
        roam: Option<&Value>,
        writes_position: bool,
    ) -> Result<Option<Roamer>, Value> {
        if bot.get("roamer").is_none() {
            return Ok(None);
        }
        let at = |k: &str| roam.and_then(|r| r.get(k));
        let refuse = |what: &str| json!({"ok": false, "code": "bad_input", "what": what});
        let (Some(iface), Some(space)) = (iface, play.and_then(|p| p.get("space"))) else {
            return Err(refuse(
                "the roamer bot plays the space form of a play interface, and the play gives none",
            ));
        };
        if !iface.lists() {
            return Err(missing(
                "legal",
                "the roamer bot acts only through listed rows, and the interface declares no legal list".into(),
            ));
        }
        let named = |k: &str| {
            space
                .get(k)
                .and_then(Value::as_str)
                .and_then(|name| iface.actions.iter().position(|a| a.name == name))
        };
        let Some(moves) = named("move") else {
            return Err(refuse(
                "the roamer bot writes the space form's move action, and the interface declares none",
            ));
        };
        let turns = named("turn");
        let (_, graph) = space_graph(iface, space, piece)?;
        let acts = (0..iface.actions.len())
            .filter(|a| *a != moves && Some(*a) != turns && iface.actions[*a].args == "none")
            .collect();
        Ok(Some(Roamer {
            nodes: graph.nodes.iter().map(nav::floor_point).collect(),
            seed,
            round: at("round").and_then(Value::as_u64).unwrap_or(0),
            from: at("from").and_then(Value::as_i64).unwrap_or(0),
            toward: at("toward").and_then(|t| Some([t.get(0)?.as_f64()?, t.get(1)?.as_f64()?])),
            me: space
                .pointer("/units/self")
                .and_then(Value::as_u64)
                .unwrap_or(0) as usize,
            moves,
            move_right: iface.actions[moves].action.as_deref() == Some("right"),
            acts,
            stick: [0, 0],
            act: None,
            writes_position,
            offset: [0.0, 0.0],
        }))
    }

    fn draw(&self, k: i64) -> u64 {
        let bytes = [
            self.seed.to_le_bytes(),
            self.round.to_le_bytes(),
            k.to_le_bytes(),
        ]
        .concat();
        h64(&bytes)
    }

    pub fn act(&mut self, k: i64, world: &mut World, iface: &Iface) -> Vec<(usize, Option<Given>)> {
        if k < self.from {
            return Vec::new();
        }
        let d = self.draw(k);
        if k == self.from || d % 100 >= REPEAT {
            let turn = ((d >> 8) % 8) as f64 * std::f64::consts::FRAC_PI_4;
            let pick = ((d >> 16) % (ACTION_ODDS * self.acts.len() as u64).max(1)) as usize;
            (self.stick, self.act) = match self.toward.filter(|_| k == self.from) {
                Some(to) => (self.heading(to, world, iface).unwrap_or(self.stick), None),
                None => (tilt(turn.cos(), turn.sin()), self.acts.get(pick).copied()),
            };
        }
        if self.writes_position {
            self.write_position(world, iface);
            return Vec::new();
        }
        let rows = iface.listed(world);
        let listed = |a: usize| rows.iter().any(|r| r[0] as usize == a);
        let mut out = Vec::new();
        if listed(self.moves) {
            out.push((
                self.moves,
                Some(Given::Action {
                    tag: 1,
                    of: u32::from(self.move_right),
                    values: self.stick,
                }),
            ));
        }
        if let Some(a) = self.act.filter(|a| listed(*a)) {
            out.push((a, None));
        }
        out
    }

    fn heading(&self, to: [f64; 2], world: &World, iface: &Iface) -> Option<[i32; 2]> {
        let p = iface.unit(world, "units.pos", self.me)?;
        let (x, z) = (p.get(0)?.as_f64()?, p.get(2)?.as_f64()?);
        let yaw = iface
            .unit(world, "units.yaw", self.me)
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0)
            .to_radians();
        let (dx, dz) = (to[0] - x, to[1] - z);
        Some(tilt(
            -dx * yaw.cos() + dz * yaw.sin(),
            dx * yaw.sin() + dz * yaw.cos(),
        ))
    }

    fn write_position(&mut self, world: &mut World, iface: &Iface) {
        self.offset[0] += WRITTEN_STEP_M * f64::from(self.stick[0]) / 64.0;
        self.offset[1] += WRITTEN_STEP_M * f64::from(self.stick[1]) / 64.0;
        let Some((i, name)) = iface.place("units.pos") else {
            return;
        };
        let Some(at) = world.piece.items[i]
            .write(name)
            .map(|r| r.offset as usize + 24 * self.me)
        else {
            return;
        };
        let Some(bytes) = world.published[i].get_mut(at..at + 24) else {
            return;
        };
        for (n, add) in [(0, self.offset[0]), (2, self.offset[1])] {
            let b = &mut bytes[8 * n..8 * n + 8];
            let v = f64::from_le_bytes(b.try_into().expect("8 bytes")) + add;
            b.copy_from_slice(&v.to_le_bytes());
        }
    }
}
