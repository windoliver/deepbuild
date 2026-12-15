use serde_json::{Map, Value};

use crate::keys::PAD_BUTTONS;

pub const STICKS: [&str; 2] = ["left", "right"];
pub const TRIGGERS: [&str; 2] = ["l2", "r2"];
pub const FULL_TILT: f64 = 64.0;
pub const FULL_PULL: f64 = 32_767.0;
pub const SHAPES: [&str; 2] = ["axis", "radial"];
pub const PRECISIONS: [&str; 2] = ["coarse", "fine"];
const PRESSED_FROM: f64 = 0.5;

pub const WEB_BUTTONS: [&str; 16] = [
    "south", "east", "west", "north", "l1", "r1", "l2", "r2", "select", "start", "l3", "r3", "up",
    "down", "left", "right",
];
const WEB_TRIGGERS: [usize; 2] = [6, 7];

pub const APP_BUTTONS: [(&str, &str); 12] = [
    ("buttonA", "south"),
    ("buttonB", "east"),
    ("buttonX", "west"),
    ("buttonY", "north"),
    ("leftShoulder", "l1"),
    ("rightShoulder", "r1"),
    ("leftTrigger", "l2"),
    ("rightTrigger", "r2"),
    ("buttonOptions", "select"),
    ("buttonMenu", "start"),
    ("leftThumbstickButton", "l3"),
    ("rightThumbstickButton", "r3"),
];
const APP_TRIGGERS: [&str; 2] = ["leftTrigger", "rightTrigger"];
const APP_STICKS: [&str; 2] = ["leftThumbstick", "rightThumbstick"];
const APP_DPAD: &str = "dpad";
const DPAD: [(&str, usize, f64); 4] = [
    ("up", 1, 1.0),
    ("down", 1, -1.0),
    ("left", 0, -1.0),
    ("right", 0, 1.0),
];

#[derive(Clone, Debug, PartialEq)]
pub enum Reading {
    Button { button: &'static str, down: bool },
    Stick { stick: usize, raw: [f64; 2] },
    Trigger { trigger: usize, raw: f64 },
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stick {
    pub dead_zone: f64,
    pub outer: Option<f64>,
    pub curve: Option<f64>,
    pub radial: bool,
    pub fine: bool,
}

impl Stick {
    fn full(&self) -> f64 {
        match self.fine {
            true => FULL_PULL,
            false => FULL_TILT,
        }
    }

    fn share(&self, size: f64) -> f64 {
        match (self.outer, self.curve) {
            (None, None) => size,
            (outer, curve) => {
                let outer = outer.unwrap_or(1.0);
                let rescaled = ((size - self.dead_zone) / (outer - self.dead_zone)).min(1.0);
                deep_canvas::ops::pow(rescaled, curve.unwrap_or(1.0))
            }
        }
    }

    fn axis(&self, raw: f64) -> i32 {
        let size = raw.abs().min(1.0);
        if size <= self.dead_zone {
            return 0;
        }
        (self.full() * self.share(size)).round().copysign(raw) as i32
    }

    fn around(&self, raw: [f64; 2]) -> [i32; 2] {
        let length = deep_canvas::ops::hypot(raw[0], raw[1]);
        if length <= self.dead_zone {
            return [0, 0];
        }
        let size = length.min(1.0);
        let along = self.share(size) / length;
        raw.map(|v| (self.full() * (v * along).clamp(-1.0, 1.0)).round() as i32)
    }

    pub fn shaped(&self, raw: [f64; 2]) -> [i32; 2] {
        match self.radial {
            true => self.around(raw),
            false => [self.axis(raw[0]), self.axis(raw[1])],
        }
    }
}

pub fn pulled(dead_zone: f64, raw: f64) -> i32 {
    if raw <= dead_zone {
        0
    } else {
        (FULL_PULL * raw.min(1.0)).round() as i32
    }
}

fn pair(v: &Value) -> Option<[f64; 2]> {
    let a = v.as_array()?;
    Some([a.first()?.as_f64()?, a.get(1)?.as_f64()?])
}

#[derive(Clone, Debug, Default)]
pub struct Row {
    pressed: [bool; 16],
    axes: [f64; 4],
}

impl Row {
    fn button(&mut self, button: &str, value: f64, out: &mut Vec<Reading>) {
        let Some(index) = PAD_BUTTONS.iter().position(|b| *b == button) else {
            return;
        };
        let down = value >= PRESSED_FROM;
        if down != self.pressed[index] {
            self.pressed[index] = down;
            out.push(Reading::Button {
                button: PAD_BUTTONS[index],
                down,
            });
        }
    }

    pub fn web(&mut self, buttons: &[(usize, f64)], axes: &[(usize, f64)]) -> Vec<Reading> {
        let mut out = Vec::new();
        for &(index, value) in buttons {
            let Some(button) = WEB_BUTTONS.get(index) else {
                continue;
            };
            if let Some(trigger) = WEB_TRIGGERS.iter().position(|i| *i == index) {
                out.push(Reading::Trigger {
                    trigger,
                    raw: value,
                });
            }
            self.button(button, value, &mut out);
        }
        let mut moved = [false; 2];
        for &(index, value) in axes.iter().filter(|(index, _)| *index < 4) {
            self.axes[index] = value;
            moved[index / 2] = true;
        }
        let left = [self.axes[0], -self.axes[1]];
        let right = [self.axes[2], -self.axes[3]];
        for (stick, raw) in [left, right].into_iter().enumerate() {
            if moved[stick] {
                out.push(Reading::Stick { stick, raw });
            }
        }
        out
    }

    pub fn app(&mut self, elements: &Map<String, Value>) -> Vec<Reading> {
        let mut out = Vec::new();
        for (element, value) in elements {
            if let Some(stick) = APP_STICKS.iter().position(|s| s == element) {
                if let Some([x, y]) = pair(value) {
                    let raw = [x, y];
                    out.push(Reading::Stick { stick, raw });
                }
                continue;
            }
            if element == APP_DPAD {
                let tilt = pair(value).unwrap_or([0.0; 2]);
                for (button, axis, toward) in DPAD {
                    self.button(button, tilt[axis] * toward, &mut out);
                }
                continue;
            }
            let Some(value) = value.as_f64() else {
                continue;
            };
            if let Some(trigger) = APP_TRIGGERS.iter().position(|t| t == element) {
                out.push(Reading::Trigger {
                    trigger,
                    raw: value,
                });
            }
            if let Some((_, button)) = APP_BUTTONS.iter().find(|(name, _)| name == element) {
                self.button(button, value, &mut out);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const PLAIN: Stick = Stick {
        dead_zone: 0.2,
        outer: None,
        curve: None,
        radial: false,
        fine: false,
    };

    #[test]
    fn a_plain_stick_writes_64_times_each_axis_outside_its_dead_zone_and_0_inside() {
        assert_eq!(PLAIN.shaped([0.5, -0.25]), [32, -16]);
        assert_eq!(PLAIN.shaped([0.1, 0.1]), [0, 0]);
        assert_eq!(PLAIN.shaped([1.0, -1.0]), [64, -64]);
        assert_eq!(PLAIN.shaped([1.4, 0.2]), [64, 0]);
    }

    #[test]
    fn outer_rescales_from_the_dead_zone_and_curve_bends_what_it_rescaled() {
        let edged = Stick {
            outer: Some(0.9),
            ..PLAIN
        };
        assert_eq!(edged.shaped([0.9, 0.0]), [64, 0]);
        assert_eq!(edged.shaped([0.55, 0.0]), [32, 0]);
        assert_eq!(edged.shaped([0.95, -0.55]), [64, -32]);
        let curved = Stick {
            curve: Some(2.0),
            ..edged
        };
        assert_eq!(curved.shaped([0.55, 0.0]), [16, 0]);
        assert_eq!(curved.shaped([0.9, 0.0]), [64, 0]);
        let bent_only = Stick {
            curve: Some(2.0),
            ..PLAIN
        };
        assert_eq!(bent_only.shaped([0.6, 0.0]), [16, 0]);
    }

    #[test]
    fn a_fine_stick_writes_32767_times_each_axis_and_a_radial_one_keeps_a_diagonal() {
        let fine = Stick {
            fine: true,
            ..PLAIN
        };
        assert_eq!(fine.shaped([0.6, -0.25]), [19_660, -8_192]);
        assert_eq!(fine.shaped([0.3, 0.05]), [9_830, 0]);
        let radial = Stick {
            radial: true,
            ..fine
        };
        assert_eq!(radial.shaped([0.3, 0.05]), [9_830, 1_638]);
        assert_eq!(radial.shaped([0.1, 0.1]), [0, 0]);
        assert_eq!(radial.shaped([1.0, 1.0]), [23_170, 23_170]);
        let coarse_radial = Stick {
            radial: true,
            ..PLAIN
        };
        assert_eq!(coarse_radial.shaped([0.5, 0.1]), [32, 6]);
    }

    #[test]
    fn a_trigger_keeps_its_value_outside_the_dead_zone() {
        assert_eq!(pulled(0.05, 0.25), 8192);
        assert_eq!(pulled(0.05, 0.03), 0);
        assert_eq!(pulled(0.05, 1.0), 32_767);
        assert_eq!(pulled(0.05, 0.05), 0);
    }

    #[test]
    fn the_web_row_names_buttons_by_index_reads_6_and_7_as_triggers_and_turns_y_away() {
        let mut row = Row::default();
        assert_eq!(
            row.web(&[(2, 1.0)], &[]),
            [Reading::Button {
                button: "west",
                down: true
            }]
        );
        assert_eq!(row.web(&[(2, 1.0)], &[]), []);
        assert_eq!(
            row.web(&[(7, 0.25)], &[]),
            [Reading::Trigger {
                trigger: 1,
                raw: 0.25
            }]
        );
        assert_eq!(
            row.web(&[(16, 1.0)], &[(1, -1.0)]),
            [Reading::Stick {
                stick: 0,
                raw: [0.0, 1.0]
            }]
        );
        assert_eq!(
            row.web(&[], &[(2, 0.5)]),
            [Reading::Stick {
                stick: 1,
                raw: [0.5, -0.0]
            }]
        );
    }

    #[test]
    fn the_app_row_names_elements_by_where_they_sit_and_keeps_a_thumbstick_as_given() {
        let mut row = Row::default();
        let given = |v: Value| v.as_object().cloned().unwrap_or_default();
        assert_eq!(
            row.app(&given(json!({"buttonB": 1}))),
            [Reading::Button {
                button: "east",
                down: true
            }]
        );
        assert_eq!(
            row.app(&given(json!({"leftThumbstick": [0, 1]}))),
            [Reading::Stick {
                stick: 0,
                raw: [0.0, 1.0]
            }]
        );
        assert_eq!(
            row.app(&given(json!({"leftTrigger": 1}))),
            [
                Reading::Trigger {
                    trigger: 0,
                    raw: 1.0
                },
                Reading::Button {
                    button: "l2",
                    down: true
                }
            ]
        );
        assert_eq!(
            row.app(&given(json!({"dpad": [-1, 0]}))),
            [Reading::Button {
                button: "left",
                down: true
            }]
        );
    }
}
