use serde_json::{json, Value};

use crate::grid_bot::{missing, Action, Iface};
use crate::piece::Piece;
use crate::play::{self, gesture};
use crate::point;
use crate::track::Given;
use crate::world::World;

mod plan;

pub use plan::Plants;
use plan::{Act, Listed, Plan, Seen, Skill, Unit, V2};

const FLICKS: f64 = 705_600_000.0;

struct Acts {
    moves: usize,
    pass: usize,
    shoot: usize,
    tackle: usize,
    switch: usize,
}

pub struct Playmaker {
    side: i64,
    acts: Acts,
    stick: u32,
    plan: Plan,
}

fn refuse(what: String) -> Value {
    json!({"ok": false, "code": "bad_input", "what": what})
}

fn flat(v: &Value) -> Option<V2> {
    let n: Vec<f64> = v.as_array()?.iter().filter_map(Value::as_f64).collect();
    (n.len() == 3).then(|| [n[0], n[2]])
}

fn skill(params: &Value, step: f64) -> Result<Skill, Value> {
    let get = |field: &str, default: f64| match params.get(field) {
        None => Ok(default),
        Some(v) => v.as_f64().filter(|n| *n >= 0.0).ok_or_else(|| {
            refuse(format!(
                "the playmaker bot's {field} is a number of 0 or more, not {v}"
            ))
        }),
    };
    Ok(Skill {
        reaction: (get("reaction", 0.25)? / step).ceil() as i64,
        pass_error: get("pass_error", 3.0)?,
        shot_range: get("shot_range", 25.0)?,
        max_turn: get("max_turn", 30.0)?,
    })
}

fn posts(form: &Value, defends: i64) -> Result<[V2; 2], Value> {
    let corner = |k: &str| flat(form.pointer(&format!("/goals/{defends}/{k}"))?);
    let (Some(a), Some(b)) = (corner("min"), corner("max")) else {
        return Err(refuse(format!(
            "the team form's goals.{defends} is no box of two corners"
        )));
    };
    let line = if a[0].abs() < b[0].abs() { a[0] } else { b[0] };
    Ok([[line, a[1]], [line, b[1]]])
}

impl Playmaker {
    pub fn of(
        bot: Option<&Value>,
        iface: Option<&Iface>,
        play: Option<&Value>,
        piece: &Piece,
        seed: u64,
        plants: Plants,
    ) -> Result<Option<Playmaker>, Value> {
        let Some(params) = bot.and_then(|b| b.get("playmaker")) else {
            return Ok(None);
        };
        let (Some(iface), Some(form)) = (iface, play.and_then(|p| p.get("team"))) else {
            return Err(refuse(
                "the playmaker bot plays the team form of a play interface, and the play gives none"
                    .into(),
            ));
        };
        if !iface.lists() {
            return Err(missing(
                "legal",
                "the playmaker bot acts only through listed rows, and the interface declares no legal list".into(),
            ));
        }
        let action = |field: &str, args: &str| -> Result<usize, Value> {
            let name = form.get(field).and_then(Value::as_str).unwrap_or_default();
            let found = iface.actions.iter().position(|a| a.name == name);
            found
                .filter(|a| iface.actions[*a].args == args)
                .ok_or_else(|| {
                    refuse(format!(
                        "the team form's {field} {name} is no action whose args is {args}"
                    ))
                })
        };
        let side = params
            .get("side")
            .and_then(Value::as_i64)
            .filter(|s| (1..=2).contains(s))
            .ok_or_else(|| refuse("the playmaker bot's side is 1 or 2".into()))?;
        let item = iface
            .publisher("units.pos")
            .ok_or_else(|| refuse("the team form names no units.pos".into()))?;
        let acts = Acts {
            moves: action("move", "stick")?,
            pass: action("pass", "row")?,
            shoot: action("shoot", "point")?,
            tackle: action("tackle", "none")?,
            switch: action("switch", "none")?,
        };
        Ok(Some(Playmaker {
            side,
            stick: u32::from(iface.actions[acts.moves].action.as_deref() == Some("right")),
            acts,
            plan: Plan::new(
                posts(form, 3 - side)?,
                skill(params, piece.items[item].step as f64 / FLICKS)?,
                seed,
                plants,
            ),
        }))
    }

    fn see(&self, world: &World, iface: &Iface) -> Option<Seen> {
        let read = |label: &str| iface.array(world, label).unwrap_or_default();
        let (side, alive) = (read("units.side"), read("units.alive"));
        let is = |of: &[Value], u: usize| of.get(u).and_then(Value::as_i64);
        let units = read("units.pos")
            .iter()
            .enumerate()
            .map(|(u, p)| {
                Some(Unit {
                    at: flat(p)?,
                    ours: is(&side, u) == Some(self.side),
                    alive: is(&alive, u) != Some(0),
                })
            })
            .collect::<Option<Vec<Unit>>>()?;
        let index = |of: &[Value], u: usize| usize::try_from(is(of, u)?).ok();
        let me = index(&read("controlled"), self.side as usize - 1)?;
        units.get(me).filter(|u| u.alive)?;
        Some(Seen {
            me,
            ball: flat(read("ball.pos").first()?)?,
            rolls: flat(read("ball.vel").first()?)?,
            holder: index(&read("ball.holder"), 0),
            units,
        })
    }

    fn listed(&self, world: &World, iface: &Iface) -> Listed {
        let rows = iface.listed(world);
        let has = |a: usize| rows.iter().any(|r| r[0] as usize == a);
        Listed {
            moves: has(self.acts.moves),
            passes: rows
                .iter()
                .filter(|r| r[0] as usize == self.acts.pass)
                .filter_map(|r| usize::try_from(r[1]).ok())
                .collect(),
            shoot: has(self.acts.shoot),
            tackle: has(self.acts.tackle),
            switch: has(self.acts.switch),
        }
    }

    pub fn act(
        &mut self,
        k: i64,
        world: &World,
        iface: &Iface,
        controls: &Value,
    ) -> Vec<(usize, Option<Given>)> {
        let Some(seen) = self.see(world, iface) else {
            return Vec::new();
        };
        let listed = self.listed(world, iface);
        let aims = |[x, z]: V2| {
            let shoot: &Action = &iface.actions[self.acts.shoot];
            point::gesture(
                &controls[&shoot.control],
                shoot,
                false,
                ("ground", json!([x, 0.0, z])),
            )
        };
        let given = |act: Act| match act {
            Act::Move(values) => {
                let (tag, of) = (1, self.stick);
                vec![(self.acts.moves, Some(Given::Action { tag, of, values }))]
            }
            Act::Pass(u) => {
                let pass = self.acts.pass;
                gesture(
                    controls,
                    &iface.actions[pass],
                    [pass as i32, u as i32, 0],
                    play::Plants::default(),
                )
                .into_iter()
                .map(|g| (pass, Some(g)))
                .collect()
            }
            Act::Shoot(at) => aims(at)
                .into_iter()
                .map(|g| (self.acts.shoot, Some(g)))
                .collect(),
            Act::Tackle => vec![(self.acts.tackle, None)],
            Act::Switch => vec![(self.acts.switch, None)],
        };
        let acts = self.plan.act(k, &seen, &listed);
        acts.into_iter().flat_map(given).collect()
    }
}
