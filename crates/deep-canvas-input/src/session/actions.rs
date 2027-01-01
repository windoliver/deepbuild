use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use super::{pair, refused, Refused, Session};
use crate::actions::Wrote;
use crate::local::Players;
use crate::pads::{Reading, Row, STICKS};
use crate::track::{Entry, Writer};

pub(super) struct Actions {
    players: Players,
    doc: Value,
    app: BTreeMap<u32, Row>,
    web: BTreeMap<u32, Row>,
}

impl Actions {
    pub(super) fn of(doc: &Value, planted: Option<&str>, frame: i64) -> Actions {
        let players = Players::of(doc, planted).framed(frame);
        Actions {
            doc: match players.specs.is_empty() {
                true => Value::Null,
                false => doc.clone(),
            },
            players,
            app: BTreeMap::new(),
            web: BTreeMap::new(),
        }
    }
}

fn indexed(v: Option<&Value>) -> Option<Vec<(usize, f64)>> {
    let Some(v) = v else {
        return Some(Vec::new());
    };
    v.as_object()?
        .iter()
        .map(|(index, value)| Some((index.parse().ok()?, value.as_f64()?)))
        .collect()
}

impl Session {
    fn wrote(&mut self, entries: Vec<Wrote>) -> Value {
        let appended = entries.len();
        let mut dropped = 0;
        for wrote in entries {
            let unstamped =
                self.planted.lock_end_without_serial && wrote.value.get("lock_end").is_some();
            dropped += self.track.append(Entry {
                t: wrote.t,
                seq: 0,
                control: wrote.control,
                value: wrote.value,
                samples: None,
                writer: Writer::You,
                serial: (!unstamped).then_some(wrote.serial),
                player: wrote.player,
                device: None,
                ended: None,
            });
        }
        json!({"appended": appended, "dropped": dropped})
    }

    pub(super) fn actions_due(&mut self, t: i64) -> usize {
        let due = self.actions.players.due(t);
        self.wrote(due)["appended"].as_u64().unwrap_or(0) as usize
    }

    pub(super) fn seated(&self, t: i64) -> Option<(i64, Option<u8>)> {
        self.actions.players.pointer_at(t)
    }

    pub(super) fn action_key(
        &mut self,
        code: &str,
        op: &Map<String, Value>,
        t: i64,
    ) -> Result<Value, Refused> {
        let down = match op.get("phase").and_then(Value::as_str) {
            None | Some("down") => true,
            Some("up") => false,
            Some(_) => return Err(refused("bad_input", "phase")),
        };
        self.advance(t, true);
        let serial = self.next_serial();
        let Actions { players, doc, .. } = &mut self.actions;
        let wrote = players.by_keys(doc, t, serial, |live, at| {
            live.key(doc, code, down, at, serial)
        });
        Ok(self.wrote(wrote))
    }

    pub(crate) fn lock_look(&mut self, button: &str) -> bool {
        let serial = self.next_serial();
        self.actions.players.keys().lock_on(button, serial)
    }

    pub(super) fn look_locked(&mut self) -> bool {
        self.actions.players.keys().locked()
    }

    pub(super) fn actions_left(&mut self, cause: &str, t: i64) -> Value {
        let mut wrote = self.actions.players.left(cause, t);
        if let (true, Some(last)) = (self.planted.release_without_press, wrote.last()) {
            let value = json!({"release": 1});
            wrote.push(Wrote {
                value,
                ..last.clone()
            });
        }
        self.wrote(wrote)
    }

    pub(super) fn looked(&mut self, op: &Map<String, Value>, t: i64) -> Result<Value, Refused> {
        let delta = pair(op.get("delta")).ok_or_else(|| refused("bad_input", "delta"))?;
        self.advance(t, true);
        let serial = self.next_serial();
        let motion = crate::look::Motion::read(delta, pair(op.get("unaccelerated")));
        let Actions { players, doc, .. } = &mut self.actions;
        let wrote = players.by_keys(doc, t, serial, |live, at| live.look(motion, at, serial));
        let mut done = self.wrote(wrote);
        done["input_work"] = json!(1);
        Ok(done)
    }

    pub(super) fn pad(&mut self, op: &Map<String, Value>, t: i64) -> Result<Value, Refused> {
        let bad = |what: &'static str| refused("bad_input", what);
        self.advance(t, true);
        let serial = self.next_serial();
        let slot = match op.get("slot") {
            None => 0,
            Some(slot) => {
                let slot = slot.as_u64().and_then(|n| u32::try_from(n).ok());
                slot.ok_or_else(|| bad("slot"))?
            }
        };
        let Actions {
            players,
            doc,
            app,
            web,
        } = &mut self.actions;
        match op.get("connected").map(Value::as_bool) {
            None => {}
            Some(Some(true)) => {
                let wrote = players.back(doc, slot, t, serial);
                return Ok(self.wrote(wrote));
            }
            Some(Some(false)) => {
                app.remove(&slot);
                web.remove(&slot);
                let wrote = players.gone(slot, t, serial);
                return Ok(self.wrote(wrote));
            }
            Some(None) => return Err(bad("connected")),
        }
        let readings = match op.get("row").and_then(Value::as_str) {
            Some("app") => {
                let elements = op.get("elements").and_then(Value::as_object);
                let row = app.entry(slot).or_default();
                row.app(elements.ok_or_else(|| bad("elements"))?)
            }
            Some("web") => {
                let buttons = indexed(op.get("buttons")).ok_or_else(|| bad("buttons"))?;
                let axes = indexed(op.get("axes")).ok_or_else(|| bad("axes"))?;
                web.entry(slot).or_default().web(&buttons, &axes)
            }
            Some(_) => return Err(bad("row")),
            None => {
                let named = op.get("stick").and_then(Value::as_str);
                let stick = STICKS.iter().position(|s| Some(*s) == named);
                vec![Reading::Stick {
                    stick: stick.ok_or_else(|| bad("stick"))?,
                    raw: pair(op.get("value")).ok_or_else(|| bad("value"))?,
                }]
            }
        };
        let wrote = readings
            .iter()
            .flat_map(|reading| players.by_pad(doc, slot, reading, t, serial))
            .collect();
        Ok(self.wrote(wrote))
    }
}
