#![cfg_attr(not(windows), allow(dead_code))]

#[cfg(not(windows))]
fn main() {
    println!("{{\"unsupported\":\"{}\"}}", std::env::consts::OS);
}

#[cfg(windows)]
fn main() {
    shown::run();
}

#[cfg(windows)]
mod shown {
    use futures::StreamExt;
    use gpui::{div, point, prelude::*, px, rgb, size, App, Application, Bounds, Context, TitlebarOptions, Window, WindowBounds, WindowOptions};
    use gpui_windows::frame_path;
    use std::io::Write;
    use std::rc::Rc;
    use std::time::Instant;

    struct Probe {
        started: Instant,
        color: u32,
        next: Option<u32>,
        frame: u64,
    }

    fn say(line: String) {
        let mut out = std::io::stdout().lock();
        let _ = writeln!(out, "{line}");
        let _ = out.flush();
    }

    fn ms(started: Instant) -> f64 {
        started.elapsed().as_secs_f64() * 1000.0
    }

    impl Render for Probe {
        fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
            self.frame += 1;
            let viewport = window.viewport_size();
            let scale = window.scale_factor();
            say(format!(
                "{{\"drawn\":{{\"frame\":{},\"color\":\"{:06x}\",\"at_ms\":{:.3},\"width\":{:.1},\"height\":{:.1},\"scale\":{}}}}}",
                self.frame, self.color, ms(self.started), f32::from(viewport.width), f32::from(viewport.height), scale
            ));
            if let Some(next) = self.next.take() {
                let entity = cx.entity();
                window.on_next_frame(move |_, cx| {
                    entity.update(cx, |probe, cx| {
                        probe.color = next;
                        cx.notify();
                    });
                });
            }
            div().size_full().bg(rgb(self.color))
        }
    }

    fn color(word: Option<&str>) -> u32 {
        word.and_then(|w| u32::from_str_radix(w, 16).ok()).unwrap_or(0)
    }

    fn obey(line: &str, probe: &mut Probe, window: &mut Window, cx: &mut Context<Probe>) {
        let mut words = line.split_whitespace();
        let at = ms(probe.started);
        match words.next() {
            Some("ask") => {
                probe.color = color(words.next());
                cx.notify();
                say(format!("{{\"asked\":{{\"color\":\"{:06x}\",\"at_ms\":{at:.3}}}}}", probe.color));
            }
            Some("ask_during_paint") => {
                probe.color = color(words.next());
                probe.next = Some(color(words.next()));
                cx.notify();
                say(format!("{{\"asked\":{{\"color\":\"{:06x}\",\"at_ms\":{at:.3}}}}}", probe.color));
            }
            Some("remove_device") => {
                frame_path::remove_device();
                say(format!("{{\"removed\":{{\"at_ms\":{at:.3}}}}}"));
            }
            Some("fail_resize") => {
                let w: f32 = words.next().and_then(|w| w.parse().ok()).unwrap_or(480.0);
                let h: f32 = words.next().and_then(|h| h.parse().ok()).unwrap_or(360.0);
                frame_path::fail_next_resize();
                window.resize(size(px(w), px(h)));
                say(format!("{{\"resized\":{{\"width\":{w},\"height\":{h},\"at_ms\":{at:.3}}}}}"));
            }
            Some("counts") => {
                say(format!(
                    "{{\"counts\":{{\"device_recoveries\":{},\"failed_resizes\":{},\"at_ms\":{at:.3}}}}}",
                    frame_path::device_recoveries(),
                    frame_path::failed_resizes()
                ));
            }
            Some("quit") => cx.quit(),
            _ => say(format!("{{\"unknown\":{line:?}}}")),
        }
    }

    pub fn run() {
        let started = Instant::now();
        let (tx, mut rx) = futures::channel::mpsc::unbounded::<String>();
        std::thread::spawn(move || {
            for line in std::io::stdin().lines() {
                let Ok(line) = line else { break };
                if tx.unbounded_send(line).is_err() {
                    break;
                }
            }
        });
        let platform = gpui_windows::WindowsPlatform::new(false).expect("the Windows platform");
        Application::with_platform(Rc::new(platform)).run(move |cx: &mut App| {
            let bounds = Bounds::new(point(px(120.0), px(120.0)), size(px(320.0), px(240.0)));
            let options = WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                titlebar: Some(TitlebarOptions { title: Some("dh4281 probe".into()), ..Default::default() }),
                focus: true,
                show: true,
                ..Default::default()
            };
            let window = cx
                .open_window(options, |_, cx| cx.new(|_| Probe { started, color: 0x204080, next: None, frame: 0 }))
                .expect("the probe's window");
            cx.activate(true);
            say(format!("{{\"opened\":{{\"pid\":{},\"at_ms\":{:.3}}}}}", std::process::id(), ms(started)));
            cx.spawn(async move |cx| {
                while let Some(line) = rx.next().await {
                    let _ = window.update(cx, |probe, window, cx| obey(&line, probe, window, cx));
                }
                let _ = cx.update(|cx| cx.quit());
            })
            .detach();
        });
    }
}
