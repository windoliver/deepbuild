use std::collections::BTreeMap;
use std::time::Instant;

use deep_canvas::registry::lists::{KitResult, SealedEntry};
use deep_canvas::scope::Event;
use deep_canvas_input::device::{self as classes, Class, Replica};
use deep_canvas_input::track::{Device, Entry, Writer};
use serde_json::{json, Map, Value};

use crate::hub::Hub;
use crate::points::Gesture;

pub(crate) const ROUTER_PLANT: &str = "router_gives_bridge_serial";
const REGISTRY: &str = classes::REGISTRY;
const STEP: i64 = crate::shared::FLICKS / 60;

pub(crate) fn plant(twin: &str) -> Option<&'static str> {
    if twin == ROUTER_PLANT {
        return Some(ROUTER_PLANT);
    }
    if let Some(p) = crate::input::hands::session::PLANTS
        .into_iter()
        .find(|p| *p == twin)
    {
        return Some(p);
    }
    deep_canvas_input::module::started_as(twin)
}

pub(crate) fn planted(name: &str) -> bool {
    let started = crate::packs::checked::started_name();
    started == name || started.strip_prefix("input_") == Some(name)
}

pub(crate) fn backed() -> Vec<&'static str> {
    let without_motion = cfg!(feature = "test-leave-out-motion-backend");
    let without_camera =
        cfg!(feature = "test-leave-out-camera-backend") || !cfg!(target_os = "macos");
    ["pen@1", "touches@1", "motion@1", "midi@1", classes::HANDS]
        .into_iter()
        .filter(|c| !(without_motion && *c == "motion@1"))
        .filter(|c| !(without_camera && *c == classes::HANDS))
        .collect()
}

pub(crate) fn admitted() -> Vec<&'static str> {
    match planted("opens_without_backend") {
        true => vec!["pen@1", "touches@1", "motion@1", "midi@1", classes::HANDS],
        false => backed(),
    }
}

pub(crate) fn replayed(read: &[Value], reads_the_device: bool) -> Vec<Value> {
    let mut out = read.to_vec();
    if !reads_the_device {
        return out;
    }
    let mut now: BTreeMap<String, Value> = BTreeMap::new();
    for e in read.iter().filter(|e| e.get("bytes").is_some()) {
        now.insert(
            e["control"].as_str().unwrap_or("").to_string(),
            e["bytes"].clone(),
        );
    }
    for e in out.iter_mut().filter(|e| e.get("bytes").is_some()) {
        if let Some(b) = e["control"].as_str().and_then(|c| now.get(c)) {
            e["bytes"] = b.clone();
        }
    }
    out
}

#[derive(Default)]
pub(crate) struct Viewer {
    pub(crate) live: BTreeMap<String, Value>,
}

struct Installed {
    plugin: String,
    class: Class,
    entry: Value,
    kit: KitResult,
}

#[derive(Default)]
pub(crate) struct Bridges {
    classes: BTreeMap<String, Installed>,
    dropped: BTreeMap<(String, String), u64>,
    stamped: BTreeMap<(String, String), (i64, u64)>,
}

fn refusal(code: &str, class: &str, why: String) -> Value {
    json!({"code": code, "class": class, "why": why})
}

pub(crate) fn readers<'a>(
    form: &'a Value,
    class: &str,
    from: Option<&str>,
) -> Vec<(&'a str, bool)> {
    let controls = form.get("controls").and_then(Value::as_object);
    (controls.into_iter().flatten())
        .filter(|(_, c)| c.get("kind").and_then(Value::as_str) == Some("device"))
        .filter(|(_, c)| c.pointer("/device/class").and_then(Value::as_str) == Some(class))
        .filter(|(_, c)| {
            c.pointer("/device/from")
                .and_then(Value::as_str)
                .filter(|f| *f != "input")
                == from
        })
        .map(|(id, c)| {
            (
                id.as_str(),
                c.get("class").and_then(Value::as_str) == Some("viewer"),
            )
        })
        .collect()
}

fn fixture_part(class: &Class, recording: &[(i64, Vec<u8>)], r: Replica) -> Value {
    let p = classes::part(class, recording, r);
    let mut failures = p["failures"].as_array().cloned().unwrap_or_default();
    if let Some(bad) = recording
        .iter()
        .find_map(|(_, b)| class.decode(b, true).err())
    {
        failures.push(bad.to_json());
    }
    let status = if failures.is_empty() { "PASS" } else { "FAIL" };
    json!({"status": status, "seam": "input", "part": class.name, "tracks": p["tracks"], "failures": failures})
}

impl Hub<'_> {
    pub(crate) fn device_input(
        &mut self,
        panel: &str,
        event: &Event,
        g: &Gesture,
        serial: u64,
    ) -> Option<Value> {
        let started = Instant::now();
        let (name, value) = match event {
            Event::Device => g.action.device.clone()?,
            Event::Down { .. } | Event::Move(_) | Event::Up(_) => {
                ("pen@1".to_string(), g.action.pen.clone()?)
            }
            _ => return None,
        };
        let pen = !matches!(event, Event::Device);
        let doc = self.panel_doc(panel)?;
        let form = self.forms.get(&doc)?.clone();
        let Some(class) = classes::named(&name) else {
            return Some(refusal(
                "module_missing",
                &name,
                format!("{name} is no first-party device class an input backend reads"),
            ));
        };
        let without = !backed().contains(&name.as_str());
        if without && !planted("opens_without_backend") {
            return Some(refusal(
                "module_missing",
                &name,
                format!("no input backend of this build reads {name}"),
            ));
        }
        let value = match without {
            true => class
                .decode(&vec![0; class.bytes()], false)
                .unwrap_or(value),
            false => value,
        };
        let bytes = match class.encode(&value) {
            Ok(b) => b,
            Err(r) => return Some(r.to_json()),
        };
        let now = self.now;
        let mut appended = Vec::new();
        for (id, viewer) in readers(&form, &name, None) {
            if viewer {
                if let Some(scope) = self.scopes.get_mut(panel) {
                    scope.devices.live.insert(id.to_string(), value.clone());
                }
                continue;
            }
            let entry = Entry {
                t: now,
                seq: 0,
                control: id.to_string(),
                value: value.clone(),
                samples: None,
                writer: Writer::You,
                serial: Some(serial as u32),
                player: None,
                device: Some(Box::new(Device {
                    plugin: None,
                    bytes: bytes.clone(),
                })),
            };
            appended.push(self.append_device(&doc, entry));
        }
        if !appended.is_empty() {
            self.replay(&doc, now);
        }
        if pen {
            return None;
        }
        let took = (started.elapsed().as_nanos() as u64).max(1);
        if let Some(scope) = self.scopes.get_mut(panel).filter(|_| g.timings) {
            scope.timings.insert("backend_ns".into(), json!(took));
        }
        Some(json!({"serial": serial, "appended": appended}))
    }

    fn append_device(&mut self, doc: &str, entry: Entry) -> Value {
        let track = self.tracks.entry(doc.to_string()).or_default();
        track.append(entry);
        let last = track.len().checked_sub(1).and_then(|i| track.get(i));
        last.map_or(Value::Null, |e| e.to_json())
    }

    pub(crate) fn devices_into(&self, panel: &str, form: &mut Value) {
        let Some(scope) = self.scopes.get(panel) else {
            return;
        };
        for (id, value) in &scope.devices.live {
            if let Some(c) = form
                .get_mut("controls")
                .and_then(|c| c.get_mut(id.as_str()))
            {
                c["live"] = value.clone();
            }
        }
    }

    pub(crate) fn install_devices(
        &mut self,
        plugin: &str,
        manifest: &Value,
    ) -> Result<Value, Value> {
        let Some(devices) = manifest.get("devices") else {
            return Ok(json!([]));
        };
        let words: Vec<&str> = (manifest
            .pointer("/access/words")
            .and_then(Value::as_array)
            .into_iter()
            .flatten())
        .filter_map(Value::as_str)
        .collect();
        let devices = devices
            .as_object()
            .ok_or_else(|| json!({"code": "bad_input", "path": "devices"}))?;
        let skips_range = planted("class_kit_skips_range");
        let mut out = Vec::new();
        let mut taken = Vec::new();
        for (name, decl) in devices {
            let word = format!("device:{name}");
            if !words.contains(&word.as_str()) {
                return Err(
                    json!({"code": "access_word_missing", "class": name, "word": word,
                    "why": format!("{plugin} sends {name} without the access word {word}")}),
                );
            }
            if classes::named(name).is_some() {
                out.push(json!({"class": name, "kit": {"verdict": "PASS", "rules": []}}));
                continue;
            }
            let class = classes::declared(plugin, name, decl).map_err(|r| r.to_json())?;
            let recording =
                classes::of_fixture(&class, decl.get("fixture").unwrap_or(&Value::Null))
                    .map_err(|r| r.to_json())?;
            let fixture = classes::fixture(&class, &recording, Replica::default(), !skips_range);
            let mut entry = class.entry(fixture, &[]);
            entry["bytes"] = decl.get("bytes").cloned().unwrap_or(json!(class.bytes()));
            if entry["bytes"] != json!(class.bytes()) {
                return Err(refusal(
                    "device_layout",
                    name,
                    format!(
                        "{name} declares {} B and its fields hold {} B",
                        entry["bytes"],
                        class.bytes()
                    ),
                ));
            }
            let def = self.startup.sealed.registry(REGISTRY).map(|r| &r.def);
            let Some(def) = def else {
                return Err(refusal(
                    "module_missing",
                    name,
                    format!("this build declares no {REGISTRY}"),
                ));
            };
            let kit = def.run_kit(name, &entry);
            let rules: Vec<Value> = (kit.rules.iter())
                .map(|r| json!({"rule": r.rule, "verdict": if r.pass { "PASS" } else { "FAIL" }, "why": r.why}))
                .collect();
            if !kit.pass() {
                let why: Vec<&str> = kit
                    .rules
                    .iter()
                    .filter(|r| !r.pass)
                    .map(|r| r.why.as_str())
                    .collect();
                return Err(
                    json!({"code": "device_class_refused", "class": name, "rules": rules, "why": why.join("; ")}),
                );
            }
            out.push(json!({"class": name, "kit": {"verdict": "PASS", "rules": rules}}));
            taken.push((
                name.clone(),
                Installed {
                    plugin: plugin.to_string(),
                    class,
                    entry,
                    kit,
                },
            ));
        }
        self.ports.devices.classes.extend(taken);
        Ok(json!(out))
    }

    pub(crate) fn plugin_classes(&self) -> Vec<SealedEntry> {
        (self.ports.devices.classes.iter())
            .map(|(name, i)| SealedEntry {
                name: name.clone(),
                registry: REGISTRY.into(),
                origin: "plugin",
                module: i.plugin.clone(),
                value: i.entry.clone(),
                since: "R6".into(),
                digest: i.entry["digest"].as_str().unwrap_or("").to_string(),
                kit: i.kit.clone(),
                ..Default::default()
            })
            .collect()
    }

    pub(crate) fn bridged(
        &self,
        plugin: &str,
        payload: &Value,
    ) -> Result<(String, Class, Vec<u8>, Value), Value> {
        let name = payload
            .get("class")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let installed = self.ring_installed(plugin);
        let class = match self.ports.devices.classes.get(&name) {
            Some(i) if i.plugin == plugin => Some(i.class.clone()),
            Some(_) => None,
            None => classes::named(&name).filter(|_| installed),
        };
        let Some(class) = class.filter(|_| installed) else {
            return Err(refusal(
                "not_installed",
                &name,
                format!("{plugin} has no bridge installed for {name}"),
            ));
        };
        let Some(bytes) = payload
            .get("bytes")
            .and_then(Value::as_str)
            .and_then(classes::unhex)
        else {
            return Err(refusal(
                "bad_input",
                &name,
                "the payload holds no bytes in hex".into(),
            ));
        };
        let value = class
            .decode(&bytes, !planted("class_kit_skips_range"))
            .map_err(|r| r.to_json())?;
        Ok((name, class, bytes, value))
    }

    pub(crate) fn bridge_call(&mut self, c: &Map<String, Value>) -> Value {
        let started = Instant::now();
        let plugin = c
            .get("plugin")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let payload = c.get("payload").cloned().unwrap_or(Value::Null);
        let (name, class, bytes, value) = match self.bridged(&plugin, &payload) {
            Ok(b) => b,
            Err(r) => return r,
        };
        let now = self.now;
        let focused = self.ring_focus().and_then(|p| self.panel_doc(&p));
        let mut out = json!({});
        let mut delivered = Vec::new();
        let docs: Vec<String> = self.forms.keys().cloned().collect();
        for doc in docs {
            let Some(form) = self.forms.get(&doc) else {
                continue;
            };
            let ids: Vec<String> = (readers(form, &name, Some(&plugin)).into_iter())
                .filter(|(_, viewer)| !viewer)
                .map(|(id, _)| id.to_string())
                .collect();
            for id in ids {
                if focused.as_deref() != Some(doc.as_str()) {
                    let n = self
                        .ports
                        .devices
                        .dropped
                        .entry((plugin.clone(), name.clone()))
                        .or_default();
                    *n += 1;
                    out = json!({"dropped": true, "issue": {"code": "device.dropped", "plugin": plugin, "class": name, "count": *n}});
                    continue;
                }
                let key = (doc.clone(), id.clone());
                let first = classes::stamp(now, STEP);
                let (at, count) = self
                    .ports
                    .devices
                    .stamped
                    .get(&key)
                    .copied()
                    .unwrap_or((first, 0));
                let (mut t, mut held) = if at >= first { (at, count) } else { (first, 0) };
                if held >= class.max_per_step {
                    t += STEP;
                    held = 0;
                }
                let waiting = ((t - first) / STEP) as u64 * class.max_per_step + held;
                if waiting >= classes::MOST_WAITING as u64 {
                    let n = self
                        .ports
                        .devices
                        .dropped
                        .entry((plugin.clone(), name.clone()))
                        .or_default();
                    *n += 1;
                    out = json!({"dropped": true, "issue": {"code": "device.dropped", "plugin": plugin, "class": name, "count": *n}});
                    continue;
                }
                self.ports.devices.stamped.insert(key, (t, held + 1));
                let serial = planted(ROUTER_PLANT).then(|| self.next_serial());
                let entry = Entry {
                    t,
                    seq: 0,
                    control: id.clone(),
                    value: value.clone(),
                    samples: None,
                    writer: Writer::Plugin,
                    serial: serial.map(|s| s as u32),
                    player: None,
                    device: Some(Box::new(Device {
                        plugin: Some(plugin.clone()),
                        bytes: bytes.clone(),
                    })),
                };
                let mut shown = self.append_device(&doc, entry);
                shown["class"] = json!(name);
                delivered.push((doc.clone(), shown));
            }
        }
        if let Some((doc, entry)) = delivered.first() {
            self.replay(doc, now);
            out = json!({"entry": entry});
        }
        if let Some(aim) = c.get("aim") {
            let serial = out.pointer("/entry/serial").and_then(Value::as_u64);
            out["aimed"] = match serial {
                None => json!({"code": "no_serial", "target": aim,
                    "why": "a bridge's entry carries no gesture serial, so it reaches no gesture-gated target"}),
                Some(s) => json!({"reached": aim, "serial": s}),
            };
        }
        if c.get("timings").and_then(Value::as_bool) == Some(true) {
            out["timings"] = json!({"bridge_ns": (started.elapsed().as_nanos() as u64).max(1)});
        }
        out
    }

    pub(crate) fn seam_suite(&mut self, c: &Map<String, Value>) -> Value {
        if c.get("seam").and_then(Value::as_str) != Some("input") {
            return json!({"code": "bad_input", "path": "seam"});
        }
        if let Some(reply) = self.hands_suite(c) {
            return reply;
        }
        if c.get("part").and_then(Value::as_str) == Some("lock") {
            let backend = c.get("backend").and_then(Value::as_str).unwrap_or("");
            let motions = c
                .get("motions")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let attached = planted("macos_cursor_attached");
            return crate::input::lock::part(backend, &motions, attached, c.get("record"));
        }
        let name = c.get("class").and_then(Value::as_str).unwrap_or("");
        let class = classes::named(name).or_else(|| {
            self.ports
                .devices
                .classes
                .get(name)
                .map(|i| i.class.clone())
        });
        let Some(class) = class else {
            return refusal(
                "module_missing",
                name,
                format!("{name} is no device class of this build"),
            );
        };
        let recording = match c.get("fixture") {
            None => classes::recorded(&class),
            Some(f) => match classes::of_fixture(&class, f) {
                Ok(r) => r,
                Err(r) => {
                    return json!({"status": "FAIL", "seam": "input", "part": class.name, "tracks": {}, "failures": [r.to_json()]})
                }
            },
        };
        let replica = Replica {
            at_arrival_frame: class.name == "midi@1" && planted("midi_stamps_at_arrival_frame"),
        };
        fixture_part(&class, &recording, replica)
    }
}
