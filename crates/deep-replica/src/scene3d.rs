use std::path::Path;
use std::time::{Duration, Instant};

use deep_app::show::{CanvasPanel, Presented};
use deep_shell::ui::{test::TestWindowExt as _, *};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const DOCUMENT: &str = include_str!("../fixtures/scene3d.json");
const WAIT: Duration = Duration::from_secs(300);

pub fn context() -> Result<HeadlessAppContext, String> {
    let gpu = deep_shell::ui::device::gpu()?;
    Ok(crate::headless_context_with(move || {
        let device = gpu.device();
        Ok(Some(Offscreen::on(&device.device, &device.queue, [1, 1])))
    }))
}

pub fn panel(out: &Path, cx: &mut App) -> Entity<CanvasPanel> {
    let sha = format!("{:x}", Sha256::digest(DOCUMENT.as_bytes()));
    let evidence = out.join("evidence");
    let kept = evidence.join(&sha[..2]);
    std::fs::create_dir_all(&kept).expect("the evidence store");
    std::fs::write(kept.join(&sha[2..]), DOCUMENT).expect("the scene document is kept");
    let presented = Presented::from_json(&json!({
        "doc": "scene3d", "rev": 1, "rect": [0, 0, 960, 600],
        "layers": [{"layer": "main", "owner": {"writer": "agent-a"}, "band": "agent", "scene": sha}],
    }))
    .expect("the presented revision reads");
    let panel = cx.new(|_| CanvasPanel::new(evidence));
    panel.update(cx, |panel, cx| panel.present(presented, cx));
    panel
}

fn slot(scene: &[Primitive]) -> Option<Bounds<Pixels>> {
    scene
        .iter()
        .find(|p| matches!(p.paint, Paint::Surface { .. }))
        .map(Primitive::visible)
}

pub fn draw(
    cx: &mut HeadlessAppContext,
    window: AnyWindowHandle,
    panel: &Entity<CanvasPanel>,
) -> Result<(), String> {
    let started = Instant::now();
    loop {
        let drawn = cx
            .update_window(window, |_, window, cx| {
                window.render_frame(cx);
                slot(window.scene()).is_some()
            })
            .map_err(|e| e.0)?;
        if drawn {
            return Ok(());
        }
        if let Some(why) = cx.read_app(|cx| panel.read(cx).refused()).first() {
            return Err(format!("the 3D layer draws nothing: {why}"));
        }
        if started.elapsed() > WAIT {
            return Err(format!("no 3D frame within {WAIT:?}"));
        }
        std::thread::sleep(Duration::from_millis(20));
        cx.run_until_parked();
    }
}

pub fn render(scene: &[Primitive], shot: &image::RgbaImage, scale: f32) -> Result<Value, String> {
    let info = deep_shell::ui::device::gpu()?
        .device()
        .adapter
        .clone()
        .ok_or("the app's device has no adapter")?;
    let surface = slot(scene);
    let device = |b: Bounds<Pixels>| {
        [b.origin.x, b.origin.y, b.size.width, b.size.height]
            .map(|v| (f32::from(v) * scale).round() as u32)
    };
    let colors = surface.map_or(0, |b| {
        let [x, y, w, h] = device(b);
        let mut seen = std::collections::BTreeSet::new();
        for py in y..(y + h).min(shot.height()) {
            for px in x..(x + w).min(shot.width()) {
                seen.insert(shot.get_pixel(px, py).0);
            }
        }
        seen.len()
    });
    let chrome = scene.iter().any(|p| {
        let shown = p.visible();
        !matches!(p.paint, Paint::Surface { .. } | Paint::Clear)
            && surface.is_none_or(|s| shown.intersect(&s) != shown)
    });
    let layers: Vec<&str> = [(chrome, "chrome"), (colors > 1, "scene3d")]
        .into_iter()
        .filter_map(|(drawn, kind)| drawn.then_some(kind))
        .collect();
    Ok(json!({
        "backend": info.backend.to_str(),
        "adapter": info.name,
        "driver": info.driver,
        "driver_info": info.driver_info,
        "device_type": format!("{:?}", info.device_type),
        "layers": layers,
        "scene3d": surface.map(|b| json!({"bounds": device(b), "colors": colors})),
        "size": [shot.width(), shot.height()],
    }))
}
