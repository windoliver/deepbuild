use serde_json::{json, Map, Value};

use super::{pair, refused, Refused, Session};
use crate::actions::{Live, Wrote};
use crate::pads::{Reading, Row, STICKS};
use crate::track::{Entry, Writer};

pub(super) struct Actions {
    live: Live,
    doc: Value,
    app: Row,
    web: Row,
}

impl Actions {
    pub(super) fn of(doc: &Value, planted: Option<&str>, frame: i64) -> Actions {
        let live = Live::of(doc).planted(planted).framed(frame);
        Actions {
            doc: match live.specs.is_empty() {
                true => Value::Null,
                false => doc.clone(),
            },
            live,
            app: Row::default(),
            web: Row::default(),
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
                player: None,
                device: None,
            });
        }
        json!({"appended": appended, "dropped": dropped})
    }

    pub(super) fn actions_due(&mut self, t: i64) -> usize {
        let due = self.actions.live.due(t);
        self.wrote(due)["appended"].as_u64().unwrap_or(0) as usize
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
        let Actions { live, doc, .. } = &mut self.actions;
        let wrote = live.key(doc, code, down, t, serial);
        Ok(self.wrote(wrote))
    }

    pub(crate) fn lock_look(&mut self, button: &str) -> bool {
        self.actions.live.lock_on(button)
    }

    pub(super) fn looked(&mut self, op: &Map<String, Value>, t: i64) -> Result<Value, Refused> {
        let delta = pair(op.get("delta")).ok_or_else(|| refused("bad_input", "delta"))?;
        self.advance(t, true);
        let serial = self.next_serial();
        let motion = crate::look::Motion::read(delta, pair(op.get("unaccelerated")));
        let wrote = self.actions.live.look(motion, t, serial);
        let mut done = self.wrote(wrote);
        done["input_work"] = json!(1);
        Ok(done)
    }

    pub(super) fn pad(&mut self, op: &Map<String, Value>, t: i64) -> Result<Value, Refused> {
        let bad = |what: &'static str| refused("bad_input", what);
        self.advance(t, true);
        let serial = self.next_serial();
        let Actions {
            live,
            doc,
            app,
            web,
        } = &mut self.actions;
        let readings = match op.get("row").and_then(Value::as_str) {
            Some("app") => {
                let elements = op.get("elements").and_then(Value::as_object);
                app.app(elements.ok_or_else(|| bad("elements"))?)
            }
            Some("web") => {
                let buttons = indexed(op.get("buttons")).ok_or_else(|| bad("buttons"))?;
                let axes = indexed(op.get("axes")).ok_or_else(|| bad("axes"))?;
                web.web(&buttons, &axes)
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
            .flat_map(|reading| live.pad(doc, reading, t, serial))
            .collect();
        Ok(self.wrote(wrote))
    }
}
