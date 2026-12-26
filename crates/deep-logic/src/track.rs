//! The input track a piece's logic items step on (Input track entries): each entry's value, and
//! the track by control in the track's order.

use std::collections::BTreeMap;

use serde_json::{json, Value};

use crate::point::Point;

/// An entry's value: a number, the row a pick wrote (Control: picks on rows and grid focus):
/// its set's index in `rows` and its key, an integer key column's value and 0, a grid's
/// `(cx, cy)` or a fed instancer's `(slot, gen)`, or a point control's press, move or release
/// (Control: point), or a text control's committed bytes (Control: text). A scroll control's
/// position is a number (Control: scroll). #860: a rewind's is where it returns.
#[derive(Clone, Debug, PartialEq)]
#[allow(clippy::large_enum_variant)]
pub enum Given {
    Number(f64),
    Pick {
        set: u32,
        key: [i64; 2],
    },
    Point(Point),
    Action {
        tag: u32,
        of: u32,
        values: [i32; 2],
    },
    Text(String),
    /// A vector-shaped reading's numbers (Logic: readings).
    Vector(Vec<f64>),
    /// A layout-shaped reading's record: its bytes, at most 256.
    Record(Vec<u8>),
    Rewind(To),
    /// #552: a draw's commitment `{step, hash}` or bits `{step, bits}`, the net module's own
    /// entries (Net: random draws after commit), which no control's read region holds.
    Draw(Value),
    /// #189: a carry record's entry, by hash, with the record's arrays once read from where
    /// saves are kept (Logic: carry records).
    Carry {
        hash: String,
        arrays: Value,
    },
    /// #276: a profile record's entry, by hash, with the record's arrays beside it, so a replay
    /// reads the record its run read (Logic: saves).
    Profile {
        hash: String,
        arrays: Value,
    },
}

/// #860: the key a track keeps its rewinds under, which no control's ID can be (each of an ID's
/// segments starts with a letter or a digit).
pub const REWIND: &str = ":rewind";
pub const ROW_BYTES: usize = 64;
/// #277: the key a track keeps the net module's seat entries under, `seat {player, state}`, each
/// entry's value the state's number in `SEATS`.
pub const SEAT: &str = ":seat";
/// #277: a seat's states as `net.seats` numbers them, from 1; #278 adds `joined`.
pub const SEATS: [&str; 4] = ["left", "absent", "back", "joined"];

/// #860: where a rewind returns on the current branch: back n stops (n ≥ 1) from the current
/// one, or to the stop at step k.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum To {
    Stop(u32),
    Step(i64),
}

impl From<f64> for Given {
    fn from(n: f64) -> Given {
        Given::Number(n)
    }
}

impl Given {
    /// A reading's value as its source delivers it: a number, a vector's numbers, or a layout
    /// record's bytes in base64 (Logic: readings). Whether it fits the source's shape is the
    /// module's to judge.
    pub fn reading(v: &Value) -> Option<Given> {
        use base64::Engine as _;
        match v {
            Value::Number(n) => n.as_f64().map(Given::Number),
            Value::Array(a) => a
                .iter()
                .map(Value::as_f64)
                .collect::<Option<_>>()
                .map(Given::Vector),
            Value::String(s) => base64::engine::general_purpose::STANDARD
                .decode(s)
                .ok()
                .map(Given::Record),
            Value::Object(_) => Some(Given::Record(
                crate::pictures::asset_value(v).unwrap_or_default(),
            )),
            _ => None,
        }
    }
    pub(crate) fn action(v: &Value) -> Option<Given> {
        let int = |name: &str| i32::try_from(v.get(name)?.as_i64()?).ok();
        let side = |name: &str, sides: [&str; 2]| {
            let named = v.get(name)?.as_str()?;
            Some(sides.iter().position(|s| *s == named)? as u32)
        };
        if let Some(of) = v.get("action").and_then(Value::as_u64) {
            let (tag, of, values) = (0, u32::try_from(of).ok()?, [int("repeat")?, 0]);
            return Some(Given::Action { tag, of, values });
        }
        if let Some(of) = v.get("release").and_then(Value::as_u64) {
            let (tag, of, values) = (3, u32::try_from(of).ok()?, [0, 0]);
            return Some(Given::Action { tag, of, values });
        }
        if v.get("lock_end").and_then(Value::as_str) == Some("esc") {
            return Some(Given::Action {
                tag: 4,
                of: 0,
                values: [0, 0],
            });
        }
        if let Some(of) = side("stick", ["left", "right"]) {
            let (tag, values) = (1, [int("x")?, int("y")?]);
            return Some(Given::Action { tag, of, values });
        }
        if let (Some(dx), Some(dy)) = (int("dx"), int("dy")) {
            let raw = v.get("raw").and_then(Value::as_bool) == Some(true);
            let (tag, of, values) = (2, u32::from(raw), [dx, dy]);
            return Some(Given::Action { tag, of, values });
        }
        let (tag, of, values) = (5, side("trigger", ["l2", "r2"])?, [int("value")?, 0]);
        Some(Given::Action { tag, of, values })
    }
    fn parse(v: &Value) -> Option<Given> {
        if let Some(n) = v.as_f64() {
            return Some(Given::Number(n));
        }
        // #1040: a toggle's entry reads as 1 when on and 0 when off.
        if let Some(on) = v.as_bool() {
            return Some(Given::Number(f64::from(u8::from(on))));
        }
        if v.get("phase").is_some() {
            return Point::parse(v).map(Given::Point);
        }
        if let Some(t) = v.as_str() {
            return Some(Given::Text(t.to_string()));
        }
        if let Some(action) = Given::action(v) {
            return Some(action);
        }
        let set = v.get("set")?.as_u64().filter(|s| *s < 8)? as u32;
        match v.get("key")?.as_array()?.as_slice() {
            [a, b] => Some(Given::Pick {
                set,
                key: [a.as_i64()?, b.as_i64()?],
            }),
            _ => None,
        }
    }
    pub fn to_json(&self) -> Value {
        match self {
            Given::Number(n) => json!(n),
            Given::Pick { set, key } => json!({"set": set, "key": key}),
            Given::Point(p) => p.to_json(),
            Given::Action { tag: 0, of, values } => json!({"action": of, "repeat": values[0]}),
            Given::Action { tag: 1, of, values } => {
                let stick = ["left", "right"][*of as usize % 2];
                json!({"stick": stick, "x": values[0], "y": values[1]})
            }
            Given::Action { tag: 2, of, values } => {
                json!({"dx": values[0], "dy": values[1], "raw": *of == 1})
            }
            Given::Action { tag: 3, of, .. } => json!({"release": of}),
            Given::Action { tag: 4, .. } => json!({"lock_end": "esc"}),
            Given::Action { of, values, .. } => {
                let trigger = ["l2", "r2"][*of as usize % 2];
                json!({"trigger": trigger, "value": values[0]})
            }
            Given::Text(t) => json!(t),
            Given::Vector(v) => json!(v),
            Given::Record(b) => {
                use base64::Engine as _;
                json!(base64::engine::general_purpose::STANDARD.encode(b))
            }
            Given::Rewind(To::Stop(n)) => json!({"to": {"stop": n}}),
            Given::Rewind(To::Step(k)) => json!({"to": {"step": k}}),
            Given::Draw(v) => v.clone(),
            Given::Carry { hash, .. } | Given::Profile { hash, .. } => json!(hash),
        }
    }
    /// The value as its control's read region lays it out: an f64 (8 B), a pick's `u32 set,
    /// 4 zero bytes, i64 key[0], i64 key[1]` (24 B), a point's record (248 B), or a text
    /// commit's `u32` length and its bytes.
    pub fn bytes(&self) -> Vec<u8> {
        match self {
            Given::Number(n) => n.to_le_bytes().to_vec(),
            Given::Pick { set, key } => {
                let mut b = set.to_le_bytes().to_vec();
                b.extend([0; 4]);
                b.extend(key[0].to_le_bytes());
                b.extend(key[1].to_le_bytes());
                b
            }
            Given::Point(p) => p.bytes().to_vec(),
            Given::Action { tag, of, values } => [
                tag.to_le_bytes(),
                of.to_le_bytes(),
                values[0].to_le_bytes(),
                values[1].to_le_bytes(),
            ]
            .concat(),
            Given::Text(t) => {
                let mut b = (t.len() as u32).to_le_bytes().to_vec();
                b.extend(t.as_bytes());
                b
            }
            Given::Vector(v) => v.iter().flat_map(|x| x.to_le_bytes()).collect(),
            Given::Record(b) => b.clone(),
            // No read region holds a rewind or a draw's entry; a carry record fills its own entry
            // (`carry::fill`).
            Given::Rewind(_) | Given::Draw(_) | Given::Carry { .. } | Given::Profile { .. } => {
                Vec::new()
            }
        }
    }
}

/// An entry on the input track (Input track entries).
#[derive(Clone, Debug, PartialEq)]
pub struct Entry {
    pub t: i64,
    pub seq: u32,
    pub control: String,
    pub value: Given,
    pub writer: String,
    pub player: u32,
    /// A reading's as-of time, in microseconds: then `control` is the reading, `reading:<source>`
    /// (Logic: readings).
    pub as_of: Option<i64>,
    /// Its place in the order entries reached the track, which no read follows but a planted one.
    pub arrived: u64,
}

impl Entry {
    pub fn parse(v: &Value) -> Option<Entry> {
        // #189: a carry record's entry, only at step 0: `{t: 0, carry: sha256}`, with beside its
        // hash the record's arrays where a host read them by it (the web player's form).
        if let Some(hash) = v.get("carry") {
            let hash = hash.as_str().filter(|h| h.len() == 64)?;
            return Some(Entry {
                t: Some(v.get("t")?.as_i64()?).filter(|t| *t == 0)?,
                seq: v.get("seq").map_or(Some(0), Value::as_u64)? as u32,
                control: crate::carry::CARRY.into(),
                value: Given::Carry {
                    hash: hash.into(),
                    arrays: v.get("arrays").cloned().unwrap_or(Value::Null),
                },
                writer: v
                    .get("writer")
                    .map_or(Some("you"), Value::as_str)?
                    .to_string(),
                player: v.get("player").map_or(Some(1), Value::as_u64)? as u32,
                as_of: None,
                arrived: 0,
            });
        }
        // #276: a profile record's entry, only at step 0: `{t: 0, profile: sha256, arrays}`.
        if let Some(hash) = v.get("profile") {
            return Some(Entry {
                t: Some(v.get("t")?.as_i64()?).filter(|t| *t == 0)?,
                seq: v.get("seq").map_or(Some(0), Value::as_u64)? as u32,
                control: crate::profile::PROFILE.into(),
                value: Given::Profile {
                    hash: hash.as_str().filter(|h| h.len() == 64)?.into(),
                    arrays: v.get("arrays").cloned().unwrap_or(Value::Null),
                },
                writer: v
                    .get("writer")
                    .map_or(Some("you"), Value::as_str)?
                    .to_string(),
                player: v.get("player").map_or(Some(1), Value::as_u64)? as u32,
                as_of: None,
                arrived: 0,
            });
        }
        // #860: a rewind names no control: `{rewind: {to: {stop: n} | {step: k}}}`.
        let rewind = match v.get("rewind") {
            None => None,
            Some(r) => {
                let to = r.get("to")?;
                Some(match (to.get("stop"), to.get("step")) {
                    (Some(n), None) => To::Stop(n.as_u64().filter(|n| *n >= 1)?.try_into().ok()?),
                    (None, Some(k)) => To::Step(k.as_i64()?),
                    _ => return None,
                })
            }
        };
        if let Some(row) = v.get("row") {
            use base64::Engine as _;
            let bytes = base64::engine::general_purpose::STANDARD.decode(row.as_str()?);
            return Some(Entry {
                t: v.get("t")?.as_i64()?,
                seq: v.get("seq").map_or(Some(0), Value::as_u64)? as u32,
                control: v.get("list")?.as_str()?.to_string(),
                value: Given::Record(bytes.ok()?),
                writer: "physics".to_string(),
                player: 1,
                as_of: None,
                arrived: 0,
            });
        }
        // #277: a seat entry the net module writes: `{seat: {player, state}, writer: "net"}`.
        if let Some(seat) = v.get("seat") {
            let state = SEATS
                .iter()
                .position(|s| seat.get("state") == Some(&json!(s)))?;
            return Some(Entry {
                t: v.get("t")?.as_i64()?,
                seq: v.get("seq").map_or(Some(0), Value::as_u64)? as u32,
                control: SEAT.to_string(),
                value: Given::Number(state as f64 + 1.0),
                writer: v
                    .get("writer")
                    .map_or(Some("net"), Value::as_str)?
                    .to_string(),
                player: seat.get("player")?.as_u64()? as u32,
                as_of: None,
                arrived: 0,
            });
        }
        if let Some(bytes) = v.get("bytes").and_then(Value::as_str) {
            let bytes = (0..bytes.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(bytes.get(i..i + 2)?, 16).ok())
                .collect::<Option<Vec<u8>>>()?;
            return Some(Entry {
                t: v.get("t")?.as_i64()?,
                seq: v.get("seq").map_or(Some(0), Value::as_u64)? as u32,
                control: v.get("control")?.as_str()?.to_string(),
                value: Given::Record(bytes),
                writer: v
                    .get("writer")
                    .map_or(Some("you"), Value::as_str)?
                    .to_string(),
                player: v.get("player").map_or(Some(1), Value::as_u64)? as u32,
                as_of: None,
                arrived: 0,
            });
        }
        let reading = v
            .get("reading")
            .and_then(Value::as_str)
            .filter(|_| rewind.is_none());
        Some(Entry {
            t: v.get("t")?.as_i64()?,
            seq: v.get("seq").map_or(Some(0), Value::as_u64)? as u32,
            control: match rewind {
                Some(_) => REWIND,
                None => reading.or(v.get("control").and_then(Value::as_str))?,
            }
            .to_string(),
            // A reading's value is a number, a vector's numbers or a layout record's bytes.
            value: match (rewind, reading) {
                (Some(to), _) => Given::Rewind(to),
                (None, Some(_)) => Given::reading(v.get("value")?)?,
                _ if v["control"]
                    .as_str()
                    .is_some_and(|c| c == crate::draws::COMMIT || c == crate::draws::REVEAL) =>
                {
                    Given::Draw(v.get("value")?.clone())
                }
                (None, None) => Given::parse(v.get("value")?)?,
            },
            writer: v
                .get("writer")
                .map_or(Some("you"), Value::as_str)?
                .to_string(),
            player: v.get("player").map_or(Some(1), Value::as_u64)? as u32,
            as_of: match reading {
                Some(_) => Some(v.get("as_of")?.as_i64()?),
                None => None,
            },
            arrived: 0,
        })
    }
    pub fn to_json(&self) -> Value {
        let value = self.value.to_json();
        if self.control == SEAT {
            let state = match self.value {
                Given::Number(n) => SEATS.get((n as usize).wrapping_sub(1)).copied(),
                _ => None,
            };
            return json!({"t": self.t, "seq": self.seq, "seat": {"player": self.player, "state": state},
                          "writer": self.writer, "player": self.player});
        }
        if let Given::Rewind(_) = self.value {
            return json!({"t": self.t, "seq": self.seq, "rewind": value, "writer": self.writer, "player": self.player});
        }
        if let Given::Carry { .. } = self.value {
            return json!({"t": self.t, "seq": self.seq, "carry": value, "writer": self.writer, "player": self.player});
        }
        if let Given::Profile { arrays, .. } = &self.value {
            return json!({"t": self.t, "seq": self.seq, "profile": value, "arrays": arrays, "writer": self.writer, "player": self.player});
        }
        match self.as_of {
            None => {
                json!({"t": self.t, "seq": self.seq, "control": self.control, "value": value, "writer": self.writer, "player": self.player})
            }
            Some(as_of) => {
                json!({"t": self.t, "seq": self.seq, "reading": self.control, "value": value, "as_of": as_of, "writer": self.writer, "player": self.player})
            }
        }
    }
}

/// The input track by control or reading, each in the track's order: by time, player and seq.
pub type Track = BTreeMap<String, Vec<Entry>>;

/// The track of `entries`, each arriving in the order given.
pub fn track_of(entries: &[Entry]) -> Track {
    let mut out: Track = BTreeMap::new();
    for (n, e) in entries.iter().enumerate() {
        let e = Entry {
            arrived: n as u64,
            ..e.clone()
        };
        out.entry(e.control.clone()).or_default().push(e);
    }
    for list in out.values_mut() {
        list.sort_by_key(|e| (e.t, e.player, e.seq));
    }
    out
}

pub fn row_bytes(row: &Value, bodies: &[&String]) -> Vec<u8> {
    let index_of = |id: &Value| {
        let at = id
            .as_str()
            .and_then(|id| bodies.binary_search_by(|b| b.as_str().cmp(id)).ok());
        at.map_or(u32::MAX, |i| i as u32)
    };
    let kinds = deep_canvas_physics::occurrence::KINDS;
    let kind = row["kind"]
        .as_str()
        .and_then(|k| kinds.iter().position(|x| *x == k));
    let number = |v: &Value| v.as_f64().unwrap_or(0.0);
    let mut out = Vec::with_capacity(64);
    out.extend((row["step"].as_u64().unwrap_or(0) as u32).to_le_bytes());
    out.extend((kind.unwrap_or(0) as u32).to_le_bytes());
    out.extend(index_of(&row["a"]).to_le_bytes());
    out.extend(index_of(&row["b"]).to_le_bytes());
    for part in 0..3 {
        out.extend(number(&row["point"][part]).to_le_bytes());
    }
    out.extend(number(&row["speed"]).to_le_bytes());
    out.extend(number(&row["impulse"]).to_le_bytes());
    out.extend([0; 8]);
    out
}

pub fn entries_read_by_logic(form: &Value) -> Vec<Value> {
    let items = form.get("items").and_then(Value::as_object);
    let read = |list: &str| {
        items.into_iter().flatten().any(|(_, i)| {
            let reads = i.pointer("/params/reads").and_then(Value::as_array);
            reads.is_some_and(|r| r.iter().any(|name| name == list))
        })
    };
    let mut out = Vec::new();
    for (id, world) in form["worlds"].as_object().into_iter().flatten() {
        let list = format!("{id}.occurrences");
        if !read(&list) {
            continue;
        }
        let mut bodies: Vec<&String> = (world["bodies"].as_object().into_iter().flatten())
            .map(|(body, _)| body)
            .collect();
        bodies.sort();
        let rows = form["occurrences"][&list].as_array();
        for (seq, row) in rows.into_iter().flatten().enumerate() {
            let bytes = deep_canvas::base64::encode(&row_bytes(row, &bodies));
            out.push(json!({"t": row["t"], "seq": seq, "row": bytes, "list": list}));
        }
    }
    out.extend(
        (form[LOGIC_READS].as_array().into_iter())
            .flatten()
            .cloned(),
    );
    out
}

pub const LOGIC_READS: &str = "logic_reads";

pub fn readings(name: &str, step: i64, from: i64, values: Vec<Given>) -> Vec<Entry> {
    let entry = |(k, value)| Entry {
        t: match from + k as i64 {
            0 => -1,
            k => k * step,
        },
        seq: 0,
        control: name.to_string(),
        value,
        writer: "physics".to_string(),
        player: 0,
        as_of: None,
        arrived: 0,
    };
    values.into_iter().enumerate().map(entry).collect()
}

pub fn packed(name: &str, step: i64, values: &[Given]) -> Value {
    let width = values.first().map_or(1, |v| v.bytes().len() / 8);
    let bytes: Vec<u8> = values.iter().flat_map(Given::bytes).collect();
    json!({"read": name, "step": step, "width": width, "values": deep_canvas::base64::encode(&bytes)})
}

fn unpacked(v: &Value) -> Option<Vec<Entry>> {
    let bytes = deep_canvas::base64::decode(v.get("values")?.as_str()?)?;
    let numbers = bytes
        .as_chunks::<8>()
        .0
        .iter()
        .map(|b| f64::from_le_bytes(*b));
    let numbers: Vec<f64> = numbers.collect();
    let width = v.get("width")?.as_u64()? as usize;
    let given = |n: &[f64]| match n {
        [one] => Given::Number(*one),
        many => Given::Vector(many.to_vec()),
    };
    let values = numbers.chunks_exact(width.max(1)).map(given).collect();
    Some(readings(
        v.get("read")?.as_str()?,
        v.get("step")?.as_i64()?,
        0,
        values,
    ))
}

pub fn entries(v: &Value) -> Option<Vec<Entry>> {
    match v.get("read") {
        Some(_) => unpacked(v),
        None => Entry::parse(v).map(|e| vec![e]),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_actions_entry_is_its_tag_its_index_or_side_and_two_i32_in_16_bytes() {
        let words = |v: Value| {
            let bytes = Given::parse(&v).expect("an entry").bytes();
            [0, 4, 8, 12].map(|o| i32::from_le_bytes(bytes[o..o + 4].try_into().expect("a word")))
        };
        assert_eq!(words(json!({"action": 3, "repeat": 2})), [0, 3, 2, 0]);
        assert_eq!(
            words(json!({"stick": "right", "x": 32, "y": -16})),
            [1, 1, 32, -16]
        );
        assert_eq!(
            words(json!({"trigger": "r2", "value": 8192})),
            [5, 1, 8192, 0]
        );
        assert_eq!(words(json!({"release": 7})), [3, 7, 0, 0]);
        assert_eq!(words(json!({"lock_end": "esc"})), [4, 0, 0, 0]);
        assert_eq!(
            words(json!({"dx": 64, "dy": -20, "raw": true})),
            [2, 1, 64, -20]
        );
        assert_eq!(
            words(json!({"dx": 64, "dy": -20, "raw": false})),
            [2, 0, 64, -20]
        );
        assert_eq!(
            words(json!({"stick": "left", "x": 19_660, "y": -8_192})),
            [1, 0, 19_660, -8_192]
        );
        for written in [
            json!({"dx": 64, "dy": -20, "raw": true}),
            json!({"release": 7}),
            json!({"lock_end": "esc"}),
            json!({"action": 3, "repeat": 2}),
            json!({"stick": "left", "x": -64, "y": 0}),
            json!({"trigger": "l2", "value": 0}),
        ] {
            assert_eq!(Given::parse(&written).expect("an entry").to_json(), written);
        }
    }

    /// #539: a pick entry's value is `u32 set, 4 zero bytes, i64 key[0], i64 key[1]`, read back
    /// from its track form; a number stays an f64.
    #[test]
    fn a_pick_value_lays_out_as_24_bytes() {
        let e =
            Entry::parse(&json!({"t": 0, "control": "place", "value": {"set": 1, "key": [-7, 3]}}))
                .expect("a pick entry");
        let mut want = 1u32.to_le_bytes().to_vec();
        want.extend([0; 4]);
        want.extend((-7i64).to_le_bytes());
        want.extend(3i64.to_le_bytes());
        assert_eq!(e.value.bytes(), want);
        assert_eq!(Entry::parse(&e.to_json()), Some(e));
        assert_eq!(Given::from(0.5).bytes(), 0.5f64.to_le_bytes().to_vec());
        assert_eq!(
            Entry::parse(&json!({"t": 0, "control": "place", "value": {"set": 8, "key": [0, 0]}})),
            None
        );
    }
}
