use deep_canvas_physics::{doc, roles};
use serde_json::{json, Map, Value};

pub const MOST_CARS: usize = 16;
pub const MOST_POINTS: usize = 7_680;
const SPACING: f64 = 0.5;
const FLICKS: f64 = 705_600_000.0;
const HEAD: usize = 40;
const CAR: usize = 64;
const LARGER_THAN_ANY: [f64; 3] = [1e6; 3];

#[derive(Clone, Debug)]
pub struct Car {
    pub body: String,
    pub skill: f64,
    pub drive_max: f64,
    pub brake_max: f64,
    pub line_error: f64,
    pub wheelbase: f64,
    pub grip: f64,
    pub steer_max: f64,
}

#[derive(Clone, Debug)]
pub struct Race {
    pub world: String,
    pub points: Vec<[f64; 2]>,
    pub closed: bool,
    pub length: f64,
    pub width: f64,
    pub cars: Vec<Car>,
    pub step: i64,
    pub bytes: Vec<u8>,
}

fn refusal(what: String, extra: Value) -> Value {
    let mut out = json!({"rule": "race", "what": what});
    if let (Some(o), Value::Object(e)) = (out.as_object_mut(), extra) {
        o.extend(e);
    }
    out
}

fn number(v: &Value, key: &str) -> Option<f64> {
    v.get(key)?.as_f64().filter(|x| x.is_finite())
}

fn unknown<'a>(v: &'a Value, known: &[&str]) -> Option<&'a String> {
    v.as_object()?.keys().find(|k| !known.contains(&k.as_str()))
}

pub(crate) fn parts(form: &Value, piece: &mut Value) {
    let races: Vec<Value> = piece["items"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(_, i)| i.pointer("/params/race").cloned())
        .collect();
    let mut worlds = Map::new();
    for race in &races {
        let line = race["line"].as_str().unwrap_or_default();
        if let Some(item) = (form["items"].get(line)).filter(|i| i["kind"] == "curve@1") {
            piece["items"][line] = json!({"kind": "curve@1", "params": item["params"]});
        }
        for (id, world) in form["worlds"].as_object().into_iter().flatten() {
            let holds = |car: &Value| {
                (car["body"].as_str()).is_some_and(|b| world["bodies"].get(b).is_some())
            };
            if race["cars"].as_array().into_iter().flatten().any(holds) {
                worlds.insert(id.clone(), world.clone());
            }
        }
    }
    if !worlds.is_empty() {
        piece["worlds"] = Value::Object(worlds);
    }
}

fn course(points: &[[f64; 3]], closed: bool) -> (Vec<[f64; 2]>, f64) {
    let mut path: Vec<[f64; 2]> = points.iter().map(|p| [p[0], p[2]]).collect();
    if closed {
        path.extend(path.first().copied());
    }
    let mut ends = vec![0.0];
    for w in path.windows(2) {
        ends.push(ends[ends.len() - 1] + (w[1][0] - w[0][0]).hypot(w[1][1] - w[0][1]));
    }
    let length = ends[ends.len() - 1];
    let spans = (length / SPACING - 1e-9).ceil().max(0.0) as usize;
    let mut from = 0;
    let sampled = (0..spans + usize::from(!closed))
        .map(|i| {
            let s = length * i as f64 / spans.max(1) as f64;
            while from + 2 < path.len() && ends[from + 1] < s {
                from += 1;
            }
            let (a, b) = (path[from], path[(from + 1).min(path.len() - 1)]);
            let span = ends[(from + 1).min(ends.len() - 1)] - ends[from];
            let t = if span > 0.0 {
                (s - ends[from]) / span
            } else {
                0.0
            };
            [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
        })
        .collect();
    (sampled, length)
}

fn with_a_box_for_each_sourced_shape(world: &Value) -> Value {
    let mut out = world.clone();
    let shapes = out.get_mut("shapes").and_then(Value::as_object_mut);
    for (_, shape) in shapes.into_iter().flatten() {
        if shape.get("from").is_some() {
            *shape = json!({"kind": "box", "half": LARGER_THAN_ANY});
        }
    }
    out
}

fn read_world(world: &Value) -> Result<doc::World, String> {
    let world = with_a_box_for_each_sourced_shape(world);
    let expanded = roles::expand(&world, &roles::TABLE).map_err(|r| format!("{r:?}"))?;
    doc::read(&expanded.doc).map_err(|r| format!("{r:?}"))
}

fn car_of(v: &Value, i: usize, world: &doc::World) -> Result<Car, Value> {
    let body = v["body"].as_str().unwrap_or_default();
    let bad = |what: String| {
        refusal(
            format!("race.cars[{i}] {what}"),
            json!({"field": "race.cars", "car": i}),
        )
    };
    let known = ["body", "skill", "drive_max", "brake_max", "line_error"];
    if let Some(k) = unknown(v, &known) {
        return Err(bad(format!("has no field {k}")));
    }
    let held = (world.bodies.get(body))
        .ok_or_else(|| bad(format!("names {body}, no body of the race's world")))?;
    let vehicle = (held.vehicle.as_ref())
        .ok_or_else(|| bad(format!("names {body}, which is not a vehicle body")))?;
    let skill = number(v, "skill")
        .filter(|s| (0.0..=1.0).contains(s))
        .ok_or_else(|| bad("gives skill from 0 to 1".into()))?;
    let force = |key: &str| {
        number(v, key)
            .filter(|f| *f > 0.0)
            .ok_or_else(|| bad(format!("gives {key} in newtons, above 0")))
    };
    let line_error = match v.get("line_error") {
        None => 0.0,
        Some(_) => number(v, "line_error")
            .filter(|e| *e >= 0.0)
            .ok_or_else(|| bad("gives line_error in metres, 0 or more".into()))?,
    };
    if doc::bounds(&world.shapes, &held.shapes).is_none() {
        return Err(bad(format!("names {body}, whose shapes have no width")));
    }
    let grips = vehicle.wheels.values().map(|w| w.grip);
    Ok(Car {
        body: body.into(),
        skill,
        drive_max: force("drive_max")?,
        brake_max: force("brake_max")?,
        line_error,
        wheelbase: vehicle.wheelbase(),
        grip: grips.fold(f64::INFINITY, f64::min),
        steer_max: vehicle.steer_max,
    })
}

pub fn build(race: &Value, piece: &Value, step: i64) -> Result<Race, Vec<Value>> {
    let one = |what: String, field: &str| vec![refusal(what, json!({"field": field}))];
    if let Some(k) = unknown(race, &["line", "width", "cars"]) {
        return Err(one(format!("race has no field {k}"), "race"));
    }
    let line = race["line"].as_str().unwrap_or_default();
    let item = piece["items"].get(line);
    let curve = item.filter(|i| i["kind"] == "curve@1").ok_or_else(|| {
        let what = format!("race.line names {line}, no curve@1 item of the document");
        one(what, "race.line")
    })?;
    let sampled = deep_canvas_scene3d::curve::sample(&curve["params"])
        .map_err(|why| one(format!("race.line {line}: {why}"), "race.line"))?;
    let (points, length) = course(&sampled.points, sampled.closed);
    if points.len() < 3 || points.len() > MOST_POINTS {
        let most = MOST_POINTS as f64 * SPACING;
        let what = format!("race.line {line} is {length:.1} m long; a course takes 1 to {most} m");
        return Err(one(what, "race.line"));
    }
    let width = number(race, "width").filter(|w| *w > 0.0).ok_or_else(|| {
        one(
            "race.width is the track's width in metres".into(),
            "race.width",
        )
    })?;
    let listed = race["cars"].as_array().map_or(&[][..], Vec::as_slice);
    if listed.is_empty() || listed.len() > MOST_CARS {
        let what = format!(
            "race.cars lists {}; a race takes 1 to {MOST_CARS}",
            listed.len()
        );
        return Err(one(what, "race.cars"));
    }
    let first = listed[0]["body"].as_str().unwrap_or_default();
    let (id, world) = (piece["worlds"].as_object().into_iter().flatten())
        .find(|(_, w)| w["bodies"].get(first).is_some())
        .ok_or_else(|| {
            let what = format!("race.cars[0] names {first}, in none of the document's worlds");
            one(what, "race.cars")
        })?;
    let world = read_world(world).map_err(|why| {
        one(
            format!("the race's world {id} is refused: {why}"),
            "race.cars",
        )
    })?;
    let cars = (listed.iter().enumerate())
        .map(|(i, car)| car_of(car, i, &world))
        .collect::<Result<Vec<Car>, Value>>()
        .map_err(|r| vec![r])?;
    if let Some(i) = (1..cars.len()).find(|i| cars[..*i].iter().any(|c| c.body == cars[*i].body)) {
        let what = format!("race.cars[{i}] names {} again", cars[i].body);
        return Err(vec![refusal(what, json!({"field": "race.cars", "car": i}))]);
    }
    let g = world.gravity.iter().map(|x| x * x).sum::<f64>().sqrt();
    let mut out = Race {
        world: id.clone(),
        points,
        closed: sampled.closed,
        length,
        width,
        cars,
        step,
        bytes: Vec::new(),
    };
    out.bytes = table(&out, g);
    Ok(out)
}

fn table(race: &Race, g: f64) -> Vec<u8> {
    let mut b = Vec::with_capacity(HEAD + CAR * race.cars.len() + 16 * race.points.len());
    b.extend((race.points.len() as u32).to_le_bytes());
    b.extend(u32::from(race.closed).to_le_bytes());
    b.extend(race.width.to_le_bytes());
    b.extend((race.cars.len() as u32).to_le_bytes());
    b.extend(0u32.to_le_bytes());
    b.extend(g.to_le_bytes());
    b.extend((race.step as f64 / FLICKS).to_le_bytes());
    for c in &race.cars {
        for v in [
            c.skill,
            c.drive_max,
            c.brake_max,
            c.line_error,
            c.wheelbase,
            c.grip,
            c.steer_max,
            0.0,
        ] {
            b.extend(v.to_le_bytes());
        }
    }
    for p in &race.points {
        b.extend(p[0].to_le_bytes());
        b.extend(p[1].to_le_bytes());
    }
    b
}

impl Race {
    pub fn nearest(&self, p: [f64; 2]) -> (f64, f64) {
        let n = self.points.len();
        let spans = if self.closed { n } else { n - 1 };
        let h = self.length / spans as f64;
        let mut best = (f64::INFINITY, 0.0);
        for i in 0..spans {
            let (a, b) = (self.points[i], self.points[(i + 1) % n]);
            let (ex, ez) = (b[0] - a[0], b[1] - a[1]);
            let over = (ex * ex + ez * ez).max(f64::MIN_POSITIVE);
            let t = (((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / over).clamp(0.0, 1.0);
            let off = (p[0] - a[0] - t * ex).hypot(p[1] - a[1] - t * ez);
            if off < best.0 {
                best = (off, (i as f64 + t) * h);
            }
        }
        best
    }

    pub fn ahead(&self, from: f64, to: f64) -> f64 {
        let d = to - from;
        if self.closed {
            d - self.length * (d / self.length).round()
        } else {
            d
        }
    }
}

pub fn races(piece: &Value) -> Result<Vec<Race>, Value> {
    (piece["items"].as_object().into_iter().flatten())
        .filter_map(|(_, i)| Some((i.pointer("/params/race")?, i)))
        .map(|(race, i)| {
            let hz = i.pointer("/params/step_rate").and_then(Value::as_f64);
            let step = deep_canvas::time::step_length(hz.unwrap_or(60.0))
                .map_err(|why| json!({"ok": false, "code": "bad_input", "what": why}))?;
            build(race, piece, step).map_err(
                |r| json!({"ok": false, "code": "bad_input", "what": r[0]["what"].clone()}),
            )
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kart(x: f64) -> Value {
        let wheel = |x: f64, z: f64, steers: bool, grip: f64| {
            json!({"at": [x, -0.2, z], "radius": 0.3, "suspension": {"rest": 0.3, "travel": 0.2, "hz": 4.0},
                "grip": grip, "steers": steers, "drives": !steers})
        };
        json!({"kind": "vehicle", "shapes": [{"shape": "chassis"}], "pose": {"pos": [x, 0.6, 0.0]}, "mass": 400.0,
            "vehicle": {"steer_max": 30.0, "wheels": {
                "fl": wheel(0.7, 1.2, true, 1.0), "fr": wheel(-0.7, 1.2, true, 1.0),
                "rl": wheel(0.7, -1.2, false, 0.9), "rr": wheel(-0.7, -1.2, false, 1.0)}}})
    }

    fn piece(cars: usize) -> Value {
        let named: Vec<Value> = (0..cars)
            .map(|i| json!({"body": format!("c{i}"), "skill": 0.8, "drive_max": 2000, "brake_max": 4000, "line_error": 0.5}))
            .collect();
        let bodies: Map<String, Value> = (0..cars)
            .map(|i| (format!("c{i}"), kart(3.0 * i as f64)))
            .chain([(
                "box".to_string(),
                json!({"kind": "dynamic", "shapes": [{"shape": "chassis"}], "pose": {"pos": [0, 5, 0]}, "mass": 1}),
            )])
            .collect();
        let form = json!({
            "items": {
                "rivals": {"kind": "logic@1", "params": {"race": {"line": "line", "width": 8, "cars": named}}},
                "line": {"kind": "curve@1", "params": {"mode": "linear", "closed": true, "points": [
                    [0, 0, 0], [0, 0, 30], [-10.1, 0, 30], [-10.1, 0, 0]]}},
            },
            "worlds": {"track": {"dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
                "capacity": {"bodies": 32, "shapes": 32, "joints": 0, "contacts": 64, "particles": 0},
                "shapes": {"chassis": {"kind": "box", "half": [0.8, 0.3, 1.5]}}, "bodies": bodies}},
        });
        crate::play::piece_of(&form).expect("the form has a logic item")
    }

    fn built(piece: &Value) -> Result<Race, Vec<Value>> {
        build(
            &piece["items"]["rivals"]["params"]["race"],
            piece,
            11_760_000,
        )
    }

    #[test]
    fn a_documents_race_is_its_table() {
        let p = piece(2);
        let race = built(&p).expect("the race builds");
        assert_eq!((race.world.as_str(), race.points.len()), ("track", 161));
        let b = &race.bytes;
        let whole = |at: usize| u32::from_le_bytes(b[at..at + 4].try_into().unwrap());
        let real = |at: usize| f64::from_le_bytes(b[at..at + 8].try_into().unwrap());
        assert_eq!((whole(0), whole(4), whole(16)), (161, 1, 2));
        assert_eq!((real(8), real(24), real(32)), (8.0, 9.81, 1.0 / 60.0));
        let car: Vec<f64> = (0..8).map(|f| real(HEAD + CAR + 8 * f)).collect();
        assert_eq!(car, [0.8, 2000.0, 4000.0, 0.5, 2.4, 0.9, 30.0, 0.0]);
        let h = 80.2 / 161.0;
        let third = [real(HEAD + 2 * CAR + 32), real(HEAD + 2 * CAR + 40)];
        assert!((third[0]).abs() < 1e-12 && (third[1] - 2.0 * h).abs() < 1e-9);
        assert_eq!(b.len(), HEAD + 2 * CAR + 16 * 161);
        let (off, s) = race.nearest([-3.0, 31.0]);
        assert!(
            (off - 1.0).abs() < 0.1 && (s - 33.0).abs() < 0.3,
            "{off} {s}"
        );
        assert!((race.ahead(79.0, 1.0) - 2.2).abs() < 1e-9);
    }

    #[test]
    fn a_race_is_refused_naming_its_fault() {
        let refused = |edit: &dyn Fn(&mut Value), cars: usize| {
            let mut p = piece(cars);
            edit(&mut p["items"]["rivals"]["params"]["race"]);
            built(&p).expect_err("refused")[0].clone()
        };
        let many = refused(&|_| (), 17);
        assert_eq!(
            (&many["rule"], &many["field"]),
            (&json!("race"), &json!("race.cars"))
        );
        let boxed = refused(&|r| r["cars"][1]["body"] = json!("box"), 2);
        assert_eq!(boxed["car"], json!(1));
        let twice = refused(&|r| r["cars"][1]["body"] = json!("c0"), 2);
        assert_eq!(twice["car"], json!(1));
        let lined = refused(&|r| r["line"] = json!("rivals"), 2);
        assert_eq!(lined["field"], json!("race.line"));
    }
}
