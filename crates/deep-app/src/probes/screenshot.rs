use std::{
    path::{Path, PathBuf},
    process::Command,
    sync::mpsc,
    time::{Duration, Instant},
};

use deep_shell::ui::{glyph_tiles, *};
use serde_json::json;

pub const POINTS: (u32, u32) = (1512, 982);
const SCALE: u32 = 2;
const POLL: Duration = Duration::from_millis(250);
const STILL: u32 = 4;
const LONGEST: Duration = Duration::from_secs(120);
const SRGB: &str = "/System/Library/ColorSync/Profiles/sRGB Profile.icc";

pub fn start(png: PathBuf, check: bool, window: &mut Window, cx: &mut App) {
    glyph_tiles::watch_glyph_tiles(true);
    let handle = window.window_handle();
    let checking =
        check.then(|| cx.background_spawn(async { deep_app::setup::check_for_updates() }));
    cx.spawn(async move |cx| {
        if let Some(checking) = checking {
            let line = checking.await;
            cx.update(|cx| deep_app::notice::show(line, cx));
        }
        let Some(text) = settled(handle, cx).await else {
            blocked(&format!(
                "the window drew no frame in {} s, as when the screen is locked",
                LONGEST.as_secs()
            ));
        };
        let number = match handle.update(cx, |_, window, _| reference(window)) {
            Ok(Ok(number)) => number,
            Ok(Err(why)) => blocked(&why),
            Err(_) => blocked("the window closed before it was captured"),
        };
        let into = png.clone();
        if let Err(why) = cx
            .background_spawn(async move { capture(&into, number) })
            .await
        {
            blocked(&why);
        }
        let line = json!({
            "screenshot": png.display().to_string(),
            "window": {"size": [POINTS.0, POINTS.1], "scale": SCALE},
            "text": text,
        });
        println!("{line}");
        cx.update(|cx| cx.quit());
    })
    .detach();
}

fn blocked(why: &str) -> ! {
    eprintln!("BLOCKED: {why}");
    std::process::exit(3);
}

async fn settled(handle: AnyWindowHandle, cx: &mut AsyncApp) -> Option<Vec<String>> {
    let started = Instant::now();
    let (said, heard) = mpsc::channel();
    let (mut text, mut still) = (None, 0);
    while started.elapsed() < LONGEST {
        let said = said.clone();
        let _ = handle.update(cx, |_, window, _| painted(window, said));
        cx.background_executor().timer(POLL).await;
        for drawn in heard.try_iter() {
            still = if text.as_ref() == Some(&drawn) {
                still + 1
            } else {
                0
            };
            text = Some(drawn);
        }
        if still >= STILL && hub_answered() {
            break;
        }
    }
    text
}

fn hub_answered() -> bool {
    deep_app::record::connected()
        || deep_app::record::older().is_some()
        || deep_app::notify::reach().hub_down
}

fn painted(window: &mut Window, said: mpsc::Sender<Vec<String>>) {
    window.on_next_frame(move |window, _| {
        glyph_tiles::take_glyph_tiles();
        window.refresh();
        window.on_next_frame(move |_, _| {
            let rows = glyph_tiles::take_glyph_tiles()
                .lines
                .into_iter()
                .map(|(_, row)| row.trim().to_owned())
                .filter(|row| !row.is_empty())
                .collect();
            let _ = said.send(rows);
        });
    });
    window.refresh();
}

fn reference(window: &Window) -> Result<isize, String> {
    let size = window.viewport_size();
    let drawn = (
        f32::from(size.width),
        f32::from(size.height),
        window.scale_factor(),
    );
    if drawn != (POINTS.0 as f32, POINTS.1 as f32, SCALE as f32) {
        return Err(format!(
            "the window opened at {} x {} points at {}x, not the reference window, {} x {} points at {SCALE}x: this Mac's display can't show it",
            drawn.0, drawn.1, drawn.2, POINTS.0, POINTS.1
        ));
    }
    if deep_app::shown::seen(window).session_locked {
        return Err("the screen is locked, so the window can't be captured".into());
    }
    window_number(window)
}

#[cfg(target_os = "macos")]
fn window_number(window: &Window) -> Result<isize, String> {
    use objc2_app_kit::NSView;
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    if !deep_app::trusted_input::capture_access() {
        return Err("this process has no Screen Recording permission, so nothing can read the window's pixels; grant it to the app the run starts from".into());
    }
    let handle = HasWindowHandle::window_handle(window).map_err(|error| error.to_string())?;
    let RawWindowHandle::AppKit(handle) = handle.as_raw() else {
        return Err("the window isn't an AppKit window".into());
    };
    let view = unsafe { handle.ns_view.cast::<NSView>().as_ref() };
    view.window()
        .map(|window| window.windowNumber())
        .ok_or_else(|| "the window's view has no window".into())
}

#[cfg(not(target_os = "macos"))]
fn window_number(_: &Window) -> Result<isize, String> {
    Err("the app's window is captured on macOS only".into())
}

fn capture(png: &Path, number: isize) -> Result<(), String> {
    let raw = png.with_extension("raw.png");
    let ran = |command: &mut Command, what: &str| {
        // blocking call: on a background thread, once the window has settled
        let out = command.output();
        let out = out.map_err(|error| format!("{what} didn't start: {error}"))?;
        if out.status.success() {
            return Ok(());
        }
        Err(format!(
            "{what} failed ({}): {}",
            out.status,
            String::from_utf8_lossy(&out.stderr).trim()
        ))
    };
    ran(
        Command::new("/usr/sbin/screencapture")
            .args(["-x", "-o", &format!("-l{number}")])
            .arg(&raw),
        "screencapture of the window",
    )?;
    if !raw.is_file() {
        return Err(format!(
            "screencapture wrote no picture of window {number} at {}",
            raw.display()
        ));
    }
    let made = ran(
        Command::new("/usr/bin/sips")
            .args(["-m", SRGB])
            .arg(&raw)
            .arg("--out")
            .arg(png),
        "sips, turning the picture to sRGB",
    );
    let _ = std::fs::remove_file(&raw);
    made
}
