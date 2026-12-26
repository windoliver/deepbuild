use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::{gesture, refused, Bound, Plants};
use crate::driver::{Act, Driver, Hold};
use crate::fighter::Fighter;
use crate::grid_bot::{Bot as GridBot, Iface};
use crate::jumper::Jumper;
use crate::piece::Piece;
use crate::pilot::Pilot;
use crate::playmaker::Playmaker;
use crate::roamer::Roamer;
use crate::track::SEAT;
use crate::trained::{policy_of, Trained};
use crate::walker::Walker;
use crate::world::{Entry, Given, World};

const FORMS: [&str; 5] = ["grid", "side", "space", "vehicle", "craft"];
const JOINED: f64 = 4.0;

pub(super) fn parties(bot: Option<&Value>) -> Result<Vec<(u32, &Value)>, Value> {
    let Some(bot) = bot else {
        return Ok(Vec::new());
    };
    let Some(local) = bot.get("local") else {
        return Ok(vec![(1, bot)]);
    };
    let bots = local.as_array().filter(|bots| !bots.is_empty());
    let bots = bots.ok_or_else(|| refused("bad_input", json!("bot.local is a list of bots")))?;
    let alone = |b: &&Value| {
        let kind = ["logic", "model", "local"]
            .iter()
            .find(|k| b.get(**k).is_some());
        kind.filter(|_| policy_of(b).is_none())
    };
    if let Some(kind) = bots.iter().find_map(|b| alone(&b)) {
        let what = format!("a {kind} bot takes no local seat; it plays a piece alone");
        return Err(refused("bad_input", json!(what)));
    }
    Ok((1..).zip(bots).collect())
}

pub(super) fn joins(piece: &Value, bots: &[(u32, &Value)], t: i64) -> Result<Vec<Entry>, Value> {
    let seats = |end: &str| piece.pointer(&format!("/local/players/{end}"))?.as_u64();
    let count = bots.len() as u64;
    let (Some(min), Some(max)) = (seats("min"), seats("max")) else {
        return match count {
            0 | 1 => Ok(Vec::new()),
            _ => Err(refused(
                "bad_input",
                json!(format!(
                    "{count} bots play as local players, and the piece seats none"
                )),
            )),
        };
    };
    if count > 0 && !(min..=max).contains(&count) {
        let what =
            format!("the piece seats {min} to {max} local players, and {count} bots play it");
        return Err(refused("bad_input", json!(what)));
    }
    let joined = |(player, _): &(u32, &Value)| Entry {
        t,
        seq: 0,
        control: SEAT.into(),
        value: Given::Number(JOINED),
        writer: "bot".into(),
        player: *player,
        as_of: None,
        arrived: 0,
    };
    Ok(bots.iter().map(joined).collect())
}

fn play_of(play: &Value, player: u32) -> Value {
    let mut play = play.clone();
    for form in FORMS {
        if let Some(units) = play.pointer_mut(&format!("/{form}/units")) {
            let first = units.get("self").and_then(Value::as_u64).unwrap_or(0);
            units["self"] = json!(first + u64::from(player - 1));
        }
    }
    play
}

pub(super) struct Seated {
    player: u32,
    iface: Option<Iface>,
    pub(super) jumper: Option<Jumper>,
    pub(super) space_walker: Option<Walker>,
    fighter: Option<Fighter>,
    pub(super) roamer: Option<Roamer>,
    driver: Option<Driver>,
    pilot: Option<Pilot>,
    playmaker: Option<Playmaker>,
    walker: Option<GridBot>,
    trained: Option<Trained>,
    chosen: BTreeMap<i64, [i32; 3]>,
    pub(super) legs: Vec<(i64, Value)>,
}

impl Seated {
    pub(super) fn of(
        (bot, player): (&Value, u32),
        call: &Value,
        piece: &Piece,
        stored: &dyn Fn(&str) -> Option<Vec<u8>>,
        seed: u64,
        bound: &Bound,
        plants: Plants,
    ) -> Result<Seated, Value> {
        let seed = seed.wrapping_add(u64::from(player - 1));
        let play = call.get("play").filter(|p| !p.is_null());
        let play = play.map(|p| match player {
            1 => p.clone(),
            _ => play_of(p, player),
        });
        let play = play.as_ref();
        let iface = play
            .map(|p| Iface::of(p, piece, plants.side_pos_takes_vec3))
            .transpose()?;
        let legal_in_place = json!({"legal": {"pick": "seeded", "every": 1}});
        let grid = match policy_of(bot) {
            Some(_) if plants.policy_plays_legal => &legal_in_place,
            _ => bot,
        };
        let mut walker = GridBot::of(grid, iface.as_ref(), seed)?;
        if let Some(w) = walker.as_mut() {
            w.ignores_links = plants.ignores_links;
        }
        let seeds = call.get("seeds").and_then(Value::as_array);
        let seeds: Vec<u64> = (seeds.into_iter().flatten())
            .filter_map(Value::as_u64)
            .collect();
        let trained = match plants.policy_plays_legal {
            true => None,
            false => Trained::of(bot, play, piece, stored, seed, &seeds)?,
        };
        let models = bot.get("model").is_some();
        if models && iface.is_none() {
            return Err(refused(
                "bad_input",
                json!("a model bot plays a play interface's listed rows, and the play gives none"),
            ));
        }
        let rows = call.get("rows").and_then(Value::as_array);
        let chosen = (rows.filter(|_| models).into_iter().flatten())
            .filter_map(|r| {
                let n: Vec<i64> = r.as_array()?.iter().filter_map(Value::as_i64).collect();
                (n.len() == 4).then(|| (n[0], [n[1] as i32, n[2] as i32, n[3] as i32]))
            })
            .collect();
        let named = iface.as_ref();
        Ok(Seated {
            player,
            jumper: Jumper::of(bot, named, play, piece, seed, plants.jumper)?,
            space_walker: Walker::of(bot, named, play, piece, seed, (&bound.rides, plants.walker))?,
            fighter: Fighter::of(bot, named, play, piece, seed, plants.fighter)?,
            roamer: Roamer::of(
                bot,
                named,
                play,
                piece,
                seed,
                call.get("roam"),
                plants.roamer_writes_position,
            )?,
            driver: Driver::of(
                bot,
                named,
                play,
                piece,
                seed,
                bound.course.as_ref(),
                plants.driver,
            )?,
            pilot: Pilot::of(
                bot,
                named,
                play,
                piece,
                seed,
                bound.path.as_ref(),
                plants.pilot,
            )?,
            playmaker: Playmaker::of(bot, named, play, piece, seed, plants.playmaker)?,
            walker,
            trained,
            chosen,
            iface,
            legs: Vec::new(),
        })
    }

    pub(super) fn act(
        &mut self,
        (k, step, first, until): (i64, i64, i64, i64),
        world: &mut World,
        controls: &Value,
        plants: Plants,
    ) -> Result<(), Value> {
        let player = self.player;
        let Some(iface) = self.iface.as_ref() else {
            return Ok(());
        };
        if let Some(j) = self.jumper.as_mut().filter(|_| k + 1 < until) {
            let emit =
                |w: &mut World, k: i64, acts: &[(usize, Option<[i32; 2]>)]| -> Result<(), Value> {
                    for &(a, stick) in acts {
                        let action = &iface.actions[a];
                        let values = match stick {
                            None => gesture(controls, action, [a as i32, 0, 0], plants),
                            Some(values) => {
                                let of = u32::from(action.action.as_deref() == Some("right"));
                                vec![Given::Action { tag: 1, of, values }]
                            }
                        };
                        for value in values {
                            let seq = w.track.get(&action.control).map_or(0, Vec::len) as u32;
                            w.append(Entry {
                                t: (k + 1) * step,
                                seq,
                                control: action.control.clone(),
                                value,
                                writer: "bot".into(),
                                player,
                                as_of: None,
                                arrived: 0,
                            })?;
                        }
                    }
                    Ok(())
                };
            let copier = crate::jumper::Copier { step, emit: &emit };
            let acts = j.act(k, world, iface, &copier);
            emit(world, k, &acts)?;
        }
        let mut acts = Vec::new();
        if let Some(w) = self.space_walker.as_mut().filter(|_| k + 1 < until) {
            acts.extend(w.act(k, world, iface));
            let leg = w.leg();
            if self.legs.last().is_none_or(|(_, l)| *l != leg) {
                self.legs.push((k, leg));
            }
        }
        if let Some(f) = self.fighter.as_mut().filter(|_| k + 1 < until) {
            acts.extend(f.act(k, world, iface));
        }
        if let Some(r) = self.roamer.as_mut().filter(|_| k + 1 < until) {
            acts.extend(r.act(k, world, iface));
        }
        if let Some(p) = self.playmaker.as_mut().filter(|_| k + 1 < until) {
            acts.extend(p.act(k, world, iface, controls));
        }
        let mut held = Vec::new();
        if let Some(w) = self.space_walker.as_mut() {
            held.append(&mut w.held);
        }
        if let Some(d) = self.driver.as_mut().filter(|_| k + 1 < until) {
            held.extend(d.act(world, iface));
        }
        if let Some(p) = self.pilot.as_mut().filter(|_| k + 1 < until) {
            held.extend(p.act(world, iface));
        }
        for act in held {
            match act {
                Act::Stick(a, given) => acts.push((a, Some(*given))),
                Act::Hold(a, Hold::Press) => acts.push((a, None)),
                Act::Hold(a, Hold::Release) => {
                    let pressed = gesture(controls, &iface.actions[a], [a as i32, 0, 0], plants);
                    acts.extend(pressed.into_iter().map(|g| match g {
                        Given::Action { tag: 0, of, values } => {
                            (a, Some(Given::Action { tag: 3, of, values }))
                        }
                        other => (a, Some(other)),
                    }));
                }
            }
        }
        for (a, given) in acts {
            let action = &iface.actions[a];
            let values = match given {
                None => gesture(controls, action, [a as i32, 0, 0], plants),
                Some(value) => vec![value],
            };
            for value in values {
                let seq = world.track.get(&action.control).map_or(0, Vec::len) as u32;
                world.append(Entry {
                    t: (k + 1) * step,
                    seq,
                    control: action.control.clone(),
                    value,
                    writer: "bot".into(),
                    player,
                    as_of: None,
                    arrived: 0,
                })?;
            }
        }
        let row = match (self.walker.as_mut(), self.trained.as_mut()) {
            (Some(b), _) => b.act(k, world, iface),
            (None, Some(t)) => t.act(k, world, iface),
            (None, None) => self
                .chosen
                .get(&(k - first))
                .copied()
                .filter(|r| iface.listed(world).contains(r)),
        };
        if k + 1 < until {
            if let Some(row) = row {
                for value in gesture(controls, &iface.actions[row[0] as usize], row, plants) {
                    let control = iface.actions[row[0] as usize].control.clone();
                    let seq = world.track.get(&control).map_or(0, Vec::len) as u32;
                    world.append(Entry {
                        t: (k + 1) * step,
                        seq,
                        control,
                        value,
                        writer: "bot".into(),
                        player,
                        as_of: None,
                        arrived: 0,
                    })?;
                }
            }
        }
        Ok(())
    }
}
