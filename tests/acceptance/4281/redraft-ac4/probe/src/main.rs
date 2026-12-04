use gpui::{App, AppContext, Application, Context, IntoElement, ParentElement, Render, Styled, Window, WindowOptions, div, px, rgb, size};
use std::rc::Rc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const FRAMES: usize = 32;
const PAINT_MS: u64 = 20;
const STALL_MS: u128 = 3000;
const BOUND_MS: u128 = 30_000;

struct Painted {
    frames: Vec<(usize, u128, u128)>,
}

struct Probe {
    next: usize,
    epoch: Instant,
    painted: Arc<Mutex<Painted>>,
}

impl Render for Probe {
    fn render(&mut self, window: &mut Window, _cx: &mut Context<Self>) -> impl IntoElement {
        let n = self.next;
        self.next += 1;
        let began = self.epoch.elapsed().as_micros();
        if n < FRAMES {
            window.request_animation_frame();
            std::thread::sleep(Duration::from_millis(PAINT_MS));
        }
        let ended = self.epoch.elapsed().as_micros();
        self.painted.lock().unwrap().frames.push((n, began, ended));
        let shade = ((n * 37) % 256) as u32;
        div().size_full().bg(rgb(shade << 16 | (255 - shade) << 8 | 0x40)).child(div().size(px(8.0)))
    }
}

fn report(painted: &Painted, planted: &str, ended_by: &str) -> String {
    let frames: Vec<String> = painted.frames.iter().map(|(n, b, e)| format!("{{\"n\":{n},\"began_us\":{b},\"ended_us\":{e}}}")).collect();
    format!(
        "{{\"probe\":\"ac4-paint\",\"planted\":{planted},\"frames_wanted\":{FRAMES},\"paint_ms\":{PAINT_MS},\"ended_by\":\"{ended_by}\",\"frames\":[{}]}}",
        frames.join(",")
    )
}

fn main() {
    let planted = if cfg!(feature = "twin") { "\"validates_after_paint\"" } else { "null" };
    #[cfg(feature = "twin")]
    gpui_windows::frame_path::plant_validates_after_paint();
    let painted = Arc::new(Mutex::new(Painted { frames: Vec::new() }));
    let epoch = Instant::now();
    let watched = painted.clone();
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_millis(50));
            let seen = watched.lock().unwrap();
            let now = epoch.elapsed().as_micros();
            let last = seen.frames.last().map_or(0, |f| f.2);
            let ended_by = if seen.frames.len() > FRAMES {
                "all_frames"
            } else if now / 1000 > BOUND_MS {
                "bound"
            } else if !seen.frames.is_empty() && (now - last) / 1000 > STALL_MS {
                "stalled"
            } else {
                continue;
            };
            println!("{}", report(&seen, planted, ended_by));
            std::process::exit(0);
        }
    });
    let platform = match gpui_windows::WindowsPlatform::new(false) {
        Ok(platform) => platform,
        Err(error) => {
            println!("{{\"probe\":\"ac4-paint\",\"error\":{:?}}}", format!("{error:#}"));
            std::process::exit(3);
        }
    };
    Application::with_platform(Rc::new(platform)).run(move |cx: &mut App| {
        let options = WindowOptions {
            window_bounds: Some(gpui::WindowBounds::Windowed(gpui::Bounds::centered(None, size(px(320.0), px(240.0)), cx))),
            inactive_frame_interval: None,
            low_power_frame_interval: None,
            thermal_frame_interval: None,
            ..Default::default()
        };
        let opened = cx.open_window(options, move |_, cx| cx.new(|_| Probe { next: 0, epoch, painted }));
        if let Err(error) = opened {
            println!("{{\"probe\":\"ac4-paint\",\"error\":{:?}}}", format!("{error:#}"));
            std::process::exit(3);
        }
        cx.activate(true);
    });
}
