use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_physics::backend::{Backend, Input, Targets};
use deep_canvas_physics::caps::RAPIER3D;
use deep_canvas_physics::doc::{number_fields, resolved, Character, World};
use deep_canvas_physics::reading::{lean, yaw};
use deep_logic::driver::{Course, Worlds};
use deep_logic::pilot::Path;
use deep_logic::walker::Rides;
use deep_logic::world::Given;
use deep_physics_rapier::Rapier;
use deep_play::beside::Beside;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use super::race::Judge;

const FLICKS: f64 = 705_600_000.0;

fn refused(what: String) -> Value {
    json!({"ok": false, "code": "bad_input", "what": what})
}

pub struct Physics {
    id: String,
    reads: Vec<(String, String)>,
    world: World,
    rapier: Rapier,
    h: i64,
    next: i64,
    pending: BTreeMap<i64, Vec<Input>>,
    fired: Vec<Value>,
    judges: Vec<Judge>,
    judges_before: Vec<Judge>,
    in_scene: Option<Beside>,
}

fn world_of<'a>(document: &'a Value, body: &str) -> Result<(&'a String, &'a Value), Value> {
    document
        .get("worlds")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .find(|(_, w)| w.pointer(&format!("/bodies/{body}")).is_some())
        .ok_or_else(|| {
            refused(format!(
                "the vehicle form's body {body} is in none of the document's worlds"
            ))
        })
}

pub fn course(
    document: &Value,
    play: &Value,
    bot: Option<&Value>,
) -> Result<Option<Course>, Value> {
    let (Some(form), Some(driver)) = (play.get("vehicle"), bot.and_then(|b| b.get("driver")))
    else {
        return Ok(None);
    };
    let body = form.get("body").and_then(Value::as_str).unwrap_or_default();
    let sampled = line_of(document, "driver", driver)?;
    let (_, w) = world_of(document, body)?;
    let world = checked(document, w)?;
    let vehicle = world
        .bodies
        .get(body)
        .and_then(|b| b.vehicle.as_ref())
        .ok_or_else(|| not_vehicle(form, w))?;
    let grip = vehicle
        .wheels
        .values()
        .map(|w| w.grip)
        .fold(f64::INFINITY, f64::min);
    let g = world.gravity.iter().map(|x| x * x).sum::<f64>().sqrt();
    Ok(Some(Course {
        line: sampled.points,
        closed: sampled.closed,
        wheelbase: vehicle.wheelbase(),
        grip,
        g,
    }))
}

fn line_of(
    document: &Value,
    kind_of_bot: &str,
    params: &Value,
) -> Result<deep_canvas_scene3d::curve::Sampled, Value> {
    let line = params
        .get("line")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let item = document.pointer(&format!("/items/{line}"));
    let kind = item.and_then(|i| i.get("kind")).and_then(Value::as_str);
    if kind != Some("curve@1") {
        return Err(refused(format!(
            "the {kind_of_bot} bot's line {line} is {}, not a curve@1",
            kind.map_or("no item of the document".to_string(), |k| format!("a {k}"))
        )));
    }
    deep_canvas_scene3d::curve::sample(&item.expect("a curve")["params"])
        .map_err(|why| refused(format!("the {kind_of_bot} bot's line {line}: {why}")))
}

pub fn path(document: &Value, bot: Option<&Value>) -> Result<Option<Path>, Value> {
    let Some(pilot) = bot.and_then(|b| b.get("pilot")) else {
        return Ok(None);
    };
    let sampled = line_of(document, "pilot", pilot)?;
    Ok(Some(Path {
        points: sampled.points,
        closed: sampled.closed,
    }))
}

fn not_vehicle(form: &Value, w: &Value) -> Value {
    let body = form.get("body").and_then(Value::as_str).unwrap_or_default();
    let kind = w
        .pointer(&format!("/bodies/{body}/kind"))
        .and_then(Value::as_str)
        .unwrap_or("bodiless");
    refused(format!(
        "the vehicle form's body {body} is a {kind} body, not a vehicle body"
    ))
}

fn checked(document: &Value, w: &Value) -> Result<World, Value> {
    let table = &deep_canvas_physics::roles::TABLE;
    deep_physics_rapier::bound::expand(Some(document), w)
        .and_then(|w| deep_canvas_physics::check::check(&w, &RAPIER3D, table))
        .map_err(|r| refused(format!("the vehicle form's world is refused: {r:?}")))
}

fn world_reads(id: &str, document: &Value) -> Vec<(String, String)> {
    let mut one = json!({"worlds": {}});
    one["worlds"][id] = document["worlds"][id].clone();
    deep_logic::play::world_reads(&one)
        .into_iter()
        .filter_map(|name| {
            let mut parts = name.splitn(3, '.').skip(1);
            Some((parts.next()?.to_string(), parts.next()?.to_string()))
        })
        .collect()
}

fn ride_missing(body: &str, what: String) -> Value {
    json!({"ok": false, "code": "play.missing", "name": body, "what": format!("{body}: {what}")})
}

fn character_of(world: &World) -> Option<&Character> {
    world.bodies.values().find_map(|b| b.character.as_ref())
}

fn ride_world<'a>(
    document: &'a Value,
    ride: &Value,
    seatless: bool,
) -> Result<(&'a String, &'a Value), Value> {
    let vehicles: Vec<&str> = ride
        .get("vehicles")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let first = vehicles.first().copied().unwrap_or_default();
    let (id, w) = world_of(document, first).map_err(|_| {
        ride_missing(
            first,
            "it is a body of none of the document's worlds".into(),
        )
    })?;
    let world = checked(document, w)?;
    let board = character_of(&world).map(|c| c.board.clone());
    let seat = board.unwrap_or_default().seat;
    for v in vehicles {
        let Some(body) = world.bodies.get(v) else {
            return Err(ride_missing(v, format!("it is no body of the world {id}")));
        };
        if !seatless && !body.anchors.contains_key(&seat) {
            return Err(ride_missing(
                v,
                format!("the ride names {v}, which has no {seat} anchor a character body boards"),
            ));
        }
    }
    Ok((id, w))
}

pub fn rides(document: &Value, play: &Value, bot: Option<&Value>) -> Result<Rides, Value> {
    let Some(ride) = play.pointer("/space/ride") else {
        return Ok(Rides::default());
    };
    let (_, w) = ride_world(document, ride, true)?;
    let world = checked(document, w)?;
    let character = character_of(&world);
    let board = character.map(|c| c.board.clone()).unwrap_or_default();
    let g = world.gravity.iter().map(|x| x * x).sum::<f64>().sqrt();
    let legs = bot
        .and_then(|b| b.pointer("/walker/to"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|l| l.get("drive"));
    let mut courses = Vec::new();
    for drive in legs {
        let body = drive
            .get("body")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let sampled = line_of(document, "walker", drive)?;
        let vehicle = world
            .bodies
            .get(body)
            .and_then(|b| b.vehicle.as_ref())
            .ok_or_else(|| {
                refused(format!(
                    "the walker bot drives {body}, which is no vehicle body of the ride's world"
                ))
            })?;
        courses.push(Course {
            line: sampled.points,
            closed: sampled.closed,
            wheelbase: vehicle.wheelbase(),
            grip: vehicle
                .wheels
                .values()
                .map(|w| w.grip)
                .fold(f64::INFINITY, f64::min),
            g,
        });
    }
    Ok(Rides {
        courses,
        stands: character.map_or(0.0, |c| c.half_height + c.radius),
        reach: board.reach,
        leave_below: board.leave_below,
    })
}

impl Physics {
    pub fn fields(&self, document: &Value, piece: &mut Value) {
        let items = document.get("items").and_then(Value::as_object);
        let declared = &document["worlds"][self.id.as_str()]["inputs"];
        for (item, i) in items.into_iter().flatten() {
            let Some(list) = i
                .pointer(&format!("/params/fires/{}", self.id))
                .and_then(Value::as_array)
            else {
                continue;
            };
            let inputs: serde_json::Map<String, Value> = list
                .iter()
                .filter_map(Value::as_str)
                .filter_map(|input| {
                    let fields = number_fields(declared.get(input)?);
                    Some((input.to_string(), json!(fields)))
                })
                .collect();
            if let Some(params) = piece.pointer_mut(&format!("/items/{item}/params")) {
                params["fires"][self.id.as_str()] = Value::Object(inputs);
            }
        }
    }

    pub fn of(
        document: &Value,
        play: &Value,
        piece: &Value,
        seatless: bool,
    ) -> Result<Option<Physics>, Value> {
        let races = deep_logic::race::races(piece)?;
        let form = play.get("vehicle").filter(|v| !v.is_null());
        let ride = play.pointer("/space/ride").filter(|v| !v.is_null());
        let (id, w) = match (form, ride, races.first()) {
            (Some(form), _, _) => {
                let body = form.get("body").and_then(Value::as_str).unwrap_or_default();
                let (id, w) = world_of(document, body)?;
                if checked(document, w)?
                    .bodies
                    .get(body)
                    .and_then(|b| b.vehicle.as_ref())
                    .is_none()
                {
                    return Err(not_vehicle(form, w));
                }
                (id, w)
            }
            (None, Some(ride), _) => ride_world(document, ride, seatless)?,
            (None, None, Some(race)) => world_of(document, race.cars[0].body.as_str())?,
            (None, None, None) => return Ok(None),
        };
        let world = checked(document, w)?;
        let mut rapier = Rapier::default();
        rapier.build(&world).map_err(|r| {
            refused(format!(
                "the vehicle form's world {id} doesn't build: {r:?}"
            ))
        })?;
        let bodies = rapier.read().bodies;
        let judges = (races.into_iter())
            .filter(|race| race.world == *id)
            .map(|race| Judge::of(race, &bodies, &world))
            .collect();
        Ok(Some(Physics {
            id: id.clone(),
            reads: world_reads(id, document),
            h: (FLICKS / world.step_rate).round() as i64,
            world,
            rapier,
            next: 0,
            pending: BTreeMap::new(),
            fired: Vec::new(),
            judges,
            judges_before: Vec::new(),
            in_scene: None,
        }))
    }

    pub fn reads_scene(&self) -> bool {
        let w = &self.world;
        let mut motors = w.joints.values().filter_map(|j| j.motor.as_ref());
        w.bodies.values().any(|b| b.follow.is_some())
            || motors.any(|m| m.channel.is_some())
            || w.forces.values().any(|f| f.channel.is_some())
    }

    pub fn step_in_scene(&mut self, worlds: Option<Beside>) {
        self.in_scene = worlds.and_then(|w| w.watching(&self.id));
    }

    pub fn tracks(&self) -> Value {
        json!({ self.id.as_str(): self.fired })
    }

    pub fn raced(&self) -> Option<Value> {
        let cars: Vec<Value> = self.judges.iter().flat_map(Judge::report).collect();
        (!cars.is_empty()).then(|| json!(cars))
    }

    fn reading(&self, t: i64) -> Vec<(String, i64, Given)> {
        let state = self.rapier.read();
        let walkers = self.rapier.characters();
        let drives = self.rapier.drivetrains();
        let reads = self.reads.iter().filter_map(|(from, read)| {
            let name = format!("{}.{from}.{read}", self.id);
            let wing = || state.wings.iter().find(|w| &w.id == from);
            let panel = || state.panels.iter().find(|p| &p.id == from);
            let number = match read.as_str() {
                "dent" => Some(panel()?.deepest),
                "lift" => Some(wing()?.lift_newtons),
                "drag" => Some(wing()?.drag_newtons),
                "alpha" => Some(wing()?.alpha_deg),
                _ => None,
            };
            if let Some(x) = number {
                return Some((name, t, Given::Number(x)));
            }
            let b = state.bodies.iter().find(|b| &b.id == from)?;
            let walker = || walkers.iter().find(|c| &c.id == from);
            let flag = |on: bool| Given::Number(f64::from(u8::from(on)));
            let d = || drives.iter().find(|d| &d.id == from);
            let given = match read.as_str() {
                "pos" => Given::Vector(b.pos.to_vec()),
                "yaw" => Given::Number(yaw(b.rot)),
                "lean" => Given::Number(lean(b.rot)),
                "engine_speed" => Given::Number(d()?.engine_speed?),
                "gear" => Given::Number(f64::from(d()?.gear)),
                "grounded" => flag(walker()?.grounded),
                "sliding" => flag(walker()?.sliding),
                "crouched" => flag(walker()?.crouched),
                "seated" => flag(walker()?.seated.is_some()),
                _ => Given::Number(b.linear.iter().map(|v| v * v).sum::<f64>().sqrt()),
            };
            Some((name, t, given))
        });
        reads.collect()
    }
}

impl Worlds for Physics {
    fn step_to(&mut self, t: i64, fired: &[Value]) -> Result<Vec<(String, i64, Given)>, Value> {
        for f in fired.iter().filter(|f| f["world"] == json!(self.id)) {
            let name = f["input"].as_str().unwrap_or_default();
            let Some(input) = self.world.inputs.get(name) else {
                continue;
            };
            let at = (f["t"].as_i64().unwrap_or(0).max(0) + self.h - 1) / self.h;
            let data = resolved(input, &f["data"], &format!("inputs/{name}/data"))
                .map_err(|r| refused(format!("{name}: {r:?}")))?;
            for target in &input.targets {
                self.fired
                    .push(json!({"step": at, "kind": input.kind, "target": target, "data": data}));
                self.pending.entry(at).or_default().push(Input {
                    kind: input.kind.clone(),
                    target: target.clone(),
                    data: Value::Object(data.clone()),
                });
            }
        }
        if let Some(worlds) = &mut self.in_scene {
            self.judges_before = self.judges.clone();
            let given = worlds.step_to(t, fired)?;
            for (raws, bodies) in worlds.each_step_left() {
                for judge in &mut self.judges {
                    judge.step(t, raws, bodies);
                }
            }
            return Ok(given);
        }
        let mut last = (self.next == 0 && t == 0).then_some(-1);
        while self.next * self.h < t {
            let inputs = self.pending.remove(&self.next).unwrap_or_default();
            self.rapier
                .step(&inputs, &Targets::default())
                .map_err(|r| refused(format!("world {} at step {}: {r:?}", self.id, self.next)))?;
            last = Some(self.next * self.h);
            self.next += 1;
            if !self.judges.is_empty() {
                let (raws, bodies) = (self.rapier.occurrences(), self.rapier.read().bodies);
                for judge in &mut self.judges {
                    judge.step(t, &raws, &bodies);
                }
            }
        }
        Ok(last.map(|t| self.reading(t)).unwrap_or_default())
    }

    fn outputs_read(&self) -> BTreeSet<String> {
        let worlds = self.in_scene.as_ref();
        worlds.map_or_else(BTreeSet::new, Worlds::outputs_read)
    }

    fn write_outputs(&mut self, t: i64, outputs: &[(String, Vec<Value>)]) -> Result<(), Value> {
        let mut worlds = self.in_scene.iter_mut();
        worlds.try_for_each(|w| w.write_outputs(t, outputs))
    }

    fn step_back(&mut self) -> Result<(), Value> {
        self.judges = std::mem::take(&mut self.judges_before);
        let mut worlds = self.in_scene.iter_mut();
        worlds.try_for_each(Worlds::step_back)
    }

    fn hash(&self) -> String {
        if let Some(worlds) = &self.in_scene {
            return worlds.hash();
        }
        let state = format!("{:?}{:?}", self.rapier.canonical(), self.rapier.vehicles());
        format!("{:x}", Sha256::digest(state.as_bytes()))
    }
}
