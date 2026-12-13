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
        let entry = |Wrote {
                         t,
                         control,
                         value,
                         serial,
                     }| {
            json!({"t": t, "control": control, "value": value, "writer": "you", "serial": serial, "player": 1})
        };
        wrote.into_iter().map(entry).collect()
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
}
