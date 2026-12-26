use serde_json::{json, Value};

use crate::{replay, sequence, Bent, Measure, Options, Posing, Sequence, Skinned};

const NEAR: f64 = 0.01;
const BEND: f64 = 90.0;
const SAMPLES: u64 = 20_000;

pub fn posed(call: &Value) -> Result<(f64, usize), String> {
    let given = call.get("posed").unwrap_or(&Value::Null);
    let bend = given.get("bend").map_or(Some(BEND), Value::as_f64);
    let samples = given.get("samples").map_or(Some(SAMPLES), Value::as_u64);
    match (bend, samples) {
        (Some(b), Some(n)) if (0.0..=180.0).contains(&b) && n > 0 => Ok((b, n as usize)),
        _ => Err("posed is {bend: 0 to 180 degrees, samples: 1 or more}".into()),
    }
}

pub struct Levels<'a> {
    skin: &'a Skinned,
    measure: Measure<'a>,
    sequence: Sequence,
    samples: usize,
    fits: Option<f64>,
    furthest: usize,
}

pub struct Level {
    pub indices: Vec<u32>,
    pub log: Vec<[u32; 2]>,
    pub error: f64,
    pub bent: Bent,
    pub crossed: usize,
}

impl<'a> Levels<'a> {
    pub fn new(
        skin: &'a Skinned,
        posing: &'a Posing,
        options: &Options<'_>,
        samples: usize,
    ) -> Levels<'a> {
        let sequence = sequence(skin, posing, options);
        Levels {
            skin,
            measure: Measure::new(skin, posing),
            samples,
            fits: options.bends.then_some(options.error),
            furthest: sequence.steps.len() - 1,
            sequence,
        }
    }

    fn step(&mut self, step: usize) -> Level {
        let log = self.sequence.pairs(step).to_vec();
        let indices = replay(&self.skin.indices, &log);
        Level {
            bent: self.measure.level(&indices, self.samples),
            crossed: log.iter().filter(|p| self.skin.crosses(**p)).count(),
            error: self.sequence.steps[step].error,
            indices,
            log,
        }
    }

    pub fn at(&mut self, triangles: usize) -> Level {
        let mut past = self.sequence.reach(triangles).min(self.furthest);
        let level = self.step(past);
        let Some(error) = self.fits.filter(|e| level.bent.posed > *e) else {
            return level;
        };
        let mut within = 0;
        while past - within > 1 {
            let of = |s: usize| self.sequence.steps[s].triangles as f64;
            if of(within) - of(past) <= NEAR * of(past) {
                break;
            }
            let half = of(within).min(2.0 * of(past)) / 2.0 + of(past) / 2.0;
            let middle = self.sequence.reach(half as usize);
            let middle = middle.clamp(within + 1, past - 1);
            match self.step(middle).bent.posed > error {
                true => past = middle,
                false => within = middle,
            }
        }
        self.furthest = within;
        self.step(within)
    }
}

fn number(call: &Value, path: &str) -> Result<f64, String> {
    let found = call.pointer(path).and_then(Value::as_f64);
    found.ok_or(format!("the call gives no number at {path}"))
}

fn count(v: &Value) -> Option<usize> {
    v.as_u64().map(|n| n as usize)
}

fn list<T>(v: &Value, of: impl Fn(&Value) -> Option<T>) -> Result<Vec<T>, String> {
    let rows = v.as_array().into_iter().flatten();
    rows.map(|x| of(x).ok_or(format!("the call holds {x} in a list of numbers")))
        .collect()
}

fn index(v: &Value) -> Option<u32> {
    v.as_u64().and_then(|n| u32::try_from(n).ok())
}

fn bent(skin: &Skinned, b: Bent) -> Value {
    json!({"bind_error": b.bind, "posed_error": b.posed, "worst_joint": skin.joints[b.joint as usize]})
}

fn told(skin: &Skinned, level: &Level) -> Value {
    let mut told = bent(skin, level.bent);
    told["indices"] = json!(level.indices);
    told["log"] = json!(level.log);
    told["error"] = json!(level.error);
    told["cross_joint_collapses"] = json!(level.crossed);
    told
}

pub fn call(call: &Value) -> Result<Value, String> {
    let file = call["glb"]
        .as_str()
        .and_then(deep_canvas::base64::decode)
        .ok_or("the call holds no base64 .glb")?;
    let node = count(&call["node"]).ok_or("the call names no node")?;
    let skin = Skinned::read(&file, node)?;
    let (bend, samples) = posed(call)?;
    let posing = Posing::new(&skin, bend);
    if let Some(levels) = call["measure"].as_array() {
        let mut measure = Measure::new(&skin, &posing);
        let mut measured = Vec::new();
        for level in levels {
            let level = list(level, index)?;
            if level.iter().any(|v| *v as usize >= skin.positions.len()) {
                return Err("a level's index past its positions".into());
            }
            measured.push(bent(&skin, measure.level(&level, samples)));
        }
        return Ok(
            json!({"levels": measured, "dominant": skin.dominant, "joints": skin.joints, "bend": bend}),
        );
    }
    let error = number(call, "/error")?;
    let kept = list(&call["kept"], |row| list(row, Value::as_f64).ok())?;
    let welds = list(&call["welds"], index)?;
    let on = |key: &str| call[key].as_bool() == Some(true);
    let options = Options {
        joint_rule: on("joint_rule"),
        bends: on("bends"),
        lock_border: on("lock_border"),
        error,
        welds: &welds,
        kept: &kept,
    };
    let mut levels = Levels::new(&skin, &posing, &options, samples);
    let mut made = Vec::new();
    match call["targets"].as_array() {
        Some(targets) => {
            for t in targets {
                let target = count(t).ok_or("a target is no count of triangles")?;
                made.push(levels.at(target));
            }
        }
        None => {
            let (growth, gain) = (
                number(call, "/auto/growth")?,
                number(call, "/auto/min_gain")?,
            );
            let most = error.min(number(call, "/auto/max_error")?);
            let mut last = skin.indices.len() / 3;
            while last > 12 {
                let level = levels.at((last as f64 / growth) as usize);
                let triangles = level.indices.len() / 3;
                let saved = 1.0 - triangles as f64 / last as f64;
                let stuck = triangles >= last || saved < gain;
                if stuck || level.bent.posed > most || level.error > most {
                    break;
                }
                last = triangles;
                made.push(level);
            }
        }
    }
    let made: Vec<Value> = made.iter().map(|l| told(&skin, l)).collect();
    Ok(json!({"levels": made}))
}
