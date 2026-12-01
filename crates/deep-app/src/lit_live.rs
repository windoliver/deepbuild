use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use gpui_apple::metal_renderer::{gpu_ledger, layer_colorspace};
use gpui_kit::*;
use serde_json::{json, Value};

use crate::chrome_fixture::{self, Fixture};
use crate::lit_chrome;

pub const BUDGET_MS: f64 = 16.6;
pub const OVER_FRAMES: u32 = 30;
pub const RUNGS: [&str; 2] = ["pointer_light", "effects_off"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Display {
    Xdr,
    Sdr,
}

fn report(mode: &str, scale: f32, rest: Value) {
    let planted = chrome_fixture::plant().ok().flatten();
    let mut line = json!({"chrome": 1437, "mode": mode, "scale": scale, "planted": planted});
    if let (Some(line), Value::Object(rest)) = (line.as_object_mut(), rest) {
        line.extend(rest);
    }
    println!("{line}");
}

fn renders() -> u64 {
    chrome_fixture::RENDERS.load(Ordering::Relaxed)
}

fn move_to(window: &mut Window, cx: &mut App, at: Option<[f32; 2]>) {
    let event = match at {
        Some([x, y]) => PlatformInput::MouseMove(MouseMoveEvent {
            position: point(px(x), px(y)),
            pressed_button: None,
            modifiers: Modifiers::default(),
        }),
        None => PlatformInput::MouseExited(MouseExitEvent {
            position: Point::default(),
            pressed_button: None,
            modifiers: Modifiers::default(),
        }),
    };
    window.dispatch_event(event, cx);
}

pub fn pointer_leaves(window: &mut Window, cx: &mut App, fixture: &Fixture, seconds: f64) {
    let handle = window.window_handle();
    let scale = window.scale_factor();
    let [w, h] = fixture.window;
    let first = renders();
    cx.spawn(async move |cx| {
        let start = gpu_ledger::read().committed;
        let step = Duration::from_secs_f64(1.0 / 60.0);
        for k in 0..60 {
            let x = w * (0.1 + 0.8 * k as f32 / 59.0);
            let _ = cx.update_window(handle, |_, window, cx| {
                move_to(window, cx, Some([x, h / 2.0]))
            });
            cx.background_executor().timer(step).await;
        }
        let _ = cx.update_window(handle, |_, window, cx| move_to(window, cx, None));
        let moving = gpu_ledger::read().committed - start;
        cx.background_executor().timer(Duration::from_secs(2)).await;
        let from = gpu_ledger::read().committed;
        let held = Instant::now();
        cx.background_executor()
            .timer(Duration::from_secs_f64(seconds))
            .await;
        let frames = gpu_ledger::read().committed - from;
        report(
            "pointer_leaves",
            scale,
            json!({
                "moves": 60, "frames_moving": moving, "rebuilds": renders() - first,
                "seconds": held.elapsed().as_secs_f64(), "frames": frames,
            }),
        );
        cx.update(|cx| cx.quit());
    })
    .detach();
}

struct Sweep {
    n: u64,
    size: [f32; 2],
    scale: f32,
    last: (f64, u64),
    rows: Vec<Value>,
    ladder: Vec<Value>,
    over: u32,
    rung: usize,
}

pub fn sweep(window: &mut Window, cx: &mut App, fixture: &Fixture, n: u64) {
    let state = Sweep {
        n,
        size: fixture.window,
        scale: window.scale_factor(),
        last: (
            chrome_fixture::live::thread_cpu_ms(),
            gpu_ledger::read().gpu_ns,
        ),
        rows: Vec::new(),
        ladder: Vec::new(),
        over: 0,
        rung: 0,
    };
    lit_chrome::take_pointer_drew();
    sweep_frame(window, cx, 0, state);
}

fn step_down(s: &mut Sweep, frame: u64) {
    let Some(rung) = RUNGS.get(s.rung) else {
        return;
    };
    match *rung {
        "pointer_light" => lit_chrome::set_pointer_light(false),
        _ => lit_chrome::set_effects(false),
    }
    s.ladder.push(json!({
        "frame": frame, "rung": rung,
        "reason": format!("{OVER_FRAMES} frames in a row over {BUDGET_MS} ms"),
    }));
    s.rung += 1;
}

fn sweep_frame(window: &mut Window, cx: &mut App, at: u64, mut s: Sweep) {
    let k = (at as f32 + 0.5) / s.n.max(1) as f32;
    move_to(window, cx, Some([s.size[0] * k, s.size[1] * k]));
    window.refresh();
    window.on_next_frame(move |window, cx| {
        let deadline = Instant::now() + Duration::from_millis(250);
        while gpu_ledger::read().completed < gpu_ledger::read().committed
            && Instant::now() < deadline
        {
            std::thread::sleep(Duration::from_micros(100));
        }
        let now = (
            chrome_fixture::live::thread_cpu_ms(),
            gpu_ledger::read().gpu_ns,
        );
        let cpu = now.0 - s.last.0;
        let gpu = now.1.saturating_sub(s.last.1) as f64 / 1e6;
        s.last = now;
        s.rows.push(json!({
            "frame": at, "cpu_ms": cpu, "gpu_ms": gpu,
            "pointer_light": lit_chrome::take_pointer_drew(),
        }));
        s.over = if cpu + gpu > BUDGET_MS { s.over + 1 } else { 0 };
        if s.over >= OVER_FRAMES {
            step_down(&mut s, at);
            s.over = 0;
        }
        if at + 1 >= s.n {
            report(
                "frames",
                s.scale,
                json!({"frames": s.rows, "ladder": s.ladder}),
            );
            cx.quit();
        } else {
            sweep_frame(window, cx, at + 1, s);
        }
    });
}

pub fn record(window: &mut Window, cx: &mut App, fixture: &Fixture, dir: PathBuf) {
    let [w, h] = fixture.window;
    let scale = window.scale_factor();
    let size = [(w * scale).round() as u32, (h * scale).round() as u32];
    let recording = dir.join("lit-recording.mp4");
    let recorder = match crate::chrome_record::Recorder::new(&recording, size[0], size[1], 60) {
        Ok(r) => r,
        Err(why) => {
            eprintln!("deep-app --chrome --record: {why}");
            std::process::exit(2);
        }
    };
    let frames = 240;
    record_frame(
        window,
        cx,
        0,
        frames,
        [w, h],
        (recorder, Vec::new()),
        dir,
        recording,
        scale,
    );
}

#[allow(clippy::too_many_arguments)]
fn record_frame(
    window: &mut Window,
    cx: &mut App,
    at: u32,
    frames: u32,
    size: [f32; 2],
    (mut recorder, mut stills): (crate::chrome_record::Recorder, Vec<String>),
    dir: PathBuf,
    recording: PathBuf,
    scale: f32,
) {
    let k = at as f32 / (frames - 1) as f32;
    move_to(window, cx, Some([size[0] * k, size[1] / 2.0]));
    layer_colorspace::read_next_frame();
    window.refresh();
    chrome_fixture::live::read_back(window, 0, move |frame, cx| {
        let Some(frame) = frame else {
            eprintln!("deep-app --chrome --record: no frame was read back");
            std::process::exit(2);
        };
        if let Err(why) = recorder.push(&frame) {
            eprintln!("deep-app --chrome --record: {why}");
            std::process::exit(2);
        }
        if [frames / 4, frames / 2, 3 * frames / 4].contains(&at) {
            let still = dir.join(format!("lit-still-{}.png", stills.len()));
            if let Err(why) = frame.save(&still) {
                eprintln!("deep-app --chrome --record: {why}");
                std::process::exit(2);
            }
            stills.push(still.display().to_string());
        }
        if at + 1 >= frames {
            let written = recorder.finish().unwrap_or_else(|why| {
                eprintln!("deep-app --chrome --record: {why}");
                std::process::exit(2);
            });
            let _ = cx.update_window(
                cx.active_window().unwrap_or_else(|| cx.windows()[0]),
                |_, window, cx| move_to(window, cx, None),
            );
            report(
                "record",
                scale,
                json!({"recording": recording.display().to_string(), "stills": stills, "frames": written}),
            );
            cx.quit();
            return;
        }
        let handle = cx.windows()[0];
        let _ = cx.update_window(handle, |_, window, cx| {
            record_frame(
                window,
                cx,
                at + 1,
                frames,
                size,
                (recorder, stills),
                dir,
                recording,
                scale,
            )
        });
    });
}

fn f16_bits(v: f32) -> u16 {
    let b = v.to_bits();
    let sign = ((b >> 16) & 0x8000) as u16;
    let exp = ((b >> 23) & 0xff) as i32 - 127 + 15;
    let mant = b & 0x7f_ffff;
    if exp <= 0 {
        if exp < -10 {
            return sign;
        }
        let m = (mant | 0x80_0000) >> (1 - exp);
        return sign | ((m + 0x1000) >> 13) as u16;
    }
    if exp >= 31 {
        return sign | 0x7c00;
    }
    let bits = ((exp as u32) << 10) | (mant >> 13);
    sign | (bits + ((mant >> 12) & 1)) as u16
}

fn excess(window_px: [u32; 2], scale: f32) -> Vec<[f32; 3]> {
    let mut out = vec![[0.0f32; 3]; (window_px[0] * window_px[1]) as usize];
    for (_, params, bounds) in lit_chrome::faces() {
        let x0 = (f32::from(bounds.origin.x) * scale).floor().max(0.0) as u32;
        let y0 = (f32::from(bounds.origin.y) * scale).floor().max(0.0) as u32;
        let w = ((f32::from(bounds.size.width) * scale).ceil() as u32)
            .min(window_px[0].saturating_sub(x0));
        let h = ((f32::from(bounds.size.height) * scale).ceil() as u32)
            .min(window_px[1].saturating_sub(y0));
        let Ok(px) = deep_canvas_effects::lit::excess_on_cpu(&params, [w, h]) else {
            continue;
        };
        for y in 0..h {
            for x in 0..w {
                let p = px[(y * w + x) as usize];
                let o = ((y0 + y) * window_px[0] + x0 + x) as usize;
                for c in 0..3 {
                    out[o][c] += p[c] as f32;
                }
            }
        }
    }
    out
}

fn present_over(
    window: &Window,
    excess: &[f32],
    size: [u32; 2],
) -> Result<crate::hdr_layer::HdrLayer, String> {
    use deep_gpu::device::{Backend, Gpu};
    let gpu = Gpu::open(Backend::Gpu).map_err(|e| format!("the GPU: {e:?}"))?;
    let instance = gpu
        .seam()
        .map(|c| c.instance.clone())
        .ok_or("no GPU seam")?;
    let view = chrome_fixture::live::window_view(window);
    let layer = crate::hdr_layer::HdrLayer::over(view, &instance)?;
    let device = gpu.device();
    layer.configure_over(&device.device, size);
    let [w, h] = [f64::from(size[0]), f64::from(size[1])];
    let s = f64::from(window.scale_factor());
    layer.place(view, [0.0, 0.0, w / s, h / s]);
    let texture = match layer.surface.get_current_texture() {
        wgpu::CurrentSurfaceTexture::Success(t) | wgpu::CurrentSurfaceTexture::Suboptimal(t) => t,
        _ => return Err("the HDR overlay has no drawable".into()),
    };
    let bytes: Vec<u8> = excess
        .iter()
        .flat_map(|v| f16_bits(*v).to_le_bytes())
        .collect();
    device.queue.write_texture(
        wgpu::TexelCopyTextureInfo {
            texture: &texture.texture,
            mip_level: 0,
            origin: wgpu::Origin3d::ZERO,
            aspect: wgpu::TextureAspect::All,
        },
        &bytes,
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(size[0] * 8),
            rows_per_image: Some(size[1]),
        },
        wgpu::Extent3d {
            width: size[0],
            height: size[1],
            depth_or_array_layers: 1,
        },
    );
    device.queue.present(texture);
    Ok(layer)
}

fn decode8(c: u8) -> f32 {
    deep_canvas_marks::finish::srgb_decode(f64::from(c) / 255.0) as f32
}

pub fn display_for(cx: &App, want: Display) -> Option<DisplayId> {
    let headroom = |id: DisplayId| crate::hdr_layer::display_headroom(u64::from(id) as u32);
    let displays = cx.displays();
    displays.iter().map(|d| d.id()).find(|id| match want {
        Display::Xdr => headroom(*id).0 > 1.0,
        Display::Sdr => headroom(*id).0 <= 1.0,
    })
}

pub fn color_check(window: &mut Window, _: &mut App, dir: PathBuf) {
    let scale = window.scale_factor();
    let view = chrome_fixture::live::window_view(window);
    let (potential, _) = crate::hdr_layer::headroom(view);
    layer_colorspace::read_next_frame();
    window.refresh();
    chrome_fixture::live::read_back(window, 0, move |frame, cx| {
        let Some(sdr) = frame else {
            eprintln!("deep-app --chrome --color-check: no frame was read back");
            std::process::exit(2);
        };
        let (w, h) = sdr.dimensions();
        let write = |name: &str, image: &image::RgbaImage| -> String {
            let path = dir.join(name);
            if let Err(why) = image.save(&path) {
                eprintln!("deep-app --chrome --color-check: {why}");
                std::process::exit(2);
            }
            path.display().to_string()
        };
        let snapshot = write("snapshot.png", &sdr);
        let export = write_export(&dir, &sdr);
        let hdr = potential > 1.0;
        let handle = cx.windows()[0];
        let mut layer = None;
        let (frame, format) = if hdr {
            let over = excess([w, h], scale);
            let flat: Vec<f32> = over.iter().flat_map(|p| [p[0], p[1], p[2], 0.0]).collect();
            let _ = cx.update_window(handle, |_, window, _| {
                match present_over(window, &flat, [w, h]) {
                    Ok(l) => layer = Some(l),
                    Err(why) => eprintln!("deep-app --chrome --color-check: {why}"),
                }
            });
            let mut bytes = Vec::with_capacity((w * h * 8) as usize);
            for (i, p) in sdr.pixels().enumerate() {
                for c in 0..3 {
                    bytes.extend(f16_bits(decode8(p[c]) + over[i][c]).to_le_bytes());
                }
                bytes.extend(f16_bits(1.0).to_le_bytes());
            }
            (bytes, "rgba16float")
        } else {
            let bytes: Vec<u8> = sdr
                .pixels()
                .flat_map(|p| [p[2], p[1], p[0], p[3]])
                .collect();
            (bytes, "bgra8unorm")
        };
        let file = dir.join(if hdr { "frame.f16" } else { "frame.bgra" });
        if let Err(why) = std::fs::write(&file, &frame) {
            eprintln!("deep-app --chrome --color-check: {why}");
            std::process::exit(2);
        }
        let mut current = 1.0;
        let _ = cx.update_window(handle, |_, window, _| {
            current = crate::hdr_layer::headroom(chrome_fixture::live::window_view(window)).1;
        });
        report(
            "color_check",
            scale,
            json!({
                "display": {"potential_headroom": potential, "headroom": current},
                "hdr": if hdr && layer.is_some() { "on" } else { "off" },
                "frame": {"format": format, "file": file.display().to_string()},
                "snapshot": snapshot, "export": export,
            }),
        );
        drop(layer);
        cx.quit();
    });
}

fn write_export(dir: &Path, sdr: &image::RgbaImage) -> String {
    let path = dir.join("export.png");
    let mut bytes = Vec::new();
    let encoded = image::codecs::png::PngEncoder::new(&mut bytes);
    if let Err(why) = image::ImageEncoder::write_image(
        encoded,
        sdr.as_raw(),
        sdr.width(),
        sdr.height(),
        image::ExtendedColorType::Rgba8,
    )
    .map_err(|e| e.to_string())
    .and_then(|()| std::fs::write(&path, &bytes).map_err(|e| e.to_string()))
    {
        eprintln!("deep-app --chrome --color-check: {why}");
        std::process::exit(2);
    }
    path.display().to_string()
}
