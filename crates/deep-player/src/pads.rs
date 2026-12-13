use std::collections::BTreeMap;

use deep_canvas_input::actions::{Live, Wrote};
use deep_canvas_input::pads::Row;
use serde_json::{json, Value};

#[derive(Default)]
struct Pad {
    row: Row,
    buttons: Vec<f64>,
    axes: Vec<f64>,
}

#[derive(Default)]
pub struct Pads {
    live: Option<Live>,
    pads: BTreeMap<u32, Pad>,
    serial: u32,
}

fn changed(now: &[f64], was: &mut Vec<f64>) -> Vec<(usize, f64)> {
    was.resize(now.len(), 0.0);
    let moved = now.iter().copied().enumerate();
    let moved: Vec<(usize, f64)> = moved
        .filter(|(index, value)| was[*index] != *value)
        .collect();
    was.copy_from_slice(now);
    moved
}

fn entry(
    Wrote {
        t,
        control,
        value,
        serial,
    }: Wrote,
) -> Value {
    json!({"t": t, "control": control, "value": value, "writer": "you", "serial": serial, "player": 1})
}

impl Pads {
    pub fn read(
        &mut self,
        doc: &Value,
        slot: u32,
        buttons: &[f64],
        axes: &[f64],
        t: i64,
    ) -> Vec<Value> {
        let pad = self.pads.entry(slot).or_default();
        let pressed = changed(buttons, &mut pad.buttons);
        let readings = pad.row.web(&pressed, &changed(axes, &mut pad.axes));
        let live = self.live.get_or_insert_with(|| Live::of(doc));
        let mut wrote = live.due(t);
        if !readings.is_empty() {
            self.serial += 1;
        }
        for reading in &readings {
            wrote.extend(live.pad_of(slot, doc, reading, t, self.serial));
        }
        wrote.into_iter().map(entry).collect()
    }

    pub fn key(&mut self, doc: &Value, code: &str, down: bool, t: i64) -> Vec<Value> {
        let live = self.live.get_or_insert_with(|| Live::of(doc));
        self.serial += 1;
        let wrote = live.key(doc, code, down, t, self.serial);
        wrote.into_iter().map(entry).collect()
    }

    pub fn due(&mut self, t: i64) -> Vec<Value> {
        let Some(live) = self.live.as_mut() else {
            return Vec::new();
        };
        live.due(t).into_iter().map(entry).collect()
    }

    pub fn gone(&mut self, doc: &Value, slot: u32, t: i64) -> Vec<Value> {
        let Some(pad) = self.pads.get(&slot) else {
            return Vec::new();
        };
        let (buttons, axes) = (vec![0.0; pad.buttons.len()], vec![0.0; pad.axes.len()]);
        let wrote = self.read(doc, slot, &buttons, &axes, t);
        self.pads.remove(&slot);
        wrote
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> Value {
        json!({"controls": {"moves": {"kind": "actions",
            "actions": {"jump": {"pad": ["south"], "release": true}},
            "sticks": {"left": {"dead_zone": 0.2}},
            "triggers": {"r2": {"dead_zone": 0.05}}}}})
    }

    const SECOND: i64 = deep_canvas::grammar::FLICKS_PER_SECOND;

    fn held_fixture() -> Value {
        json!({"controls": {"moves": {"kind": "actions",
            "actions": {"fire": {"pad": ["south"], "release": true,
                                 "key_repeat": {"delay": 0.4, "rate": 10}},
                        "guard": {"pad": ["east"], "release": true}},
            "sticks": {"left": {"dead_zone": 0.2}},
            "triggers": {"r2": {"dead_zone": 0.05}}}}})
    }

    fn sample(south: f64, east: f64, tilt: f64, pull: f64) -> ([f64; 16], [f64; 4]) {
        let mut buttons = [0.0; 16];
        (buttons[0], buttons[1], buttons[7]) = (south, east, pull);
        (buttons, [tilt, 0.0, 0.0, 0.0])
    }

    fn values(entries: &[Value]) -> Vec<Value> {
        entries.iter().map(|e| e["value"].clone()).collect()
    }

    #[test]
    fn a_standard_pad_at_rest_writes_nothing_and_each_change_writes_once() {
        let (doc, mut pads) = (fixture(), Pads::default());
        let mut buttons = [0.0; 16];
        let mut axes = [0.0; 4];
        assert_eq!(pads.read(&doc, 0, &buttons, &axes, 0), [] as [Value; 0]);
        buttons[0] = 1.0;
        let pressed = pads.read(&doc, 0, &buttons, &axes, 10);
        assert_eq!(values(&pressed), [json!({"action": 0, "repeat": 0})]);
        assert_eq!(pressed[0]["serial"], 1);
        assert_eq!(pads.read(&doc, 0, &buttons, &axes, 20), [] as [Value; 0]);
        (axes[0], axes[1]) = (0.5, 0.25);
        let tilted = pads.read(&doc, 0, &buttons, &axes, 30);
        assert_eq!(
            values(&tilted),
            [json!({"stick": "left", "x": 32, "y": -16})]
        );
        buttons[7] = 0.25;
        let pulled = pads.read(&doc, 0, &buttons, &axes, 40);
        assert_eq!(values(&pulled), [json!({"trigger": "r2", "value": 8192})]);
        assert_eq!(pulled[0]["serial"], 3);
    }

    #[test]
    fn two_pads_keep_their_own_readings() {
        let (doc, mut pads) = (fixture(), Pads::default());
        let mut held = [0.0; 16];
        held[0] = 1.0;
        assert_eq!(pads.read(&doc, 0, &held, &[0.0; 4], 0).len(), 1);
        assert_eq!(pads.read(&doc, 1, &[0.0; 16], &[0.0; 4], 0).len(), 0);
        assert_eq!(pads.read(&doc, 1, &held, &[0.0; 4], 10).len(), 1);
        let first = pads.read(&doc, 0, &[0.0; 16], &[0.0; 4], 20);
        assert_eq!(values(&first), [json!({"release": 0})]);
        let second = pads.read(&doc, 1, &[0.0; 16], &[0.0; 4], 30);
        assert_eq!(values(&second), [json!({"release": 0})]);
        assert_eq!(second[0]["t"], 30);
    }

    #[test]
    fn a_lost_pad_releases_its_hold_centres_its_axes_and_stops_its_repeats_once() {
        let (doc, mut pads) = (held_fixture(), Pads::default());
        let (buttons, axes) = sample(1.0, 0.0, 1.0, 1.0);
        let held = pads.read(&doc, 0, &buttons, &axes, 0);
        assert_eq!(held.len(), 3);
        let lost = pads.gone(&doc, 0, SECOND / 10);
        assert_eq!(
            values(&lost),
            [
                json!({"release": 0}),
                json!({"trigger": "r2", "value": 0}),
                json!({"stick": "left", "x": 0, "y": 0})
            ]
        );
        assert!(lost.iter().all(|e| e["t"] == SECOND / 10));
        let (rest, still) = sample(0.0, 0.0, 0.0, 0.0);
        assert_eq!(
            pads.read(&doc, 1, &rest, &still, 2 * SECOND),
            [] as [Value; 0]
        );
        assert_eq!(pads.gone(&doc, 0, 3 * SECOND), [] as [Value; 0]);
    }

    #[test]
    fn a_lost_pad_leaves_another_pads_hold_and_a_neutral_pad_writes_nothing() {
        let (doc, mut pads) = (held_fixture(), Pads::default());
        let (south, at_rest) = sample(1.0, 0.0, 0.0, 0.0);
        let (east, _) = sample(0.0, 1.0, 0.0, 0.0);
        let (rest, _) = sample(0.0, 0.0, 0.0, 0.0);
        pads.read(&doc, 0, &south, &at_rest, 0);
        pads.read(&doc, 1, &east, &at_rest, 0);
        let lost = pads.gone(&doc, 0, SECOND / 20);
        assert_eq!(values(&lost), [json!({"release": 0})]);
        let later = pads.read(&doc, 1, &rest, &at_rest, SECOND / 10);
        assert_eq!(values(&later), [json!({"release": 1})]);
        assert_eq!(pads.gone(&doc, 1, SECOND / 5), [] as [Value; 0]);
    }

    #[test]
    fn a_key_holds_its_action_beside_a_pad_until_its_own_release() {
        let doc = json!({"controls": {"moves": {"kind": "actions",
            "actions": {"jump": {"pad": ["south"], "release": true},
                        "walk": {"keys": ["KeyW"], "release": true}}}}});
        let mut pads = Pads::default();
        let (south, at_rest) = sample(1.0, 0.0, 0.0, 0.0);
        pads.read(&doc, 0, &south, &at_rest, 0);
        let down = pads.key(&doc, "KeyW", true, SECOND / 20);
        assert_eq!(values(&down), [json!({"action": 1, "repeat": 0})]);
        assert_eq!(
            values(&pads.gone(&doc, 0, SECOND / 10)),
            [json!({"release": 0})]
        );
        let up = pads.key(&doc, "KeyW", false, SECOND / 5);
        assert_eq!(values(&up), [json!({"release": 1})]);
        assert_ne!(down[0]["serial"], up[0]["serial"]);
    }

    #[test]
    fn a_pad_lost_in_the_step_it_tilted_centres_its_stick_at_the_next_step() {
        let doc = json!({"items": {"rules": {"kind": "logic@1", "params": {"step_rate": 60, "reads": ["moves"]}}},
            "controls": {"moves": {"kind": "actions", "actions": {},
            "sticks": {"left": {"dead_zone": 0.2}}}}});
        let step = SECOND / 60;
        let mut pads = Pads::default();
        let (rest, _) = sample(0.0, 0.0, 0.0, 0.0);
        pads.read(&doc, 0, &rest, &[0.5, 0.0, 0.0, 0.0], 6 * step);
        assert_eq!(
            pads.read(&doc, 0, &rest, &[1.0, 0.0, 0.0, 0.0], 6 * step),
            [] as [Value; 0]
        );
        assert_eq!(pads.gone(&doc, 0, 6 * step), [] as [Value; 0]);
        assert_eq!(pads.due(7 * step), [] as [Value; 0]);
        let next = pads.due(8 * step);
        assert_eq!(values(&next), [json!({"stick": "left", "x": 0, "y": 0})]);
        assert_eq!(next[0]["t"], 7 * step);
        assert_eq!(pads.due(9 * step), [] as [Value; 0]);
    }

    #[test]
    fn a_replacement_in_the_same_slot_starts_clean() {
        let (doc, mut pads) = (held_fixture(), Pads::default());
        let (buttons, axes) = sample(1.0, 0.0, 1.0, 0.0);
        pads.read(&doc, 0, &buttons, &axes, 0);
        pads.gone(&doc, 0, SECOND / 20);
        let fresh = pads.read(&doc, 0, &buttons, &axes, SECOND / 10);
        assert_eq!(
            values(&fresh),
            [
                json!({"action": 0, "repeat": 0}),
                json!({"stick": "left", "x": 64, "y": 0})
            ]
        );
        assert_eq!(
            pads.read(&doc, 0, &buttons, &axes, SECOND / 5),
            [] as [Value; 0]
        );
    }
}
