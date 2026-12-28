use deep_canvas_physics::backend::BodyState;
use deep_canvas_physics::doc::{bounds, World};
use deep_canvas_physics::occurrence::{Payload, Raw};
use deep_logic::race::Race;
use serde_json::{json, Value};

use super::Plant;

const STILL: f64 = 1.0;

#[derive(Clone)]
struct Seen {
    half_width: f64,
    s: f64,
    gone: f64,
    speed: f64,
    laps: Vec<i64>,
    off: Value,
    ram: Value,
}

#[derive(Clone)]
pub struct Judge {
    race: Race,
    cars: Vec<Seen>,
}

fn speed(b: &BodyState) -> f64 {
    b.linear.iter().map(|v| v * v).sum::<f64>().sqrt()
}

impl Judge {
    pub fn of(race: Race, bodies: &[BodyState], world: &World) -> Judge {
        let cars = (race.cars.iter())
            .map(|c| {
                let body = bodies.iter().find(|b| b.id == c.body);
                let shapes = world.bodies.get(&c.body).map(|b| &b.shapes[..]);
                let box_of = shapes.and_then(|s| bounds(&world.shapes, s));
                Seen {
                    half_width: box_of.map_or(0.0, |(lo, hi)| lo[0].abs().max(hi[0].abs())),
                    s: body.map_or(0.0, |b| race.nearest([b.pos[0], b.pos[2]]).1),
                    gone: 0.0,
                    speed: body.map_or(0.0, speed),
                    laps: Vec::new(),
                    off: Value::Null,
                    ram: Value::Null,
                }
            })
            .collect();
        Judge { race, cars }
    }

    fn rams(&mut self, k: i64, raws: &[Raw]) {
        let at = |id: &str| self.race.cars.iter().position(|c| c.body == id);
        let hits: Vec<(usize, usize)> = (raws.iter())
            .filter(|r| matches!(r.payload, Payload::Hit { .. }))
            .filter_map(|r| Some((at(&r.a)?, at(r.b.as_deref()?)?)))
            .flat_map(|(a, b)| [(a, b), (b, a)])
            .collect();
        for (me, other) in hits {
            let ahead = self.race.ahead(self.cars[me].s, self.cars[other].s) > 0.0;
            if ahead && self.cars[other].speed < STILL && self.cars[me].ram.is_null() {
                self.cars[me].ram = json!({"step": k, "car": self.race.cars[other].body});
            }
        }
    }

    pub fn step(&mut self, t: i64, raws: &[Raw], bodies: &[BodyState]) {
        let k = t / self.race.step;
        self.rams(k, raws);
        for (car, seen) in self.race.cars.iter().zip(&mut self.cars) {
            let Some(b) = bodies.iter().find(|b| b.id == car.body) else {
                continue;
            };
            let (off, s) = self.race.nearest([b.pos[0], b.pos[2]]);
            seen.gone += self.race.ahead(seen.s, s);
            seen.s = s;
            seen.speed = speed(b);
            if seen.gone >= self.race.length * (seen.laps.len() + 1) as f64 {
                seen.laps.push(k);
            }
            let most = 0.5 * self.race.width - seen.half_width;
            if off > most && seen.off.is_null() {
                seen.off = json!({"step": k, "by": off, "most": most});
            }
        }
    }

    pub fn report(&self) -> Vec<Value> {
        (self.race.cars.iter().zip(&self.cars))
            .map(|(car, seen)| json!({"body": car.body, "off": seen.off, "ram": seen.ram, "laps": seen.laps}))
            .collect()
    }
}

pub fn planted(piece: &mut Value, plant: Plant) {
    let Some(name) = plant.race_library() else {
        return;
    };
    let interface = "race.lib@1";
    let packs = deep_logic::first_party::packs();
    let Some(asset) =
        (packs.iter()).find_map(|p| p["interfaces"][interface]["plants"][name].as_str())
    else {
        return;
    };
    let label = format!("{name}@1.0.0");
    for (_, item) in piece["items"].as_object_mut().into_iter().flatten() {
        let links = item
            .pointer_mut("/params/links")
            .and_then(Value::as_array_mut);
        for link in links.into_iter().flatten() {
            if (link["name"].as_str()).is_some_and(|n| n.starts_with("race.line@")) {
                *link = json!({"name": label, "asset": asset});
            }
        }
    }
    let library = json!({"asset": asset, "exports": ["step"], "implements": [interface]});
    let pack = json!({"name": "plants", "version": "1.0.0", "origin": "installed", "libs": {label: library}});
    match piece["packs"].as_array_mut() {
        Some(held) => held.push(pack),
        None => piece["packs"] = json!([pack]),
    }
    piece["assets"][asset] = deep_logic::first_party::assets()[asset].clone();
}
