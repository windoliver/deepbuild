use serde_json::{json, Map, Value};

use super::{refused, Refused, Session};
use crate::device::{self, Class};
use crate::track::{Device, Entry, Writer};

struct Reader {
    id: String,
    class: String,
    from: Option<String>,
}

#[derive(Default)]
pub(super) struct Devices {
    list: Vec<Reader>,
    fallbacks: Vec<(String, String)>,
}

impl Devices {
    pub(super) fn of(doc: &Value) -> Devices {
        let controls = doc.get("controls").and_then(Value::as_object);
        let reader = |(id, c): (&String, &Value)| {
            (c.get("kind")?.as_str()? == "device"
                && c.get("class").and_then(Value::as_str) != Some("viewer"))
            .then_some(())?;
            let d = c.get("device")?;
            Some(Reader {
                id: id.clone(),
                class: d.get("class")?.as_str()?.to_string(),
                from: d
                    .get("from")
                    .and_then(Value::as_str)
                    .filter(|f| *f != "input")
                    .map(str::to_string),
            })
        };
        let fallback = |(id, c): (&String, &Value)| {
            (c.get("kind")?.as_str()? == "device").then_some(())?;
            Some((id.clone(), c.get("fallback")?.as_str()?.to_string()))
        };
        Devices {
            list: controls.into_iter().flatten().filter_map(reader).collect(),
            fallbacks: controls
                .into_iter()
                .flatten()
                .filter_map(fallback)
                .collect(),
        }
    }
}

fn layout_refused(r: device::Refusal) -> Refused {
    refused(r.code, format!("{}: {}", r.class, r.why))
}

impl Session {
    pub(super) fn device_op(
        &mut self,
        kind: &str,
        op: &Map<String, Value>,
        t: Option<i64>,
    ) -> Option<Result<Value, Refused>> {
        let named = op.get("control").and_then(Value::as_str).unwrap_or("");
        if kind == "key" {
            let devices = &self.devices.fallbacks;
            let to = (devices.iter().find(|(id, _)| id == named))
                .filter(|(_, f)| !devices.iter().any(|(id, _)| id == f));
            let mut through = op.clone();
            through.insert("control".into(), json!(to?.1));
            return Some(self.op(&through));
        }
        let reads = self.devices.list.iter().any(|r| r.id == named);
        if kind == "read" && reads {
            let t = t.unwrap_or(self.playhead);
            let (value, count) = (self.lookup(named, t), self.track.count_at(named, t));
            return Some(Ok(json!({"value": value, "count": count})));
        }
        if !matches!(kind, "device" | "bridge") {
            return None;
        }
        let Some(t) = t else {
            return Some(Err(refused("bad_input", "t")));
        };
        let name = op.get("class").and_then(Value::as_str).unwrap_or("");
        let Some(class) = device::named(name) else {
            return Some(Err(refused("module_missing", format!("class {name}"))));
        };
        Some(match kind {
            "device" => self.device_in(&class, op, t),
            _ => self.bridged(&class, op, t),
        })
    }

    fn device_in(
        &mut self,
        class: &Class,
        op: &Map<String, Value>,
        t: i64,
    ) -> Result<Value, Refused> {
        let value = op.get("value").cloned().unwrap_or(Value::Null);
        let bytes = class.encode(&value).map_err(layout_refused)?;
        let readers: Vec<String> = (self.devices.list.iter())
            .filter(|r| r.class == class.name && r.from.is_none())
            .map(|r| r.id.clone())
            .collect();
        for id in &readers {
            self.serial += 1;
            let serial = match class.takes_serial() {
                true => {
                    !(self.planted.device_hardware_no_serial
                        || (self.planted.device_pen_no_serial && class.name == "pen@1"))
                }
                false => self.planted.device_camera_serial,
            };
            let serial = serial.then_some(self.serial);
            self.write_device(
                id,
                t,
                value.clone(),
                Writer::You,
                serial,
                None,
                bytes.clone(),
            );
        }
        Ok(json!({"appended": readers.len(), "input_work": readers.len()}))
    }

    fn bridged(
        &mut self,
        class: &Class,
        op: &Map<String, Value>,
        t: i64,
    ) -> Result<Value, Refused> {
        let plugin = op.get("plugin").and_then(Value::as_str).unwrap_or("");
        let bytes = op
            .get("bytes")
            .and_then(Value::as_str)
            .and_then(device::unhex);
        let bytes = bytes.ok_or_else(|| refused("bad_input", "bytes"))?;
        let value = class.decode(&bytes, true).map_err(layout_refused)?;
        let readers: Vec<String> = (self.devices.list.iter())
            .filter(|r| r.class == class.name && r.from.as_deref() == Some(plugin))
            .map(|r| r.id.clone())
            .collect();
        for id in &readers {
            let serial = self.planted.device_bridge_serial.then(|| {
                self.serial += 1;
                self.serial
            });
            let from = Some(plugin.to_string());
            self.write_device(
                id,
                t,
                value.clone(),
                Writer::Plugin,
                serial,
                from,
                bytes.clone(),
            );
        }
        Ok(json!({"appended": readers.len(), "input_work": readers.len()}))
    }

    #[allow(clippy::too_many_arguments)]
    fn write_device(
        &mut self,
        id: &str,
        t: i64,
        value: Value,
        writer: Writer,
        serial: Option<u32>,
        plugin: Option<String>,
        bytes: Vec<u8>,
    ) {
        self.track.append(Entry {
            t,
            seq: 0,
            control: id.to_string(),
            value,
            samples: None,
            writer,
            serial,
            player: None,
            device: Some(Box::new(Device { plugin, bytes })),
        });
    }
}
