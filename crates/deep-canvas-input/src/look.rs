use deep_canvas::document::Issue;
use serde_json::{json, Value};

use crate::actions::{step_at_or_after, Spec, Wrote};

pub const UNITS_PER_PX: f64 = 16.0;
pub const BUTTONS: [&str; 2] = ["primary", "secondary"];
pub const CLASSES_WITHOUT: [&str; 3] = ["figure", "data_view", "core_view"];
pub const RELEASE_KEY: &str = "Escape";
pub const LOCK_ENDS: [&str; 3] = ["esc", "focus", "card"];

pub fn buttons(control: &Value) -> Option<Vec<String>> {
    let look = control.get("look").filter(|look| look.is_object())?;
    let named = look.get("buttons").and_then(Value::as_array);
    let Some(named) = named else {
        return Some(vec![BUTTONS[0].to_string()]);
    };
    let named = named.iter().filter_map(Value::as_str);
    Some(named.map(str::to_string).collect())
}

pub fn check(doc: &Value, specs: &[Spec]) -> Vec<Issue> {
    let class = doc.pointer("/budget/class").and_then(Value::as_str);
    let without = class.filter(|class| CLASSES_WITHOUT.contains(class));
    let mut out = Vec::new();
    for spec in specs {
        let Some(buttons) = &spec.look else {
            continue;
        };
        let path = format!("controls/{}/look", spec.id);
        if let Some(class) = without {
            let what = format!(
                "the actions control {} takes look, which locks the pointer, in a document of class {class}; a look needs a class above a figure",
                spec.id
            );
            out.push(Issue::error(
                "out_of_range",
                &spec.id,
                path.clone(),
                json!(class),
                &what,
            ));
        }
        if buttons.is_empty() || buttons.iter().any(|b| !BUTTONS.contains(&b.as_str())) {
            let what = "a look's buttons are primary, secondary or both";
            out.push(Issue::error(
                "out_of_range",
                &spec.id,
                format!("{path}/buttons"),
                json!(buttons),
                what,
            ));
        }
    }
    out
}

fn units(px: f64) -> i32 {
    (px * UNITS_PER_PX).round() as i32
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Sum {
    at: i64,
    by: [i32; 2],
    raw: bool,
    serial: u32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Motion {
    pub px: [f64; 2],
    pub raw: bool,
}

impl Motion {
    pub fn read(accelerated: [f64; 2], unaccelerated: Option<[f64; 2]>) -> Motion {
        match unaccelerated {
            Some(px) => Motion { px, raw: true },
            None => Motion {
                px: accelerated,
                raw: false,
            },
        }
    }
}

fn written(spec: &Spec, sum: Sum) -> Option<Wrote> {
    (sum.by != [0, 0]).then(|| {
        let value = json!({"dx": sum.by[0], "dy": sum.by[1], "raw": sum.raw});
        Wrote::new(sum.at, &spec.id, value, sum.serial)
    })
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Sums {
    open: Vec<Option<Sum>>,
}

impl Sums {
    fn closed(&mut self, specs: &[Spec], open: impl Fn(&Sum) -> bool) -> Vec<Wrote> {
        let mut out = Vec::new();
        for (spec, held) in specs.iter().zip(self.open.iter_mut()) {
            if let Some(sum) = held.take_if(|sum| !open(sum)) {
                out.extend(written(spec, sum));
            }
        }
        out
    }

    pub fn all(&mut self, specs: &[Spec]) -> Vec<Wrote> {
        self.closed(specs, |_| false)
    }

    pub fn before(&mut self, specs: &[Spec], t: i64) -> Vec<Wrote> {
        self.closed(specs, |sum| sum.at > t)
    }

    pub fn add(&mut self, specs: &[Spec], motion: Motion, t: i64, serial: u32) -> Vec<Wrote> {
        self.open.resize(specs.len(), None);
        let by = motion.px.map(units);
        let mut out = Vec::new();
        for (spec, held) in specs.iter().zip(self.open.iter_mut()) {
            if spec.look.is_none() {
                continue;
            }
            let at = spec.step.map_or(t, |step| step_at_or_after(t, step));
            if let Some(sum) = held.take_if(|sum| sum.at != at) {
                out.extend(written(spec, sum));
            }
            let sum = held.get_or_insert(Sum {
                at,
                by: [0, 0],
                raw: motion.raw,
                serial,
            });
            sum.by = [sum.by[0] + by[0], sum.by[1] + by[1]];
            sum.raw &= motion.raw;
            sum.serial = serial;
        }
        out
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Lock {
    held: bool,
    fresh: bool,
    serial: u32,
}

impl Lock {
    pub fn held(&self) -> bool {
        self.held
    }

    pub fn serial(&self) -> u32 {
        self.serial
    }

    pub fn take(&mut self, serial: u32) -> bool {
        let taken = !self.held;
        if taken {
            (self.held, self.fresh, self.serial) = (true, true, serial);
        }
        taken
    }

    pub fn end(&mut self) -> bool {
        std::mem::take(&mut self.held)
    }

    pub fn delivers(&mut self) -> bool {
        self.held && !std::mem::take(&mut self.fresh)
    }
}
