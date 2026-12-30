use serde_json::{json, Map, Value};

use super::{mods_of, pair, refused, Refused, Session};
use crate::scroll;
use crate::text::{Did, Field, Spec as TextSpec};
use crate::track::{Entry, Writer};

struct Grid {
    origin: [f64; 2],
    cell: [f64; 2],
    size: Option<[i64; 2]>,
}

impl Grid {
    fn of(doc: &Value, set: &str) -> Option<Grid> {
        let item = doc.get("items")?.get(set)?;
        let grid = item.pointer("/params/grid")?;
        let cell = match grid.get("cell")? {
            Value::Number(side) => [side.as_f64()?; 2],
            sides => pair(Some(sides))?,
        };
        let size = grid
            .get("size")
            .and_then(Value::as_array)
            .and_then(|s| Some([s.first()?.as_i64()?, s.get(1)?.as_i64()?]));
        Some(Grid {
            origin: pair(item.pointer("/at/pos")).unwrap_or([0.0, 0.0]),
            cell,
            size,
        })
    }

    fn holds(&self, cell: [i64; 2]) -> bool {
        let inside =
            |[cols, rows]: [i64; 2]| (0..cols).contains(&cell[0]) && (0..rows).contains(&cell[1]);
        self.size.is_none_or(inside)
    }

    fn cell_at(&self, w: [f64; 2]) -> Option<[i64; 2]> {
        let cell = [0, 1].map(|k| ((w[k] - self.origin[k]) / self.cell[k] + 0.5).floor() as i64);
        self.holds(cell).then_some(cell)
    }
}

struct Pressed {
    serial: u32,
    value: Value,
}

enum Kind {
    Point {
        grid: Option<Grid>,
        focus: [i64; 2],
        pressed: Option<Pressed>,
    },
    Text {
        spec: TextSpec,
        field: Field,
    },
    Scroll {
        spec: scroll::Spec,
        default: i64,
    },
    Actions,
}

struct Game {
    id: String,
    document: bool,
    kind: Kind,
}

#[derive(Default)]
pub(super) struct Games {
    list: Vec<Game>,
}

impl Games {
    pub(super) fn of(doc: &Value) -> Games {
        let controls = doc.get("controls").and_then(Value::as_object);
        let game = |(id, c): (&String, &Value)| {
            let class = c.get("class").and_then(Value::as_str);
            let kind = match c.get("kind")?.as_str()? {
                "point" => Kind::Point {
                    grid: c
                        .get("on")
                        .and_then(Value::as_str)
                        .and_then(|set| Grid::of(doc, set)),
                    focus: [0, 0],
                    pressed: None,
                },
                "text" => Kind::Text {
                    spec: TextSpec::of(c)?,
                    field: Field::default(),
                },
                "scroll" if class == Some("document") => Kind::Scroll {
                    spec: scroll::Spec::of(c)?,
                    default: c.get("default").and_then(Value::as_i64).unwrap_or(0),
                },
                crate::actions::KIND => Kind::Actions,
                _ => return None,
            };
            Some(Game {
                id: id.clone(),
                document: !matches!(class, Some("view" | "viewer")),
                kind,
            })
        };
        Games {
            list: controls.into_iter().flatten().filter_map(game).collect(),
        }
    }

    pub(super) fn pressed(&self) -> bool {
        let held =
            |game: &Game| matches!(&game.kind, Kind::Point { pressed, .. } if pressed.is_some());
        self.list.iter().any(held)
    }
}

fn placed(phase: &str, button: &str, cell: Option<[i64; 2]>, held: [bool; 2]) -> Value {
    let mut value = json!({"phase": phase, "button": button,
        "mods": {"shift": held[0], "ctrl": false, "alt": false, "meta": held[1]}});
    if let Some(cell) = cell {
        value["cell"] = json!(cell);
    }
    value
}

fn wrote(appended: usize, dropped: usize, value: Value) -> Value {
    json!({"value": value, "appended": appended, "dropped": dropped})
}

impl Session {
    pub(super) fn point_ends(&mut self, t: i64) -> Value {
        let mut ended = wrote(0, 0, Value::Null);
        for at in 0..self.games.list.len() {
            let Kind::Point { pressed, .. } = &mut self.games.list[at].kind else {
                continue;
            };
            if let Some(Pressed { serial, mut value }) = pressed.take() {
                value["phase"] = json!("release");
                self.end(t);
                ended = self.game_entries_by(at, vec![value], t, serial);
            }
        }
        ended
    }

    fn game_entries(&mut self, at: usize, values: Vec<Value>, t: i64) -> Value {
        let serial = match self.games.list[at].document {
            true => self.next_serial(),
            false => self.serial,
        };
        self.game_entries_by(at, values, t, serial)
    }

    fn game_entries_by(&mut self, at: usize, values: Vec<Value>, t: i64, serial: u32) -> Value {
        let last = values.last().cloned().unwrap_or(Value::Null);
        if !self.games.list[at].document {
            return wrote(0, 0, last);
        }
        let id = self.games.list[at].id.clone();
        let (appended, mut dropped) = (values.len(), 0);
        for value in values {
            let entry = Entry::new(t, id.clone(), value, Writer::You, Some(serial));
            dropped += self.track.append(entry);
        }
        wrote(appended, dropped, last)
    }

    fn game_read(&self, at: usize, t: i64) -> Value {
        let game = &self.games.list[at];
        let held = self.track.last_at(&game.id, t).map(|e| e.value_at(t));
        let value = held.unwrap_or_else(|| match &game.kind {
            Kind::Text { .. } => json!(""),
            Kind::Scroll { spec, default } => json!(spec.clamp(*default)),
            Kind::Point { .. } | Kind::Actions => Value::Null,
        });
        json!({"value": value, "count": self.track.count_at(&game.id, t)})
    }

    fn game_key(&mut self, at: usize, op: &Map<String, Value>, t: i64) -> Result<Value, Refused> {
        let key = op.get("key").and_then(Value::as_str).unwrap_or("");
        if matches!(self.games.list[at].kind, Kind::Actions) {
            return self.action_key(key, op, t);
        }
        self.advance(t, true);
        let up = op.get("phase").and_then(Value::as_str) == Some("up");
        if up || self.planted.no_keyboard {
            return Ok(wrote(0, 0, self.game_read(at, t)["value"].clone()));
        }
        let mods = mods_of(op.get("mods"));
        let held = self.track.last_at(&self.games.list[at].id, t);
        let values = match &mut self.games.list[at].kind {
            Kind::Point { grid, focus, .. } => {
                let step = match key {
                    "ArrowLeft" => [-1, 0],
                    "ArrowRight" => [1, 0],
                    "ArrowUp" => [0, -1],
                    "ArrowDown" => [0, 1],
                    _ => [0, 0],
                };
                let to = [focus[0] + step[0], focus[1] + step[1]];
                if grid.as_ref().is_some_and(|grid| grid.holds(to)) {
                    *focus = to;
                }
                let cell = grid.is_some().then_some(*focus);
                let held = [mods.shift, mods.cmd];
                match key {
                    "Enter" => vec![
                        placed("press", "primary", cell, held),
                        placed("release", "primary", cell, held),
                    ],
                    _ => Vec::new(),
                }
            }
            Kind::Text { spec, field } => {
                let did = match key {
                    "Enter" => field.enter(*spec, mods.cmd, false),
                    "Backspace" => field.backspace(),
                    "Escape" => field.escape(),
                    typed if typed.chars().count() == 1 => field.typed(*spec, typed),
                    _ => Did::Edited,
                };
                match did {
                    Did::Commit(text) => vec![json!(text)],
                    _ => Vec::new(),
                }
            }
            Kind::Scroll { spec, default } => {
                let from = held.and_then(|e| e.value.as_i64()).unwrap_or(*default);
                let from = spec.clamp(from);
                let to = scroll::key(spec, from, key).filter(|to| *to != from);
                to.into_iter().map(|to| json!(to)).collect()
            }
            Kind::Actions => Vec::new(),
        };
        if values.is_empty() {
            return Ok(wrote(0, 0, self.game_read(at, t)["value"].clone()));
        }
        self.begin(t);
        self.end(t);
        Ok(self.game_entries(at, values, t))
    }

    fn game_tool(&mut self, at: usize, op: &Map<String, Value>, t: i64) -> Result<Value, Refused> {
        self.advance(t, true);
        let game = &self.games.list[at];
        let value = op.get("value").cloned().unwrap_or(Value::Null);
        let fits = match (&game.kind, value.as_str()) {
            (Kind::Text { spec, .. }, Some(text)) => text.len() <= spec.max_bytes as usize,
            _ => false,
        };
        if !game.document || !fits {
            return Ok(json!({"appended": 0, "dropped": 0, "refused": "not_a_parameter"}));
        }
        let (writer, serial) = match self.planted.tool_stamps_you {
            true => (Writer::You, Some(self.next_serial())),
            false => (Writer::Agent, None),
        };
        let id = self.games.list[at].id.clone();
        let dropped = self.track.append(Entry::new(t, id, value, writer, serial));
        Ok(json!({"appended": 1, "dropped": dropped}))
    }

    fn point_pointer(&mut self, op: &Map<String, Value>, t: i64) -> Option<Result<Value, Refused>> {
        let phase = op.get("phase").and_then(Value::as_str)?;
        let w = self.world(pair(op.get("at"))?);
        let button = op
            .get("button")
            .and_then(Value::as_str)
            .unwrap_or("primary");
        let mods = mods_of(op.get("mods"));
        let over = |game: &Game| match &game.kind {
            Kind::Point { grid, pressed, .. } => {
                let cell = grid.as_ref().and_then(|grid| grid.cell_at(w));
                match phase {
                    "down" => cell.filter(|_| pressed.is_none()).map(Some),
                    "up" => pressed.is_some().then_some(cell),
                    _ => None,
                }
            }
            _ => None,
        };
        let mut found = self.games.list.iter().enumerate();
        let (at, cell) = found.find_map(|(at, game)| Some((at, over(game)?)))?;
        if self.gesture.is_some() {
            return None;
        }
        let down = phase == "down";
        self.advance(t, !down);
        if let Kind::Point { focus, .. } = &mut self.games.list[at].kind {
            *focus = cell.unwrap_or(*focus);
        }
        let value = match down {
            true => {
                self.begin(t);
                placed("press", button, cell, [mods.shift, mods.cmd])
            }
            false => {
                self.end(t);
                placed("release", button, cell, [mods.shift, mods.cmd])
            }
        };
        let done = self.game_entries(at, vec![value.clone()], t);
        let serial = self.serial;
        if let Kind::Point { pressed, .. } = &mut self.games.list[at].kind {
            *pressed = down.then_some(Pressed { serial, value });
        }
        Some(Ok(done))
    }

    pub(super) fn game_op(
        &mut self,
        kind: &str,
        op: &Map<String, Value>,
        t: Option<i64>,
    ) -> Option<Result<Value, Refused>> {
        let named = op.get("control").and_then(Value::as_str);
        let at = named.and_then(|id| self.games.list.iter().position(|game| game.id == id));
        let Some(t) = t else {
            return at.map(|_| Err(refused("bad_input", "t")));
        };
        match (kind, at) {
            ("pointer", _) => self.point_pointer(op, t),
            ("key", Some(at)) if op.get("code").is_none() => Some(self.game_key(at, op, t)),
            ("tool", Some(at)) => Some(self.game_tool(at, op, t)),
            ("read", Some(at)) if op.get("channel").is_none() => {
                if t > self.playhead {
                    self.advance(t, true);
                }
                Some(Ok(self.game_read(at, t)))
            }
            _ => None,
        }
    }
}
