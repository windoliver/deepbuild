use std::time::Duration;

use deep_gpu::device::Device;
use deep_gpu::encode::{Job, Pool};
use deep_gpu::render::{Determinism, Pass, RenderModule, Resolution, Target};
use deep_gpu::trail::Row;
use deep_gpu::view::{Config, Stopped, View};
use serde_json::{json, Value};

use crate::{refused, view3d_reply, App, Planted};

const CASCADE: &str = "scene3d.cascade.";
const ADAPTER_SIZE: [u32; 2] = [64, 64];

pub(crate) fn put(
    row: &mut view3d_reply::Row,
    passes: Option<Vec<String>>,
    trail: Option<(Vec<Row>, Duration)>,
    planted: Option<Planted>,
) {
    if let Some(passes) = passes {
        row.put("passes", passes);
    }
    if let Some((rows, spent)) = trail {
        row.put("trail", self::rows(&rows, planted));
        row.put("trail_ms", spent.as_secs_f64() * 1e3);
    }
}

fn rows(rows: &[Row], planted: Option<Planted>) -> Value {
    let skips = planted == Some(Planted::TrailSkipsCascades);
    let kept = rows
        .iter()
        .filter(|r| !(skips && r.pass.starts_with(CASCADE)))
        .map(|r| {
            let writes: Vec<Value> = (r.writes.iter())
                .filter_map(|(target, hash)| {
                    let hash = hash.as_ref()?;
                    let hex: String = hash.iter().map(|b| format!("{b:02x}")).collect();
                    Some(json!({"target": target, "hash": hex}))
                })
                .collect();
            json!({"pass": r.pass, "reads": r.reads, "writes": writes})
        })
        .collect();
    Value::Array(kept)
}

pub fn compared(kept: &Value, now: &Value) -> (Option<String>, Value) {
    let empty = Vec::new();
    let now = now.as_array().unwrap_or(&empty);
    let mut seen: Vec<&str> = Vec::new();
    let mut rows = Vec::new();
    for k in kept.as_array().unwrap_or(&empty) {
        let pass = k["pass"].as_str().unwrap_or_default();
        let nth = seen.iter().filter(|p| **p == pass).count();
        seen.push(pass);
        let again = now.iter().filter(|r| r["pass"] == pass).nth(nth);
        let equal = again.is_some_and(|r| r["writes"] == k["writes"] && r["reads"] == k["reads"]);
        rows.push((pass, equal));
    }
    let first = rows.iter().position(|(_, equal)| !equal);
    let following: Vec<&str> = first.map_or_else(Vec::new, |at| {
        rows[at + 1..]
            .iter()
            .filter(|(_, equal)| !equal)
            .map(|(pass, _)| *pass)
            .collect()
    });
    let first = first.map(|at| rows[at].0.to_string());
    let trail = json!({
        "first_differs": first,
        "following": following,
        "rows": rows.iter().map(|(pass, equal)| json!({"pass": pass, "equal": equal})).collect::<Vec<_>>(),
    });
    (first, trail)
}

pub fn issue(stopped: &Stopped) -> Value {
    let what = match stopped.code {
        "device_lost" => "the device was lost before the frame's passes completed",
        _ => "the device refused a command buffer of the frame",
    };
    json!({
        "code": stopped.code,
        "frame": stopped.frame,
        "last_complete": stopped.last_complete,
        "in_flight": stopped.in_flight,
        "what": what,
    })
}

struct Adapter {
    names: Vec<String>,
    epoch: Option<u64>,
}

impl RenderModule for Adapter {
    fn name(&self) -> &'static str {
        "test.adapter"
    }

    fn declared(&self) -> Vec<&'static str> {
        Vec::new()
    }

    fn passes(&self) -> Vec<Pass> {
        (self.names.iter().enumerate())
            .map(|(i, name)| Pass {
                name: name.clone(),
                place: "geometry",
                order: i as u32,
                reads: Vec::new(),
                writes: vec!["slot"],
                keeps: Vec::new(),
                resolution: Resolution::Full,
                ns_per_px: 0.0,
                determinism: Determinism::SameMachine,
            })
            .collect()
    }

    fn build(&mut self, device: &Device) -> Result<(), String> {
        self.epoch = Some(device.epoch);
        Ok(())
    }

    fn built_on(&self) -> Option<u64> {
        self.epoch
    }

    fn layers(&mut self, _: &Device, target: &Target) -> Vec<(String, Job)> {
        (self.names.iter().enumerate())
            .map(|(i, name)| {
                let view = target.view.clone();
                let shade = f64::from(i as u32 + 1) / f64::from(self.names.len() as u32);
                let job: Job = Box::new(move |encoder: &mut wgpu::CommandEncoder| {
                    let _ = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                        label: None,
                        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                            view: &view,
                            resolve_target: None,
                            depth_slice: None,
                            ops: wgpu::Operations {
                                load: wgpu::LoadOp::Clear(wgpu::Color {
                                    r: shade,
                                    g: shade,
                                    b: shade,
                                    a: 1.0,
                                }),
                                store: wgpu::StoreOp::Store,
                            },
                        })],
                        ..Default::default()
                    });
                });
                (name.clone(), job)
            })
            .collect()
    }
}

pub fn test_adapter(app: &mut App, call: &Value) -> Value {
    let (Some(n), Some(k)) = (call["passes"].as_u64(), call["lose_during"].as_u64()) else {
        return refused(
            "bad_call",
            "test_adapter takes passes and lose_during, whole numbers",
        );
    };
    if n == 0 || k == 0 || k > n {
        return refused(
            "bad_call",
            format!("lose_during {k} isn't one of the frame's {n} passes"),
        );
    }
    let path = app.decision.path;
    let last_encoded = app.planted == Some(Planted::ReportsLastEncoded);
    app.worker.run(move |state| {
        let names: Vec<String> = (1..=n).map(|i| format!("test.pass.{i}")).collect();
        let module = Adapter {
            names: names.clone(),
            epoch: None,
        };
        let config = Config {
            path,
            slots: 2,
            size: ADAPTER_SIZE,
            upload_bytes_per_frame: 1 << 20,
        };
        let mut view = match View::new(state.gpu.clone(), config, Box::new(module), Pool::new(1)) {
            Ok(v) => v,
            Err(e) => return refused("no_device", e),
        };
        view.lose_during(k as usize);
        if last_encoded {
            view.plant_reports_last_encoded();
        }
        let drawn = match view.render(0) {
            Ok(Some(d)) => d,
            Ok(None) => return refused("render_failed", "no free slot for the test frame"),
            Err(e) => return refused("render_failed", e),
        };
        view.wait_done(drawn.slot);
        let issues: Vec<Value> = view.stopped(drawn.slot).iter().map(issue).collect();
        json!({"issues": issues, "passes": names})
    })
}
