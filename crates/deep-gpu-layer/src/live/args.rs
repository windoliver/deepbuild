use std::collections::BTreeMap;
use std::path::PathBuf;

use deep_canvas_scene3d::look::Look3;
use deep_gpu::device::Device;
use deep_gpu::meter::Rung;
use serde_json::Value;

use super::{pair, stub_of, Args, Event, Moved, Open, Purpose, Reports, MOVED_SHAPES};
use crate::liveview::surface_of;
use crate::refused;

impl Args {
    pub(super) fn on(mut self, device: &Device) -> Args {
        self.look.traces = deep_scene3d_render::rays::allowed(device);
        self
    }
}

pub(super) fn parse(call: &Value, out: &str) -> Result<Args, Value> {
    let bad = |what: &str| refused("bad_input", what);
    let test_build = cfg!(feature = "test-meter");
    let faults = cfg!(feature = "test-faults");
    let frames = call["frames"]
        .as_u64()
        .filter(|f| *f >= 1)
        .ok_or_else(|| bad("frames is a count of at least 1"))?;
    let fps = call
        .get("fps")
        .map_or(Some(60), Value::as_u64)
        .filter(|f| *f >= 1)
        .ok_or_else(|| bad("fps"))?;
    let look = Look3::read(&call["look"]).map_err(|e| bad(&format!("look: {e}")))?;
    let looks = crate::regions::looks_of(call, None)?;
    let history = if look.history.on() {
        look.history.window
    } else {
        0
    };
    let windows = match call.get("windows") {
        None => vec!["main".to_string()],
        Some(ws) => {
            let mut windows: Vec<String> = Vec::new();
            for w in ws.as_array().into_iter().flatten() {
                let (Some(id), Some(_display)) = (w["window"].as_str(), w["display"].as_str())
                else {
                    return Err(bad("a window is {window, display}"));
                };
                if windows.iter().any(|x| x == id) {
                    return Err(bad("window IDs are distinct"));
                }
                windows.push(id.to_string());
            }
            if windows.is_empty() {
                return Err(bad("windows is a list of at least one window"));
            }
            windows
        }
    };
    let mut events = Vec::new();
    for s in call["sessions"]
        .as_array()
        .ok_or_else(|| bad("sessions is a list"))?
    {
        events.push((
            1,
            Event::Open(open_of(s, &windows).ok_or_else(|| {
                bad("a session is {session, writer, doc, size?, window?, surface?}")
            })?),
        ));
    }
    for e in call["events"].as_array().into_iter().flatten() {
        let frame = e["frame"]
            .as_u64()
            .ok_or_else(|| bad("an event names its frame"))?;
        let ev = if let Some(o) = e.get("open") {
            Event::Open(open_of(o, &windows).ok_or_else(|| bad("open"))?)
        } else if let Some(s) = e.get("close") {
            Event::Close(
                s.as_str()
                    .ok_or_else(|| bad("close names a session"))?
                    .to_string(),
            )
        } else if let Some(r) = e.get("revise") {
            let (Some(s), Some(d)) = (r["session"].as_str(), r["doc"].as_str()) else {
                return Err(bad("revise is {session, doc}"));
            };
            Event::Revise(s.to_string(), PathBuf::from(d))
        } else if let Some(i) = e.get("input") {
            let (Some(s), Some(c)) = (i["session"].as_str(), i["control"].as_str()) else {
                return Err(bad("input is {session, control, value}"));
            };
            Event::Input(s.to_string(), c.to_string(), i["value"].clone())
        } else if let Some(h) = e.get("hold") {
            let (Some(s), Some(until)) = (h["session"].as_str(), h["until"].as_u64()) else {
                return Err(bad("hold is {session, until}"));
            };
            if until <= frame {
                return Err(bad("a hold ends after its frame"));
            }
            Event::Hold(s.to_string(), until)
        } else if let Some(c) = e.get("camera") {
            let (Some(s), Some(moved)) = (c["session"].as_str(), Moved::read(c)) else {
                return Err(bad(MOVED_SHAPES));
            };
            Event::Camera(s.to_string(), moved)
        } else if let Some(r) = e.get("rung") {
            let (Some(s), Some(to)) = (
                r["session"].as_str(),
                r["to"].as_str().and_then(Rung::parse),
            ) else {
                return Err(bad("rung is {session, to}"));
            };
            Event::Rung(s.to_string(), to)
        } else if let Some(c) = e.get("canonical") {
            let (Some(s), Some(p), Some(f), Some(size)) = (
                c["session"].as_str(),
                c["purpose"].as_str().and_then(Purpose::parse),
                c["frame"].as_u64(),
                pair(&c["size"]),
            ) else {
                return Err(bad("canonical is {session, purpose, frame, size}"));
            };
            Event::Canonical(s.to_string(), p, f, size)
        } else if let Some(w) = e.get("window_state") {
            let window = match w.get("window") {
                None | Some(Value::Null) => Some(0),
                Some(id) => windows.iter().position(|x| Some(x.as_str()) == id.as_str()),
            };
            let flag = |key: &str| match w.get(key) {
                None => Ok(None),
                Some(v) => v.as_bool().map(Some).ok_or(()),
            };
            let (Some(window), Ok(visible), Ok(focused)) =
                (window, flag("visible"), flag("focused"))
            else {
                return Err(bad(
                    "window_state is {window?, visible?: bool, focused?: bool}",
                ));
            };
            Event::Window(window, visible, focused)
        } else if let Some(l) = e.get("lose_device").filter(|_| faults) {
            Event::LoseDevice(l["during"].as_str().map(str::to_string))
        } else if e.get("gpu_change").is_some() && faults {
            Event::GpuChange
        } else if e.get("fail_buffers").is_some() && faults {
            Event::FailBuffers
        } else {
            return Err(bad(
                "an event is open, close, revise, input, hold, camera, rung, canonical or window_state",
            ));
        };
        events.push((frame, ev));
    }
    events.sort_by_key(|(f, _)| *f);
    let mut reports = Reports::default();
    for r in call["report"].as_array().into_iter().flatten() {
        match r.as_str() {
            Some("passes") => reports.passes = true,
            Some("hashes") => reports.hashes = true,
            Some("memory") => reports.memory = true,
            Some("meter") => reports.meter = true,
            Some("allocs") if test_build => reports.allocs = true,
            Some("fences") => reports.fences = true,
            Some("binds") => reports.binds = true,
            Some("errors") => reports.errors = true,
            _ => {
                return Err(bad(
                    "report holds passes, hashes, memory, allocs, meter, fences, binds or errors",
                ))
            }
        }
    }
    let stub = match call.get("stub_meter") {
        None => None,
        Some(_) if !test_build => return Err(bad("stub_meter is a test build's")),
        Some(s) => Some(stub_of(s).ok_or_else(|| bad("stub_meter"))?),
    };
    let mut battery = Vec::new();
    match call.get("stub_battery") {
        None => {}
        Some(_) if !test_build => return Err(bad("stub_battery is a test build's")),
        Some(b) => {
            for r in b.as_array().ok_or_else(|| bad("stub_battery is a list"))? {
                let (Some(f), Some(p), Some(state)) = (
                    r["frame"].as_u64(),
                    r["percent"].as_f64(),
                    r["state"].as_str(),
                ) else {
                    return Err(bad("a battery reading is {frame, percent, state}"));
                };
                battery.push((f, p, state == "discharging"));
            }
        }
    }
    let fail_pipelines: Vec<String> = match call.get("fail_pipelines") {
        None => Vec::new(),
        Some(_) if !test_build => return Err(bad("fail_pipelines is a test build's")),
        Some(f) => f
            .as_array()
            .ok_or_else(|| bad("fail_pipelines is a list of operator items"))?
            .iter()
            .filter_map(|x| x.as_str().map(String::from))
            .collect(),
    };
    let mut assets = BTreeMap::new();
    for (sha, path) in call["assets"].as_object().into_iter().flatten() {
        assets.insert(
            sha.clone(),
            PathBuf::from(path.as_str().ok_or_else(|| bad("an asset is a path"))?),
        );
    }
    Ok(Args {
        fail_pipelines,
        calibration: call["calibration"] == true,
        named: call.get("windows").is_some(),
        windows,
        look: crate::flat::CallLook::of(look, call),
        looks,
        history,
        frames,
        fps,
        events,
        reports,
        stub,
        battery,
        assets,
        capture: call["capture"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_u64)
            .collect(),
        out: out.to_string(),
    })
}

fn open_of(v: &Value, windows: &[String]) -> Option<Open> {
    Some(Open {
        window: match v.get("window") {
            None | Some(Value::Null) => 0,
            Some(w) => windows
                .iter()
                .position(|id| Some(id.as_str()) == w.as_str())?,
        },
        session: v["session"].as_str()?.to_string(),
        writer: v["writer"].as_str()?.to_string(),
        doc: PathBuf::from(v["doc"].as_str()?),
        size: match v.get("size") {
            None | Some(Value::Null) => None,
            Some(s) => Some(pair(s)?),
        },
        surface: surface_of(v.get("surface")).ok()?,
    })
}
