use serde_json::{json, Map, Value};

use crate::track::{Device, Entry, Track, Writer};

pub const REGISTRY: &str = "device.class@1";
pub const PLUGIN_CAP: usize = 256;
pub const MOST_PER_STEP: u64 = 16;
pub const MOST_WAITING: usize = 64;
pub const RATES: [u32; 3] = [30, 60, 120];
pub const BACKENDS: [&str; 3] = ["input.test", "input.macos", "input.web"];
const FLICKS: i64 = deep_canvas::grammar::FLICKS_PER_SECOND;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ty {
    U8,
    I8,
    U16,
    I16,
    U32,
    I32,
}

impl Ty {
    pub fn parse(name: &str) -> Option<Ty> {
        Some(match name {
            "u8" => Ty::U8,
            "i8" => Ty::I8,
            "u16" => Ty::U16,
            "i16" => Ty::I16,
            "u32" => Ty::U32,
            "i32" => Ty::I32,
            _ => return None,
        })
    }

    pub fn name(self) -> &'static str {
        ["u8", "i8", "u16", "i16", "u32", "i32"][self as usize]
    }

    fn size(self) -> usize {
        [1, 1, 2, 2, 4, 4][self as usize]
    }

    fn limits(self) -> (i64, i64) {
        match self {
            Ty::U8 => (0, u8::MAX.into()),
            Ty::I8 => (i8::MIN.into(), i8::MAX.into()),
            Ty::U16 => (0, u16::MAX.into()),
            Ty::I16 => (i16::MIN.into(), i16::MAX.into()),
            Ty::U32 => (0, u32::MAX.into()),
            Ty::I32 => (i32::MIN.into(), i32::MAX.into()),
        }
    }

    fn put(self, v: i64, out: &mut Vec<u8>) {
        out.extend_from_slice(&v.to_le_bytes()[..self.size()]);
    }

    fn get(self, b: &[u8]) -> i64 {
        match self {
            Ty::U8 => b[0].into(),
            Ty::I8 => (b[0] as i8).into(),
            Ty::U16 => u16::from_le_bytes([b[0], b[1]]).into(),
            Ty::I16 => i16::from_le_bytes([b[0], b[1]]).into(),
            Ty::U32 => u32::from_le_bytes([b[0], b[1], b[2], b[3]]).into(),
            Ty::I32 => i32::from_le_bytes([b[0], b[1], b[2], b[3]]).into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Shape {
    Scalar(Ty, i64, i64),
    Array(Ty, usize),
    List(Vec<(String, Shape)>, usize),
    Each(Vec<(String, Shape)>, usize),
}

impl Shape {
    fn size(&self) -> usize {
        match self {
            Shape::Scalar(ty, ..) => ty.size(),
            Shape::Array(ty, n) => ty.size() * n,
            Shape::List(fields, n) | Shape::Each(fields, n) => {
                fields.iter().map(|(_, s)| s.size()).sum::<usize>() * n
            }
        }
    }

    fn types(&self) -> Value {
        match self {
            Shape::Scalar(ty, ..) => json!(ty.name()),
            Shape::Array(ty, n) => json!([ty.name(), n]),
            Shape::List(fields, n) | Shape::Each(fields, n) => {
                let each: Map<String, Value> =
                    fields.iter().map(|(k, s)| (k.clone(), s.types())).collect();
                json!([each, n])
            }
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Class {
    pub name: String,
    pub fields: Vec<(String, Shape)>,
    pub max_per_step: u64,
    pub class: String,
    pub plugin: Option<String>,
    pub declared_types: Option<Value>,
    pub body: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Refusal {
    pub code: &'static str,
    pub class: String,
    pub field: Option<String>,
    pub why: String,
}

impl Refusal {
    pub fn to_json(&self) -> Value {
        let mut o = json!({"code": self.code, "class": self.class, "why": self.why});
        if let Some(f) = &self.field {
            o["field"] = json!(f);
        }
        o
    }
}

fn scalar(name: &str, ty: Ty, lo: i64, hi: i64) -> (String, Shape) {
    (name.to_string(), Shape::Scalar(ty, lo, hi))
}

fn first(name: &str, fields: Vec<(String, Shape)>, max_per_step: u64) -> Class {
    Class {
        name: name.into(),
        fields,
        max_per_step,
        class: "document".into(),
        plugin: None,
        declared_types: None,
        body: false,
    }
}

pub fn first_party() -> Vec<Class> {
    let contact = vec![
        scalar("id", Ty::U8, 0, 255),
        scalar("phase", Ty::U8, 0, 3),
        scalar("x", Ty::I32, i32::MIN.into(), i32::MAX.into()),
        scalar("y", Ty::I32, i32::MIN.into(), i32::MAX.into()),
        scalar("pressure", Ty::U16, 0, 65_535),
    ];
    vec![
        first(
            "pen@1",
            vec![
                scalar("pressure", Ty::U16, 0, 65_535),
                scalar("tilt_x", Ty::I8, -90, 90),
                scalar("tilt_y", Ty::I8, -90, 90),
                scalar("twist", Ty::U16, 0, 35_999),
                scalar("tool", Ty::U8, 0, 1),
            ],
            MOST_PER_STEP,
        ),
        first(
            "touches@1",
            vec![
                scalar("count", Ty::U8, 0, 10),
                ("contacts".into(), Shape::List(contact, 10)),
            ],
            MOST_PER_STEP,
        ),
        first(
            "motion@1",
            vec![
                ("gyro".into(), Shape::Array(Ty::I16, 3)),
                ("accel".into(), Shape::Array(Ty::I16, 3)),
            ],
            MOST_PER_STEP,
        ),
        first(
            "midi@1",
            vec![
                scalar("port", Ty::U8, 0, 255),
                scalar("status", Ty::U8, 0x80, 0xEF),
                scalar("data1", Ty::U8, 0, 127),
                scalar("data2", Ty::U8, 0, 127),
            ],
            MOST_PER_STEP,
        ),
        hands(),
    ]
}

pub const HANDS: &str = "hands@1";
pub const CLIP: &str = "camera.clip";
pub const JOINTS: usize = 21;

fn hands() -> Class {
    let point = vec![
        scalar("x", Ty::U16, 0, 65_535),
        scalar("y", Ty::U16, 0, 65_535),
        scalar("z", Ty::I8, -128, 127),
    ];
    Class {
        body: true,
        ..first(
            HANDS,
            vec![
                scalar("hand", Ty::U8, 0, 3),
                scalar("side", Ty::U8, 0, 1),
                scalar("score", Ty::U8, 0, 255),
                scalar("flags", Ty::U8, 0, 1),
                scalar("aspect", Ty::U16, 1, 65_535),
                ("points".into(), Shape::Each(point, JOINTS)),
            ],
            4,
        )
    }
}

pub fn description(name: &str) -> Option<&'static str> {
    Some(match name {
        "pen@1" => "A pen's pressure, tilt on two axes, twist and tool, read each step.",
        "touches@1" => {
            "Up to ten touch contacts each step, each with its id, phase, position and pressure."
        }
        "motion@1" => "A device's gyroscope and accelerometer, three axes each, read each step.",
        "midi@1" => "A MIDI channel message: its port, its status byte and its two data bytes.",
        HANDS => "Up to four hands each step from the camera, each with its number, the person's own side, a score, a lost flag, the image's aspect and 21 points, wrist then thumb, index, middle, ring and pinky from base to tip.",
        _ => return None,
    })
}

pub fn named(name: &str) -> Option<Class> {
    first_party().into_iter().find(|c| c.name == name)
}

pub fn plugin_class_name(plugin: &str, name: &str) -> bool {
    name.strip_prefix("ext.")
        .and_then(|rest| rest.strip_prefix(plugin))
        .and_then(|rest| rest.strip_prefix('.'))
        .is_some_and(|rest| rest.contains('@'))
}

pub fn declared(plugin: &str, name: &str, decl: &Value) -> Result<Class, Refusal> {
    let refuse = |field: Option<&str>, why: String| Refusal {
        code: "device_class_refused",
        class: name.into(),
        field: field.map(str::to_string),
        why,
    };
    if !plugin_class_name(plugin, name) {
        return Err(refuse(
            None,
            format!("{name} isn't ext.{plugin}.<name>@major, a class of the extension's own"),
        ));
    }
    let types = decl
        .get("fields")
        .and_then(Value::as_object)
        .filter(|f| !f.is_empty())
        .ok_or_else(|| refuse(None, format!("{name} declares no fields")))?;
    let range = decl.get("range").and_then(Value::as_object);
    let mut fields = Vec::new();
    for (k, t) in types {
        let ty = t.as_str().and_then(Ty::parse).ok_or_else(|| {
            refuse(
                Some(k),
                format!("{name}'s field {k} is {t}, not one of u8, i8, u16, i16, u32 or i32"),
            )
        })?;
        let (mut lo, mut hi) = ty.limits();
        if let Some(r) = range.and_then(|r| r.get(k)) {
            let pair = r.as_array().filter(|p| p.len() == 2);
            let pair = pair.and_then(|p| Some((p[0].as_i64()?, p[1].as_i64()?)));
            (lo, hi) = pair.ok_or_else(|| {
                refuse(
                    Some(k),
                    format!("{name}'s range for {k} is {r}, not [min, max]"),
                )
            })?;
        }
        fields.push((k.clone(), Shape::Scalar(ty, lo, hi)));
    }
    let max_per_step = decl
        .get("max_per_step")
        .and_then(Value::as_u64)
        .unwrap_or(MOST_PER_STEP);
    Ok(Class {
        name: name.into(),
        fields,
        max_per_step,
        class: decl
            .get("class")
            .and_then(Value::as_str)
            .unwrap_or("document")
            .into(),
        plugin: Some(plugin.into()),
        declared_types: Some(Value::Object(types.clone())),
        body: decl.get("body").and_then(Value::as_bool).unwrap_or(false),
    })
}

impl Class {
    pub fn takes_serial(&self) -> bool {
        self.plugin.is_none() && self.name != HANDS
    }

    pub fn bytes(&self) -> usize {
        self.fields.iter().map(|(_, s)| s.size()).sum()
    }

    pub fn encode(&self, value: &Value) -> Result<Vec<u8>, Refusal> {
        let mut out = Vec::with_capacity(self.bytes());
        for (name, shape) in &self.fields {
            let v = value
                .get(name)
                .ok_or_else(|| self.refused(name, "missing".into()))?;
            self.put(name, shape, v, &mut out)?;
        }
        Ok(out)
    }

    fn put(&self, name: &str, shape: &Shape, v: &Value, out: &mut Vec<u8>) -> Result<(), Refusal> {
        match shape {
            Shape::Scalar(ty, lo, hi) => {
                let n = v.as_i64().filter(|_| v.is_i64() || v.is_u64());
                let n = n.ok_or_else(|| self.refused(name, format!("{v}, not an integer")))?;
                if n < *lo || n > *hi {
                    return Err(self.refused(name, format!("{n}, outside its range [{lo}, {hi}]")));
                }
                ty.put(n, out);
            }
            Shape::Array(ty, len) => {
                let list = v.as_array().filter(|a| a.len() == *len);
                let list =
                    list.ok_or_else(|| self.refused(name, format!("{v}, not {len} values")))?;
                let (lo, hi) = ty.limits();
                for x in list {
                    self.put(name, &Shape::Scalar(*ty, lo, hi), x, out)?;
                }
            }
            Shape::List(each, most) => {
                let list = v
                    .as_array()
                    .ok_or_else(|| self.refused(name, format!("{v}, not a list")))?;
                if list.len() > *most {
                    return Err(self.refused(
                        name,
                        format!("{} of them, past the {most} the class holds", list.len()),
                    ));
                }
                let one: usize = each.iter().map(|(_, s)| s.size()).sum();
                for x in list {
                    for (k, s) in each {
                        let field = format!("{name}.{k}");
                        let at = x
                            .get(k)
                            .ok_or_else(|| self.refused(&field, "missing".into()))?;
                        self.put(&field, s, at, out)?;
                    }
                }
                out.resize(out.len() + one * (most - list.len()), 0);
            }
            Shape::Each(each, n) => {
                let list = v.as_array().filter(|a| a.len() == *n);
                let list =
                    list.ok_or_else(|| self.refused(name, format!("{v}, not {n} of them")))?;
                for x in list {
                    for (k, s) in each {
                        let field = format!("{name}.{k}");
                        let at = x
                            .get(k)
                            .ok_or_else(|| self.refused(&field, "missing".into()))?;
                        self.put(&field, s, at, out)?;
                    }
                }
            }
        }
        Ok(())
    }

    pub fn decode(&self, bytes: &[u8], ranges: bool) -> Result<Value, Refusal> {
        if bytes.len() != self.bytes() {
            return Err(Refusal {
                code: "device_layout",
                class: self.name.clone(),
                field: None,
                why: format!(
                    "{} B, not the {} B the layout of {} holds",
                    bytes.len(),
                    self.bytes(),
                    self.name
                ),
            });
        }
        let mut at = 0;
        let mut out = Map::new();
        for (name, shape) in &self.fields {
            let v = match shape {
                Shape::Scalar(ty, lo, hi) => {
                    let n = ty.get(&bytes[at..]);
                    if ranges && (n < *lo || n > *hi) {
                        return Err(self.refused(name, format!("{n}, outside the range [{lo}, {hi}] {} declares for its field {name}", self.name)));
                    }
                    json!(n)
                }
                Shape::Array(ty, n) => {
                    json!((0..*n)
                        .map(|k| ty.get(&bytes[at + k * ty.size()..]))
                        .collect::<Vec<_>>())
                }
                Shape::List(each, most) => {
                    let count = out.get("count").and_then(Value::as_u64).unwrap_or(0) as usize;
                    let one: usize = each.iter().map(|(_, s)| s.size()).sum();
                    let mut list = Vec::new();
                    for k in 0..count.min(*most) {
                        let mut o = Map::new();
                        let mut p = at + k * one;
                        for (f, s) in each {
                            if let Shape::Scalar(ty, ..) = s {
                                o.insert(f.clone(), json!(ty.get(&bytes[p..])));
                            }
                            p += s.size();
                        }
                        list.push(Value::Object(o));
                    }
                    json!(list)
                }
                Shape::Each(each, n) => {
                    let mut list = Vec::new();
                    let mut p = at;
                    for _ in 0..*n {
                        let mut o = Map::new();
                        for (f, s) in each {
                            if let Shape::Scalar(ty, lo, hi) = s {
                                let v = ty.get(&bytes[p..]);
                                if ranges && (v < *lo || v > *hi) {
                                    return Err(self.refused(
                                        &format!("{name}.{f}"),
                                        format!("{v}, outside the range [{lo}, {hi}]"),
                                    ));
                                }
                                o.insert(f.clone(), json!(v));
                            }
                            p += s.size();
                        }
                        list.push(Value::Object(o));
                    }
                    json!(list)
                }
            };
            out.insert(name.clone(), v);
            at += shape.size();
        }
        Ok(Value::Object(out))
    }

    fn refused(&self, field: &str, what: String) -> Refusal {
        Refusal {
            code: "out_of_range",
            class: self.name.clone(),
            field: Some(field.into()),
            why: format!("{}'s field {field} is {what}", self.name),
        }
    }

    pub fn fields_json(&self) -> Value {
        if let Some(t) = &self.declared_types {
            return t.clone();
        }
        let o: Map<String, Value> = self
            .fields
            .iter()
            .map(|(k, s)| (k.clone(), s.types()))
            .collect();
        Value::Object(o)
    }

    pub fn ranges_json(&self) -> Value {
        let o: Map<String, Value> = (self.fields.iter())
            .filter_map(|(k, s)| match s {
                Shape::Scalar(_, lo, hi) => Some((k.clone(), json!([lo, hi]))),
                _ => None,
            })
            .collect();
        Value::Object(o)
    }

    pub fn entry(&self, fixture: Value, backends: &[(&str, &str)]) -> Value {
        let quantize: Map<String, Value> = (self.fields.iter())
            .map(|(k, _)| (k.clone(), json!("integer at the gesture")))
            .collect();
        let backends: Map<String, Value> = (backends.iter())
            .map(|(platform, backend)| (platform.to_string(), json!(backend)))
            .collect();
        let mut v = json!({
            "name": self.name,
            "fields": self.fields_json(),
            "bytes": self.bytes(),
            "range": self.ranges_json(),
            "quantize": quantize,
            "max_per_step": self.max_per_step,
            "class": self.class,
            "plugin": self.plugin.is_some(),
            "body": self.body,
            "backends": backends,
            "fixture": fixture,
        });
        if let Some(p) = &self.plugin {
            v["extension"] = json!(p);
        }
        v["digest"] = json!(deep_canvas::canon::sha256_hex(
            json!([v["fields"], v["bytes"], v["quantize"], v["range"]])
                .to_string()
                .as_bytes()
        ));
        v
    }
}

pub fn unhex(s: &str) -> Option<Vec<u8>> {
    s.len().is_multiple_of(2).then_some(())?;
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok())
        .collect()
}

pub fn stamp(t: i64, step: i64) -> i64 {
    t.div_euclid(step) * step + if t.rem_euclid(step) == 0 { 0 } else { step }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Replica {
    pub at_arrival_frame: bool,
}

pub fn replay(class: &Class, recording: &[(i64, Vec<u8>)], fps: u32, r: Replica) -> Track {
    let frame = FLICKS / i64::from(fps);
    let mut track = Track::default();
    let mut list: Vec<&(i64, Vec<u8>)> = recording.iter().collect();
    list.sort_by_key(|(t, _)| *t);
    for (k, (t, bytes)) in list.into_iter().enumerate() {
        let t = if r.at_arrival_frame {
            stamp(*t, frame)
        } else {
            *t
        };
        let value = class.decode(bytes, false).unwrap_or(Value::Null);
        track.append(Entry {
            t,
            seq: 0,
            control: class.name.clone(),
            value,
            samples: None,
            writer: if class.plugin.is_some() {
                Writer::Plugin
            } else {
                Writer::You
            },
            serial: class.takes_serial().then_some(k as u32 + 1),
            player: None,
            device: Some(Box::new(Device {
                plugin: class.plugin.clone(),
                bytes: bytes.clone(),
            })),
        });
    }
    track
}

pub fn part(class: &Class, recording: &[(i64, Vec<u8>)], r: Replica) -> Value {
    let tracks: Map<String, Value> = (RATES.iter())
        .map(|fps| {
            let t = replay(class, recording, *fps, r);
            (
                fps.to_string(),
                json!({"hash": t.hash(), "entries": t.len()}),
            )
        })
        .collect();
    let hashes: Vec<&Value> = tracks.values().map(|t| &t["hash"]).collect();
    let mut failures = Vec::new();
    if hashes.iter().any(|h| *h != hashes[0]) {
        failures.push(json!({"class": class.name, "rule": "one_track",
            "why": format!("{}'s recorded fixture played into a replica at 30, 60 and 120 fps gives {} track hashes, not one: {}", class.name, hashes.len(), Value::Object(tracks.clone()))}));
    }
    json!({"tracks": tracks, "failures": failures})
}

pub fn recorded(class: &Class) -> Vec<(i64, Vec<u8>)> {
    let step = FLICKS / 60;
    let sample = |k: i64| -> Value {
        let n = k * 997 % 30_000;
        match class.name.as_str() {
            "pen@1" => {
                json!({"pressure": n * 2, "tilt_x": k % 60 - 30, "tilt_y": 30 - k % 60, "twist": n % 36_000, "tool": 0})
            }
            "touches@1" => json!({"count": 2, "contacts": [
                {"id": 1, "phase": if k == 0 { 0 } else { 1 }, "x": 64 * (100 + k), "y": 64 * 120, "pressure": n},
                {"id": 2, "phase": if k == 0 { 0 } else { 1 }, "x": 64 * (300 - k), "y": 64 * 120, "pressure": n}]}),
            "motion@1" => json!({"gyro": [k % 100, -(k % 50), 0], "accel": [2048, 0, 3547]}),
            "midi@1" => {
                json!({"port": 0, "status": if k % 2 == 0 { 0x90 } else { 0x80 }, "data1": 48 + k % 24, "data2": 40 + k % 80})
            }
            HANDS => {
                let points: Vec<Value> = (0..JOINTS as i64)
                    .map(|j| json!({"x": 20_000 + j * 900 + k * 31, "y": 40_000 - j * 1_100, "z": 0}))
                    .collect();
                json!({"hand": 0, "side": 1, "score": 230, "flags": 0, "aspect": 1_778, "points": points})
            }
            _ => Value::Null,
        }
    };
    (0..30)
        .filter_map(|k| {
            Some((
                FLICKS + k * step + step / 3 + k * 7_919,
                class.encode(&sample(k)).ok()?,
            ))
        })
        .collect()
}

pub fn of_fixture(class: &Class, fixture: &Value) -> Result<Vec<(i64, Vec<u8>)>, Refusal> {
    let list = fixture.as_array().cloned().unwrap_or_default();
    let mut out = Vec::new();
    for x in &list {
        let t = x.get("at").or_else(|| x.get("t")).and_then(Value::as_i64);
        let bytes = match (x.get("bytes"), x.get("value")) {
            (Some(b), _) => b.as_str().and_then(unhex),
            (None, Some(v)) => Some(class.encode(v)?),
            _ => None,
        };
        match (t, bytes) {
            (Some(t), Some(b)) => out.push((t, b)),
            _ => {
                return Err(Refusal {
                    code: "device_fixture",
                    class: class.name.clone(),
                    field: None,
                    why: format!("{}'s fixture holds {x}, not {{at, bytes}}", class.name),
                })
            }
        }
    }
    Ok(out)
}

pub fn fixture(class: &Class, recording: &[(i64, Vec<u8>)], r: Replica, ranges: bool) -> Value {
    let p = part(class, recording, r);
    let out_of_range = (recording.iter())
        .find_map(|(_, b)| class.decode(b, true).err())
        .filter(|_| ranges);
    json!({"tracks": Value::Object(p["tracks"].as_object().cloned().unwrap_or_default()
        .into_iter().map(|(k, v)| (k, v["hash"].clone())).collect()),
        "entries": recording.len(),
        "out_of_range": out_of_range.map(|e| e.to_json())})
}

pub fn check(doc: &Value, backed: &[&str]) -> Vec<deep_canvas::document::Issue> {
    use deep_canvas::document::Issue;
    let mut out = Vec::new();
    let controls = doc.get("controls").and_then(Value::as_object);
    let kind_of = |id: &str| {
        controls
            .and_then(|c| c.get(id))
            .and_then(|c| c.get("kind"))
            .and_then(Value::as_str)
    };
    for (id, c) in controls.into_iter().flatten() {
        if c.get("kind").and_then(Value::as_str) != Some("device") {
            continue;
        }
        let at = |field: &str| format!("controls/{id}/{field}");
        let name = c
            .pointer("/device/class")
            .and_then(Value::as_str)
            .unwrap_or("");
        let from = c
            .pointer("/device/from")
            .and_then(Value::as_str)
            .filter(|f| *f != "input");
        match (from, named(name)) {
            (None, Some(_)) if !backed.contains(&name) => out.push(Issue::error(
                "module_missing",
                id,
                at("device/class"),
                json!(name),
                &format!("the device control {id} reads {name}, a class no input backend of this build reads"),
            )),
            (None, None) => out.push(Issue::error(
                "out_of_range",
                id,
                at("device/class"),
                json!(name),
                &format!("the device control {id} reads {name}, no first-party device class; an extension's class names its extension in from"),
            )),
            (Some(plugin), _) if !plugin_class_name(plugin, name) && named(name).is_none() => out.push(Issue::error(
                "out_of_range",
                id,
                at("device/class"),
                json!(name),
                &format!("the device control {id} reads {name} from {plugin}, which is neither a first-party class nor ext.{plugin}.<name>@major"),
            )),
            _ => {}
        }
        match c.get("fallback").and_then(Value::as_str) {
            None => out.push(Issue::error(
                "out_of_range",
                id,
                at("fallback"),
                Value::Null,
                &format!("the device control {id} names no fallback, a control a keyboard can operate that the piece reads for the same job"),
            )),
            Some(f) if matches!(kind_of(f), None | Some("device" | "hover")) => {
                let what = match kind_of(f) {
                    None => format!("the device control {id}'s fallback {f} is no control of the document"),
                    Some(kind) => format!("the device control {id}'s fallback {f} is a {kind} control, which no keyboard operates"),
                };
                out.push(Issue::error("out_of_range", id, at("fallback"), json!(f), &what));
            }
            _ => {}
        }
    }
    out
}
