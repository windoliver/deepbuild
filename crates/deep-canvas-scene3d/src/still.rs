use std::collections::BTreeSet;
use std::sync::{Arc, Mutex};

use deep_canvas::schedule::core_ops::Edits;
use deep_canvas::schedule::{Key, OpError, Tokens, Val, View};
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::{Program, State};
use serde_json::Value;

use crate::light::{Light, LightKind};

const SECTIONS: [&str; 14] = [
    "format",
    "id",
    "profile",
    "title",
    "description",
    "size",
    "camera",
    "transport",
    "requires",
    "layers",
    "channels",
    "items",
    "seed",
    "budget",
];
const FIELDS: [&str; 8] = [
    "id", "name", "kind", "layer", "order", "params", "at", "material",
];
const OWN: [&str; 5] = ["id", "name", "kind", "layer", "order"];
const MOVABLE: [&str; 3] = ["mark.box@1", "mark.cylinder@1", "mark.sphere@1"];
const FIXED: [&str; 4] = ["material@1", "camera@1", "mesh.asset@1", "light.sun@1"];

pub(crate) struct Still {
    doc: Key,
    look: Tokens,
    planted: Option<String>,
    program: Arc<Program>,
    at: State,
    free: Vec<bool>,
    channels: Vec<bool>,
    now: Mutex<State>,
}

impl Still {
    pub(crate) fn of(
        doc: &Value,
        (key, look, planted): (Key, &Tokens, Option<&str>),
        program: Arc<Program>,
        t: i64,
        lights: &[Light],
    ) -> Option<Still> {
        let map = doc.as_object()?;
        if !lights.iter().all(|l| matches!(l.kind, LightKind::Sun))
            || !map.keys().all(|k| SECTIONS.contains(&k.as_str()))
        {
            return None;
        }
        let items = map.get("items")?.as_object()?;
        let mut named = BTreeSet::new();
        for item in items.values() {
            let fields = item.as_object()?;
            let kind = fields.get("kind").and_then(Value::as_str)?;
            let known = MOVABLE.contains(&kind) || FIXED.contains(&kind);
            if !known
                || !fields.keys().all(|k| FIELDS.contains(&k.as_str()))
                || crate::vars::reads(item)
            {
                return None;
            }
            for (k, v) in fields.iter().filter(|(k, _)| !OWN.contains(&k.as_str())) {
                named.insert(k.as_str());
                strings(v, &mut named);
            }
        }
        for (_, v) in map
            .iter()
            .filter(|(k, _)| !["items", "channels"].contains(&k.as_str()))
        {
            strings(v, &mut named);
        }
        let free: Vec<bool> = program
            .items
            .iter()
            .map(|id| {
                let kind = items
                    .get(id)
                    .and_then(|i| i.get("kind"))
                    .and_then(Value::as_str);
                kind.is_some_and(|k| MOVABLE.contains(&k)) && !named.contains(id.as_str())
            })
            .collect();
        let channels = program
            .channels_within(&free)
            .into_iter()
            .zip(&program.motion.channels)
            .map(|(within, c)| within && !named.contains(c.id.as_str()))
            .collect();
        let mut at = program.state();
        program.evaluate_local(t, Validity::Full, &mut at);
        let now = Mutex::new(program.state());
        Some(Still {
            doc: key,
            look: look.clone(),
            planted: planted.map(str::to_string),
            program,
            at,
            free,
            channels,
            now,
        })
    }

    pub(crate) fn holds(&self, (key, look, planted): (Key, &Tokens, Option<&str>), t: i64) -> bool {
        if self.doc != key || self.look != *look || self.planted.as_deref() != planted {
            return false;
        }
        let Ok(mut now) = self.now.lock() else {
            return false;
        };
        self.program.reset(&mut now);
        self.program.evaluate_local(t, Validity::Full, &mut now);
        self.program
            .agrees_but(&self.at, &now, &self.free, &self.channels)
    }
}

fn strings<'v>(value: &'v Value, out: &mut BTreeSet<&'v str>) {
    match value {
        Value::String(s) => {
            out.insert(s);
        }
        Value::Array(list) => list.iter().for_each(|v| strings(v, out)),
        Value::Object(map) => map.iter().for_each(|(k, v)| {
            out.insert(k);
            strings(v, out);
        }),
        _ => {}
    }
}

type Inputs = (Key, Option<Key>, Option<String>, Option<Edits>);

#[derive(Default)]
struct Seen(Option<(Inputs, Val)>);

fn inputs(v: &mut View<'_>, own: &str) -> Result<Option<Inputs>, OpError> {
    let Some(item) = v.item_key()? else {
        return Ok(None);
    };
    let mut edits = v.typed::<Edits>("motion.fields")?.as_deref().cloned();
    let document = if own == "scene3d.built" {
        let raw = v.item()?;
        if raw.pointer("/params/terrain").is_some() {
            return Ok(None);
        }
        if let Some(fields) = &mut edits {
            fields
                .0
                .retain(|edit| !edit.path.first().is_some_and(|part| part == "at"));
        }
        Some(v.document_key()?)
    } else {
        None
    };
    Ok(Some((
        item,
        document,
        v.planted().map(str::to_string),
        edits,
    )))
}

pub(crate) fn unchanged(v: &mut View<'_>, own: &str) -> Result<Option<Val>, OpError> {
    let current = inputs(v, own)?;
    let seen: Seen = v.retained();
    let last = v.last(own);
    let same = match (&seen.0, &current, &last) {
        (Some((old, out)), Some(now), Some(last)) => {
            old == now && matches!((out, last), (Val::Typed(a), Val::Typed(b)) if Arc::ptr_eq(a, b))
        }
        _ => false,
    };
    v.retain(seen);
    Ok(last.filter(|_| same))
}

pub(crate) fn write_seen(v: &mut View<'_>, own: &str, out: Val) -> Result<(), OpError> {
    let key = inputs(v, own)?;
    v.retain(Seen(key.map(|i| (i, out.clone()))));
    v.write(own, out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::light::{policy_by, Policy, Tie};
    use crate::look::Look3;
    use crate::scene::{evaluate_compiled, program_any, Labels};
    use serde_json::json;

    const SECOND: i64 = 705_600_000;

    fn look() -> Look3 {
        Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
    }

    fn doc() -> Value {
        json!({
            "format": 1, "profile": "scene", "title": "T", "size": [128, 96], "camera": "cam",
            "transport": {"span": "60s"},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "name": "C", "order": "a0",
                        "params": {"projection": "perspective", "position": [0, 8, 16], "target": [0, 0, 0], "fov": 50}},
                "sun0": {"id": "sun0", "kind": "light.sun@1", "name": "S0", "order": "a1", "params": {"illuminance": 2}, "at": {"rot": [-50, 0, 0]}},
                "sun1": {"id": "sun1", "kind": "light.sun@1", "name": "S1", "order": "a2", "params": {"illuminance": 1}, "at": {"rot": [-60, 30, 0]}},
                "a": {"id": "a", "kind": "mark.box@1", "name": "A", "order": "b0", "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [-2, 0.5, 0]}},
                "b": {"id": "b", "kind": "mark.box@1", "name": "B", "order": "b1", "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [9, 0.5, -40]}}
            },
            "channels": {"slide": {"target": "items/a/at/pos/0", "type": "f32", "keys": {"k0": {"t": "0s", "value": -50, "interp": "linear"}, "k1": {"t": "60s", "value": 50, "interp": "linear"}}}}
        })
    }

    fn evaluated(d: &Value, t: i64) -> (Arc<Program>, Policy, Vec<Light>) {
        let program = program_any(d, None).unwrap();
        let mut labels = Labels::new();
        let scene = evaluate_compiled(
            d,
            &Default::default(),
            &program,
            t,
            &look(),
            &mut labels,
            None,
            Default::default(),
        )
        .unwrap();
        let policy = policy_by(&scene.lights, &scene.camera, Tie::Id);
        (program, policy, scene.lights.clone())
    }

    fn still(d: &Value, tokens: &Tokens) -> Option<Still> {
        let (program, _, lights) = evaluated(d, 0);
        Still::of(d, (Key::default(), tokens, None), program, 0, &lights)
    }

    #[test]
    fn a_sliding_box_holds_the_sun_policy_at_every_frame() {
        let tokens = Tokens::new();
        let d = doc();
        let s = still(&d, &tokens).expect("suns and a sliding box are held");
        for t in [1, SECOND / 60, 17 * SECOND, 59 * SECOND] {
            assert!(s.holds((Key::default(), &tokens, None), t), "t {t}");
            assert_eq!(evaluated(&d, t).1, evaluated(&d, 0).1, "t {t}");
        }
        assert!(!s.holds((Key([1; 16]), &tokens, None), SECOND));
    }

    #[test]
    fn a_fading_sun_and_a_lamp_are_evaluated_again() {
        let tokens = Tokens::new();
        let mut fading = doc();
        fading["channels"]["fade"] = json!({"target": "items/sun1/params/illuminance", "type": "f32", "keys": {"k0": {"t": "0s", "value": 1, "interp": "linear"}, "k1": {"t": "30s", "value": 0, "interp": "linear"}}});
        let s = still(&fading, &tokens).expect("a fading sun is held until it fades");
        assert!(!s.holds((Key::default(), &tokens, None), 30 * SECOND));
        assert_ne!(evaluated(&fading, 30 * SECOND).1, evaluated(&fading, 0).1);
        let mut lamp = doc();
        lamp["items"]["lamp"] = json!({"id": "lamp", "kind": "light.point@1", "name": "L", "order": "c0", "params": {"power": 800}, "at": {"pos": [0, 2, 0]}});
        assert!(still(&lamp, &tokens).is_none());
    }
}
