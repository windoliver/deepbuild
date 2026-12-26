//! `deep-app [--panel DIR [--view NAME]] [MODE]`: the app's shell (#1172) over the hub's record, with the one count in
//! the menu bar. The hub's reader folds the record, and a tick moves the count, the window and a shown card with it.
//!
//! Issue #262: with `--view`, the panel draws that plug-in view, and the app reports it shown to the hub every 5 s
//! while the window shows it (`deep_app::shown`).
//!
//! `deep-app --set-up` runs the first launch's Set up click with no window and prints its one line (#326).
//!
//! Issue #41, each with no window: `--hub-needs` prints the hub contract the app speaks and every method it calls as
//! one JSON line; `--hub-check` connects to the running hub as the window does and says `hub ok`, or, when the hub's
//! hello doesn't cover the app, prints the one screen naming the older side and its fix, having called nothing;
//! `--check-for-updates` prints Check for updates' line.
//!
//! Issue #883: the window's app posts each ask to Notification Center and withdraws it once the
//! record says it closed (`notifications`, below); macOS shows them only from the app bundle `scripts/app-bundle`
//! builds. Issue #994: a second launch brings the first window forward and exits, and the notifier keeps trying a hub
//! that isn't answering. `--notification-center`, run from that bundle, prints what Notification Center holds from the app, one
//! JSON line per notification (`{"tag","title","body"}`), and quits.
//!
//! With `DEEP_APP_EXIT_AFTER_FIRST_FRAME` set it prints `first-frame-ms N` once the window
//! has drawn and quits, which is how cold start is measured.
//!
//! Issue #339's cursor window and its probes are gone (#1457): nothing called them.
//!
//! Issue #105 adds `--capture-bug STORE`: opens the system picker; once a person has picked a
//! display or a window, records it while they hold ⌥Space (at most 120 s), keeps the MP4 in the
//! evidence store at STORE by its hash and prints one line: `{"capture":105,"permission",
//! "picker":true,"source","display":{"id","main"},"frames","first_frame_ms","held_ms",
//! "asset":{"sha256","redaction":"unknown"}}`.
//!
//! Issue #498 adds `--capture-devices STORE`: reads DeepBuild's camera and microphone permissions
//! (never asks for them; without both it prints them and quits), then twice arms a capture of the
//! default camera and microphone and records each while a person holds ⌥Space, keeps each
//! recording in the evidence store at STORE by its hash and prints one line: `{"capture":498,
//! "permission":{"camera","microphone"},"via","hold","holds":[{"down_ms","up_ms"}],"captures":
//! [{"request","source","requested_ms","period_ms","kept_before_hold","kept","first_ms","last_ms",
//! "asset":{"sha256","redaction":"unknown"}}]}`.
//!
//! Issue #140 adds `--color-check [--planted gpui_layer_untagged | wgpu_default_colorspace]`: the
//! color seam on the real window. Each status color of the shipped look is drawn as a swatch
//! through every Metal layer the app presents through (the window's, which GPUI composites the GPU
//! layer's slots into, and a surface wgpu configures with its `Srgb` color space), read back from
//! that layer's drawable, and printed as one line with each layer's colorspace as the layer
//! reports it: `{"color":140,"layers":[{"layer","owner","colorspace"}],"swatches":[{"layer",
//! "status","read":[r,g,b]}]}`. The planted twins leave the window's layer, or the wgpu surface's,
//! untagged.
//!
//! Issue #140 adds `--capture-seam`: the capture seam's macOS backend asked for the main display
//! with no picker (refused), then the system picker; once a person has picked, 3 s of it
//! recorded and kept nowhere, with the system's recording indicator read from the window server
//! while frames arrive. One line: `{"capture":140,"backend","permission","direct":{"outcome",
//! "frames","indicator":{"system"}},"picker","picked","recorded","frames","indicator":{"system"}}`.
//!

use deep_fonts as _;
use std::{path::PathBuf, time::Instant};

use deep_app::{commands::Palette, init, mount_panel, show::CanvasPanel, views};
use deep_shell::ui::*;

// The probes that stay (#1457): each a flag the suites run as `target/debug/deep-app --flag`, in a file of its own.
#[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
#[path = "probes/canvas.rs"]
mod canvas;
#[cfg(target_os = "macos")]
#[path = "probes/capture_bug.rs"]
mod capture_bug;
#[cfg(target_os = "macos")]
#[path = "probes/capture_devices.rs"]
mod capture_devices;
#[cfg(target_os = "macos")]
#[path = "probes/capture_seam.rs"]
mod capture_seam;
#[cfg(all(feature = "chrome-fixture", target_os = "macos"))]
#[path = "probes/chrome.rs"]
mod chrome;
#[cfg(target_os = "macos")]
#[path = "probes/color_check.rs"]
mod color_check;
#[cfg(all(feature = "contact-sheet", target_os = "macos"))]
#[path = "probes/contact_sheet.rs"]
mod contact_sheet;
#[cfg(all(feature = "hdr-fixture", target_os = "macos"))]
#[path = "probes/hdr.rs"]
mod hdr;
#[cfg(target_os = "macos")]
#[path = "probes/notification_center.rs"]
mod notification_center;
#[path = "probes/screenshot.rs"]
mod screenshot;
#[cfg(not(target_os = "macos"))]
#[path = "probes/unsupported.rs"]
mod unsupported;
#[cfg(not(target_os = "macos"))]
use unsupported::{capture_bug, notification_center};

#[derive(Clone, Debug, PartialEq, Eq)]
enum Mode {
    Window,
    SetUp,
    HubNeeds,
    HubCheck,
    CheckForUpdates,
    NotificationCenter,
    CaptureBug { store: PathBuf },
    CaptureDevices { store: PathBuf },
    ColorCheck { planted: Option<String> },
    CaptureSeam,
    Screenshot { png: PathBuf, check: bool },
    NotificationGrant,
    UpdateFrom { release: PathBuf },
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("decode-worker") {
        let args: Vec<String> = std::env::args().skip(2).collect();
        std::process::exit(deep_codecs::serve(deep_codecs::DECODE_WORKER, &args));
    }
    // Issue #1434: `--chrome <fixture> (--snapshot <png> | --idle <s> | --frames <n>)`, in a chrome-fixture build.
    #[cfg(all(feature = "chrome-fixture", target_os = "macos"))]
    if std::env::args().nth(1).as_deref() == Some("--chrome") {
        chrome::run(std::env::args().skip(2).collect());
        return;
    }
    // Issue #177: `--hdr <scenario.json>`, in an hdr-fixture build.
    #[cfg(all(feature = "hdr-fixture", target_os = "macos"))]
    if std::env::args().nth(1).as_deref() == Some("--hdr") {
        hdr::run(std::env::args().nth(2));
        return;
    }
    // Issue #1592: `--contact-sheet [<png>]`, in a contact-sheet build.
    #[cfg(all(feature = "contact-sheet", target_os = "macos"))]
    if std::env::args().nth(1).as_deref() == Some("--contact-sheet") {
        contact_sheet::run(std::env::args().nth(2));
        return;
    }
    // Issue #1485: `--canvas <scenario.json>`, in a canvas-fixture build.
    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    if std::env::args().nth(1).as_deref() == Some("--canvas") {
        canvas::run(std::env::args().nth(2));
        return;
    }
    #[cfg(all(feature = "canvas-fixture", target_os = "macos"))]
    if std::env::args().nth(1).as_deref() == Some("--view-count") {
        let tree = std::env::args()
            .nth(2)
            .expect("usage: deep-app --view-count <tree>");
        println!(
            "{}",
            deep_app::canvas_fixture::count(std::path::Path::new(&tree))
        );
        return;
    }
    #[cfg(feature = "panel-check")]
    {
        let all: Vec<String> = std::env::args().skip(1).collect();
        match all.first().map(String::as_str) {
            Some("panel-check") => std::process::exit(deep_app::panel_check::check(&all[1..])),
            Some("panel-bench") => std::process::exit(deep_app::panel_check::bench(&all[1..])),
            Some("panel-keys") => std::process::exit(deep_app::panel_keys::keys(&all[1..])),
            _ => {}
        }
    }
    let started = Instant::now();
    let (panel_dir, view, mode) = args();
    // #2403: the language the app draws in, read once at launch: `language` in config.json (the box sets it), else the
    // first of the system's preferred languages the app has. The Window menu is handed to macOS by the title it draws.
    deep_app::copy::read_at_launch();
    let _ = deep_app::actions::MENUS_SET.set(menu_bar::windows_menu);
    if mode == Mode::NotificationCenter {
        notification_center::print();
        return;
    }
    if mode == Mode::NotificationGrant {
        notification_center::grant();
        return;
    }
    if let Mode::UpdateFrom { release } = &mode {
        match deep_app::update::from(release) {
            Ok(line) => println!("{line}"),
            Err(why) => {
                eprintln!("deep-app: {why}");
                std::process::exit(1);
            }
        }
        return;
    }
    if mode == Mode::HubNeeds {
        let needs = serde_json::json!({ "contract": deep_app::hub::CONTRACT, "features": deep_app::hub::NEEDS });
        println!("{needs}");
        return;
    }
    if mode == Mode::HubCheck {
        let mut reader = deep_app::record::RecordReader::unopened_folded(&deep_app::hub::address());
        let (checked, greeted) = reader.check();
        match checked {
            Err(deep_app::hub::HubError::Older(screen)) => println!("{screen}"),
            Err(
                error @ (deep_app::hub::HubError::Io(_) | deep_app::hub::HubError::Protocol(_)),
            ) => {
                eprintln!(
                    "deep-app: the hub at {} didn't answer: {error:?}",
                    deep_app::hub::address().display()
                );
                std::process::exit(1);
            }
            // A hello the hub refused (#3481): no call was made, so the check fails, naming the refusal.
            Err(deep_app::hub::HubError::Refused(refusal)) if !greeted => {
                let field = |key: &str| refusal[key].as_str().unwrap_or("unknown").to_owned();
                eprintln!(
                    "deep-app: the hub at {} refused the app's hello: {} at {}: {}",
                    deep_app::hub::address().display(),
                    field("code"),
                    field("path"),
                    field("remediation")
                );
                std::process::exit(1);
            }
            // A hello that covers the app: the window's calls are made, whatever each returns.
            reached => {
                println!("hub ok: contract {}", deep_app::hub::CONTRACT);
                if let Err(error) = reached {
                    eprintln!("deep-app: the hub refused a call: {error:?}");
                }
            }
        }
        return;
    }
    if mode == Mode::CheckForUpdates {
        println!("{}", deep_app::setup::check_for_updates());
        return;
    }
    if mode == Mode::SetUp {
        match deep_app::setup::set_up() {
            Ok(line) => println!("{line}"),
            Err(stopped) => {
                deep_app::setup::refresh();
                let line = stopped
                    .line
                    .or_else(deep_app::setup::reason)
                    .unwrap_or_default();
                eprintln!("deep-app: {line}");
                // A terminal shows what setup printed too; the window keeps it one press away (#1100).
                if !stopped.output.trim().is_empty() {
                    eprintln!("{}", stopped.output.trim());
                }
                std::process::exit(1);
            }
        }
        return;
    }
    #[cfg(target_os = "macos")]
    if let Mode::ColorCheck { planted } = &mode {
        if planted.as_deref() == Some("gpui_layer_untagged") {
            deep_shell::ui::layer_colorspace::plant_untagged();
        }
        let wgpu_untagged = planted.as_deref() == Some("wgpu_default_colorspace");
        application().run(move |cx| {
            color_check::run(wgpu_untagged, cx);
        });
        return;
    }
    // Issue #1172: macOS has no outside switch for one process's appearance, so a check forces it here.
    match std::env::var("DEEP_APP_APPEARANCE").as_deref() {
        Ok("dark") => deep_app::chrome::force_dark(Some(true)),
        Ok("light") => deep_app::chrome::force_dark(Some(false)),
        _ => {}
    }
    // One app per user (#994). A window for a panel or a view is a tool beside it, and runs no notifier.
    let mut held = None;
    if mode == Mode::Window && panel_dir.is_none() && view.is_none() {
        match deep_app::single::claim(&deep_app::hub::root()) {
            Ok(deep_app::single::Claim::Second) => return,
            Ok(deep_app::single::Claim::First(claim)) => held = Some(claim),
            Err(error) => {
                eprintln!("deep-app: couldn't claim the app, so no notifications: {error}")
            }
        }
        // A key an older app kept in a file moves into the OS secret store, once, as the app starts (#1606).
        deep_app::device::Device::moved();
    }
    // A `deepbuild://` link the OS hands the app waits for the tick, which can open it (#1460).
    let (links, linked) = std::sync::mpsc::channel::<String>();
    let shot = matches!(mode, Mode::Screenshot { .. });
    let app = application();
    app.on_open_urls(move |urls| {
        for url in urls {
            let _ = links.send(url);
        }
    });
    app.run(move |cx| {
        init(cx);
        if deep_app::chrome::kept_scale().is_none() {
            deep_app::chrome::set_scale(deep_app::chrome::system_scale(), cx);
        }
        menu_bar::set_dock_icon();
        #[cfg(feature = "test-bound")]
        if let Some(path) = std::env::var_os("DEEP_APP_TEST_BOUND") {
            if let Err(why) = deep_app::bound::load(std::path::Path::new(&path)) {
                eprintln!("deep-app: DEEP_APP_TEST_BOUND: {why}");
            }
        }
        #[cfg(feature = "frame-log")]
        if let Some(path) = std::env::var_os("DEEP_APP_FRAMES") {
            if let Err(why) = deep_shell::ui::frame_log::open(std::path::Path::new(&path)) {
                eprintln!("deep-app: DEEP_APP_FRAMES: {why}");
                std::process::exit(1);
            }
        }
        let runtime = deep_app::new_runtime().expect("panel runtime");
        let opens = mode == Mode::Window && panel_dir.is_none();
        #[cfg(not(feature = "plant-spike-window"))]
        {
            let canvas = cx.new(|_| CanvasPanel::new(deep_app::hub::root().join("evidence")));
            views::set_canvas(canvas.clone());
            #[cfg(target_os = "macos")]
            deep_app::pads::follow(canvas.clone(), cx);
            deep_app::show::follow(canvas, cx);
        }
        let shell_mode = mode.clone();
        let open_shell = std::rc::Rc::new(move |cx: &mut App| {
            let (panel_dir, view, mode) = (panel_dir.clone(), view.clone(), shell_mode.clone());
            let runtime = runtime.clone();
            // The app's window comes back as you left it (#1808): its frame, the list's width and which region a narrow
            // window shows. A panel's window opens at the opening size and keeps nothing.
            let kept = if opens {
                deep_app::frame::read()
            } else {
                Default::default()
            };
            // #1808's planted app opens at the opening size, centred, whatever it kept.
            let (bounds, display_id) = if shot {
                let (wide, tall) = screenshot::POINTS;
                let reference = size(px(wide as f32), px(tall as f32));
                let centred = Bounds::centered(None, reference, cx).origin;
                let whole = point(
                    px(f32::from(centred.x).round()),
                    px(f32::from(centred.y).round()),
                );
                (WindowBounds::Windowed(Bounds::new(whole, reference)), None)
            } else if deep_app::plain::planted("opens-at-opening-size") {
                deep_app::frame::opening(&Default::default(), cx)
            } else {
                deep_app::frame::opening(&kept, cx)
            };
            // The window draws its own title bar, with the mark, so it owns the bar's drag.
            let options = WindowOptions {
                window_bounds: Some(bounds),
                display_id,
                window_min_size: Some(deep_app::frame::smallest()),
                ..deep_app::title_bar::window_options()
            };
            let opener = deep_app::installed::opener();
            let palette: std::rc::Rc<std::cell::RefCell<Option<Entity<Palette>>>> =
                Default::default();
            let made = palette.clone();
            let (window, _) = open_window(options, cx, move |window, cx| {
                let panel = panel_dir.as_ref().map(|dir| {
                    // A script panel reads its colors from the theme, so it holds the look's roles before one mounts.
                    deep_app::chrome::follow(window, cx);
                    let script: AnyView = mount_panel(&runtime, dir, window, cx)
                        .unwrap_or_else(|error| panic!("panel {}: {error:#}", dir.display()))
                        .into();
                    let elements = deep_app::panel_values::elements(dir);
                    if elements.is_empty() {
                        script
                    } else {
                        cx.new(|cx| deep_app::panel_values::BoundPanel::new(script, elements, cx))
                            .into()
                    }
                });
                if let Some(view) = view {
                    let handle = window.window_handle();
                    deep_app::shown::start(vec![view], handle, &deep_app::hub::address(), cx);
                }
                window.on_next_frame(move |window, cx| {
                    let ms = started.elapsed().as_secs_f64() * 1000.0;
                    eprintln!("first-frame-ms {ms:.1}");
                    if std::env::var_os("DEEP_APP_EXIT_AFTER_FIRST_FRAME").is_some() {
                        cx.quit();
                    }
                    match mode {
                        Mode::Window => {}
                        Mode::CaptureBug { store } => capture_bug::start(store, cx),
                        #[cfg(target_os = "macos")]
                        Mode::CaptureDevices { store } => capture_devices::start(store, cx),
                        #[cfg(target_os = "macos")]
                        Mode::CaptureSeam => capture_seam::start(cx),
                        Mode::Screenshot { png, check } => {
                            screenshot::start(png, check, window, cx)
                        }
                        // The other modes ran before the window opened.
                        _ => {}
                    }
                });
                #[cfg(feature = "plant-spike-window")]
                return cx.new(|_| deep_app::Spike::new(None));
                #[cfg(not(feature = "plant-spike-window"))]
                {
                    let layout = views::Layout::app(panel.is_some());
                    if let Some(view) = panel {
                        deep_app::open::place_extension(view, cx);
                    }
                    cx.new(|cx| {
                        let mut shell = views::Shell::new(&layout, window, cx).with_title_bar();
                        if opens {
                            shell.keep(kept, window, cx);
                        }
                        let palette = cx.new(|cx| {
                            let mut palette = Palette::new(&[], Vec::new(), opener, window, cx);
                            palette.set_entries(deep_app::installed::pages(), cx);
                            palette
                        });
                        *made.borrow_mut() = Some(palette.clone());
                        shell.set_commands(palette, window, cx);
                        let words = cx.new(|cx| {
                            deep_app::words::WordsBox::new(deep_app::words::hub_say(), window, cx)
                        });
                        shell.set_box(words, cx);
                        shell
                    })
                }
            })
            .expect("open window");
            (window, palette)
        });
        let reopen: std::rc::Rc<dyn Fn(&mut App)> = {
            let open_shell = open_shell.clone();
            std::rc::Rc::new(move |cx: &mut App| {
                if opens {
                    open_shell(cx);
                }
            })
        };
        let clicked = reopen.clone();
        cx.on_system_notification_response(move |response, cx| {
            if response.action_id.is_none() {
                deep_app::open::notification(&response.tag, &*clicked, cx);
            }
        });
        // Every window reads the record; only the one app of a user notifies (#994). The planted build shows the spike's
        // made-up count and no record.
        #[cfg(not(feature = "plant-spike-window"))]
        if mode == Mode::Window || shot {
            notifications::start(held, linked, reopen, cx);
        }
        #[cfg(feature = "plant-spike-window")]
        let _ = (held, linked, reopen);
        #[cfg(not(feature = "plant-spike-window"))]
        menu_bar::show_title(&deep_app::menu_bar());
        #[cfg(feature = "plant-spike-window")]
        menu_bar::show_title(&deep_app::MenuBar {
            line: deep_app::menu_bar_title(&deep_app::sessions()),
            number: Some(deep_app::waiting_count(&deep_app::sessions())),
            answering: true,
        });
        let (window, palette) = open_shell(cx);
        #[cfg(not(feature = "plant-spike-window"))]
        if opens || shot {
            load_installed(window, palette, cx);
        }
        #[cfg(feature = "plant-spike-window")]
        let _ = (window, palette);
        cx.activate(true);
    });
}

/// Once the hub answers, the views you installed mount and ⌘K learns them, once (#1454).
#[cfg(not(feature = "plant-spike-window"))]
fn load_installed(
    window: AnyWindowHandle,
    palette: std::rc::Rc<std::cell::RefCell<Option<Entity<Palette>>>>,
    cx: &mut App,
) {
    cx.spawn(async move |cx| {
        while !deep_app::record::connected() {
            cx.background_executor()
                .timer(std::time::Duration::from_millis(250))
                .await;
        }
        let Some(palette) = palette.borrow().clone() else {
            return;
        };
        let _ = window.update(cx, |_, window, cx| {
            deep_app::installed::load(&palette, window, cx)
        });
    })
    .detach();
}

fn args() -> (Option<PathBuf>, Option<String>, Mode) {
    let mut panel = None;
    let mut view = None;
    let mut mode = Mode::Window;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--panel" => {
                panel = Some(PathBuf::from(
                    args.next().expect("--panel takes a directory"),
                ))
            }
            "--view" => {
                view = Some(
                    args.next()
                        .expect("--view takes the name of the view the panel draws"),
                )
            }
            "--set-up" => mode = Mode::SetUp,
            "--hub-needs" => mode = Mode::HubNeeds,
            "--hub-check" => mode = Mode::HubCheck,
            "--check-for-updates" => {
                mode = match mode {
                    Mode::Screenshot { png, .. } => Mode::Screenshot { png, check: true },
                    _ => Mode::CheckForUpdates,
                }
            }
            "--screenshot" => {
                let png = PathBuf::from(args.next().expect("--screenshot takes the PNG to write"));
                let check = match mode {
                    Mode::Window => false,
                    Mode::CheckForUpdates => true,
                    other => panic!(
                        "--screenshot takes the window or --check-for-updates, not {other:?}"
                    ),
                };
                mode = Mode::Screenshot { png, check };
            }
            "--notification-grant" => mode = Mode::NotificationGrant,
            "--update-from" => {
                mode = Mode::UpdateFrom {
                    release: PathBuf::from(
                        args.next().expect("--update-from takes a release folder"),
                    ),
                }
            }
            "--notification-center" => mode = Mode::NotificationCenter,
            "--capture-bug" => {
                mode = Mode::CaptureBug {
                    store: PathBuf::from(args.next().expect("--capture-bug takes a folder")),
                }
            }
            "--capture-devices" => {
                mode = Mode::CaptureDevices {
                    store: PathBuf::from(args.next().expect("--capture-devices takes a folder")),
                }
            }
            "--color-check" => mode = Mode::ColorCheck { planted: None },
            "--capture-seam" => mode = Mode::CaptureSeam,
            "--planted" => {
                let twin = args.next().expect("--planted takes a name");
                assert!(
                    matches!(
                        twin.as_str(),
                        "gpui_layer_untagged" | "wgpu_default_colorspace"
                    ),
                    "unknown planted {twin}"
                );
                match &mut mode {
                    Mode::ColorCheck { planted } => *planted = Some(twin),
                    _ => panic!("--planted follows --color-check"),
                }
            }
            // #2403: macOS's own defaults for one launch, such as `-AppleLanguages "(zh-Hans, en)"`, which the system
            // reads and the app's language follows; each takes the value after it.
            defaults
                if defaults.starts_with('-') && defaults[1..].starts_with(char::is_alphabetic) =>
            {
                args.next();
            }
            other => panic!("unknown argument {other}"),
        }
    }
    assert!(
        view.is_none() || panel.is_some(),
        "--view names the view a --panel draws"
    );
    (panel, view, mode)
}

/// Issue #883: the hub's record through the app's one reader. The notifier posts each ask it finds due to
/// Notification Center, tagged with its session so a newer one replaces it in place, and withdraws one whose ask the
/// record says closed. The reader starts from the inbox and the stream after it, so what was in the record before
/// the app or the hub started never reaches the notifier as new.
///
/// Issue #994: the loop outlives a late or lost hub, trying it on [`HubWatch`]'s schedule, and is the one notifier: a
/// later launch calls this app forward through `held`. It reads the notification setting at start and each time the
/// app becomes active, and an ask macOS wouldn't show is logged as not notified, never as notified.
///
/// Issue #1172: the same tick moves the menu bar's count, the window and a shown card with the record, in a window for
/// a panel or a view too, which only leaves the notifying out.
mod notifications {
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    use deep_app::{
        hub,
        notify::{self, NotificationSetting, Notifier, NOTIFY_AFTER},
        open::Door,
        record::{self, HubWatch, RecordReader},
        single::Held,
    };
    use deep_shell::ui::{App, AsyncApp, SystemNotification};

    const TICK: Duration = record::TICK;

    fn now() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |since| since.as_millis() as u64)
    }

    /// What the OS says now: the test's stand-in if set, else the bundle's setting; `None` when neither answers.
    fn setting() -> Option<NotificationSetting> {
        // The stand-in is a test door: a release build has none (#1457).
        #[cfg(debug_assertions)]
        if let Ok(name) = std::env::var("DEEP_APP_NOTIFICATION_SETTING") {
            return NotificationSetting::parse(&name);
        }
        super::notification_center::setting()
    }

    fn read_setting(notifier: &mut Notifier) {
        if let Some(setting) = setting() {
            record::report_setting(setting.name());
            if !cfg!(feature = "plant-posts-unchecked") {
                notifier.set_setting(setting, now());
            }
        }
    }

    /// The notifier starts on the record it first reads and what Notification Center still holds.
    fn begin(notifier: &mut Notifier, cx: &mut AsyncApp) {
        let held = super::notification_center::delivered().unwrap_or_default();
        let stale = record::with_view(|view| {
            // What Notification Center still holds from before: each is its session's open ask whose question it
            // carries, and one whose ask closed while the app was away leaves now.
            let (kept, stale): (Vec<_>, Vec<_>) = held
                .into_iter()
                .map(|mut notification| {
                    notification.ask = view
                        .inbox
                        .iter()
                        .find(|row| {
                            row["session"] == notification.session.as_str()
                                && row["status"] != "closed"
                                && row["question"].as_str().is_some_and(|question| {
                                    notify::carries(&notification.text, question)
                                })
                        })
                        .and_then(|row| row["ask"].as_str().map(str::to_owned));
                    notification
                })
                .partition(|notification| notification.ask.is_some());
            notifier.start(view, kept);
            stale
        })
        .unwrap_or_default();
        // What the reads hold, the notifier has started on.
        record::take(|view| &mut view.unseen);
        cx.update(|cx| {
            for notification in stale {
                eprintln!("deep-app: withdrew {}", notification.session);
                cx.dismiss_system_notification(&notification.session)
                    .detach();
            }
        });
    }

    pub fn start(
        held: Option<Held>,
        linked: std::sync::mpsc::Receiver<String>,
        reopen: std::rc::Rc<dyn Fn(&mut App)>,
        cx: &mut App,
    ) {
        record::install(RecordReader::unopened_folded(&hub::address()));
        let (knocks, doors) = std::sync::mpsc::channel::<Door>();
        super::menu_bar::listen(knocks);
        cx.spawn(async move |cx| {
            let mut notifier = Notifier::new(NOTIFY_AFTER);
            let mut watch = HubWatch::default();
            let (mut begun, mut active) = (false, false);
            let notifies = held.is_some();
            let answered = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
            let mut shown = deep_app::menu_bar();
            // The status item's menu: a line per session with its state's word and mark (#1462).
            let mut listed: Vec<String> = Vec::new();
            if notifies {
                read_setting(&mut notifier);
            }
            loop {
                cx.background_executor().timer(TICK).await;
                // macOS's Reduce Motion as it is now, not only at launch: the working marks hold still under it (#2021).
                #[cfg(target_os = "macos")]
                cx.update(|cx| {
                    let workspace = objc2_app_kit::NSWorkspace::sharedWorkspace();
                    cx.set_reduce_motion(workspace.accessibilityDisplayShouldReduceMotion());
                    deep_app::chrome::set_increased(
                        workspace.accessibilityDisplayShouldIncreaseContrast(),
                        cx,
                    );
                });
                // #1431: the app's own reading, once each minute, off the UI thread: walking the heap takes milliseconds.
                let background = cx.background_executor();
                background
                    .spawn(async { deep_app::footprint::each_minute() })
                    .detach();
                // A later launch brings the app forward; `deep open` and a link open their address (#1460).
                for call in held.as_ref().map(Held::calls).unwrap_or_default() {
                    // #1431: `deep doctor` asks for the app's reading; that brings nothing forward.
                    if call.address.as_deref() == Some(deep_app::footprint::ASK) {
                        let answer = async move { call.reply(&deep_app::footprint::answer()) };
                        background.spawn(answer).detach();
                        continue;
                    }
                    eprintln!("deep-app: brought forward");
                    cx.update(|cx| {
                        deep_app::open::through(Door::Launch, &*reopen, cx);
                        if let Some(address) = call.address.clone() {
                            call.reply(&reply(deep_app::open::arrive(&address, cx)));
                        }
                    });
                }
                while let Ok(door) = doors.try_recv() {
                    eprintln!("deep-app: brought forward by the {}", door.name());
                    cx.update(|cx| deep_app::open::through(door, &*reopen, cx));
                }
                while let Ok(link) = linked.try_recv() {
                    cx.update(|cx| deep_app::open::clicked_link(&link, &*reopen, cx));
                }
                let was_active = std::mem::replace(&mut active, super::menu_bar::app_active());
                if notifies && active && !was_active {
                    read_setting(&mut notifier);
                }
                // macOS asks whether DeepBuild may notify you at the Set up click (#1100), or, set up from a terminal,
                // the first time the app comes forward; never when an ask comes due. Once you've answered, it's read.
                let not_asked = notifier.reach(false).setting == NotificationSetting::NotAsked;
                if notify::take_ask()
                    || (notifies
                        && active
                        && !was_active
                        && not_asked
                        && !deep_app::setup::needed())
                {
                    eprintln!("deep-app: asked macOS to allow notifications");
                    let answered = answered.clone();
                    super::notification_center::request(move || {
                        answered.store(true, std::sync::atomic::Ordering::SeqCst);
                    });
                }
                if answered.swap(false, std::sync::atomic::Ordering::SeqCst) {
                    read_setting(&mut notifier);
                }
                let now = now();
                if deep_app::setup::refresh() {
                    cx.update(|cx| cx.refresh_windows());
                }
                // The idle read takes what came and waits for nothing: the UI thread never blocks on a quiet hub (#2661).
                watch.tick(now, || record::read(Duration::ZERO));
                let stopped = cx.update(|cx| {
                    deep_app::plain::planted("closed-window-stops")
                        && !deep_app::open::window_open(cx)
                });
                if !notifies {
                    // Only the notifier reads these; a window that doesn't notify lets them go.
                    record::take(|view| &mut view.unseen);
                    cx.update(deep_app::said::take_asked);
                } else if begun {
                    if !stopped {
                        post(&mut notifier, now, cx);
                    }
                } else if record::connected() {
                    begin(&mut notifier, cx);
                    begun = true;
                    post(&mut notifier, now, cx);
                }
                let reach = notify::Reach {
                    since: watch.since(),
                    ..notifier.reach(watch.down())
                };
                let reached = reach != notify::reach();
                if reached {
                    notify::publish(reach);
                }
                cx.update(|cx| {
                    // What the reader applied reaches the views that observe it, and marks their windows dirty (#1546).
                    record::sync(cx);
                    // What the app can reach, the hub's age and setup draw beside the record, and move the count's line.
                    let bar = deep_app::menu_bar();
                    if (reached || bar != shown) && !stopped {
                        record::notify_views(cx);
                        super::menu_bar::show_title(&bar);
                        shown = bar.clone();
                    }
                    let lines = if bar.answering {
                        record::with_view(|view| {
                            deep_app::states::menu(&view.table(), deep_app::views::now())
                        })
                        .unwrap_or_default()
                    } else {
                        vec![bar.line]
                    };
                    if lines != listed {
                        super::menu_bar::show_menu(&lines);
                        listed = lines;
                    }
                    deep_app::views::tick(now, cx);
                });
            }
        })
        .detach();
    }

    /// What `deep open` prints: the address it opened, or what became of it.
    fn reply(said: Result<String, String>) -> String {
        match said {
            Ok(address) => format!("opened {address}"), // copy-exception: what `deep open` prints, never drawn
            Err(words) => words,
        }
    }

    /// One tick's work: what the record brought, what came due, what left.
    fn post(notifier: &mut Notifier, now: u64, cx: &mut AsyncApp) {
        let before: Vec<String> = notifier
            .delivered()
            .iter()
            .map(|notification| notification.session.clone())
            .collect();
        for event in record::take(|view| &mut view.unseen) {
            notifier.saw(&event, now);
        }
        // While the window is key, whatever page it shows, an ask posts nothing (#326, #1845, #4440): the window says
        // it (#3232), as it opens or, when nothing was posted for it, as it comes due.
        let (looking_at, asked, focused) = cx.update(|cx| {
            (
                deep_app::open::looking_at(cx),
                deep_app::said::take_asked(cx),
                deep_app::open::is_key(cx),
            )
        });
        notifier.focused(focused);
        record::report_focus(focused);
        for ask in asked {
            notifier.said(ask);
        }
        let posted = record::with_view(|view| {
            // Sounds off in the box's words (#1998) leaves the question unsounded.
            notifier.due(view, now, looking_at.as_deref(), deep_app::hub::sounds_on())
        })
        .unwrap_or_default();
        let unposted = notifier.take_unposted();
        cx.update(|cx| deep_app::said::asks(&unposted, now, cx));
        for (ask, session) in notifier.newly_missed() {
            eprintln!(
                "deep-app: not notified {session} {ask}: {}",
                notifier.reach(false).setting.name()
            );
        }
        cx.update(|cx| {
            for session in before.iter().filter(|session| {
                !notifier
                    .delivered()
                    .iter()
                    .any(|notification| &notification.session == *session)
            }) {
                eprintln!("deep-app: withdrew {session}");
                cx.dismiss_system_notification(session).detach();
            }
            for notification in posted {
                let body = notification
                    .text
                    .split_once('\n')
                    .map_or("", |(_, body)| body);
                eprintln!(
                    "deep-app: notified {} {}",
                    notification.session,
                    notification.ask.as_deref().unwrap_or("notice")
                );
                if notification.sound.is_some() {
                    super::menu_bar::play_question();
                }
                cx.show_system_notification(SystemNotification {
                    tag: notification.session.into(),
                    title: notification.title.into(),
                    body: body.to_owned().into(),
                    actions: Vec::new(),
                });
            }
        });
    }
}

#[cfg(target_os = "macos")]
mod menu_bar {

    use deep_app::{brand, open::Door};
    use objc2::{
        define_class, msg_send,
        rc::Retained,
        runtime::{AnyClass, AnyObject, NSObject, ProtocolObject},
        sel, AllocAnyThread as _, MainThreadMarker, MainThreadOnly,
    };
    use objc2_app_kit::{
        NSAccessibility, NSApplication, NSBitmapImageRep, NSCellImagePosition, NSImage, NSMenu,
        NSMenuDelegate, NSMenuItem, NSSound, NSStatusBar, NSStatusItem, NSVariableStatusItemLength,
    };
    use objc2_foundation::{ns_string, NSData, NSObjectProtocol, NSSize, NSString};
    use std::sync::{mpsc::Sender, OnceLock};

    thread_local! {
        /// The count's one status item, kept for the life of the process.
        static ITEM: Retained<NSStatusItem> = {
            if deep_app::plain::planted("menu-bar-stores-position") {
                stores_position();
            }
            NSStatusBar::systemStatusBar().statusItemWithLength(NSVariableStatusItemLength)
        };
        static DOORS: Retained<Doors> = Doors::new(MainThreadMarker::new().expect("the main thread"));
    }

    static KNOCKS: OnceLock<Sender<Door>> = OnceLock::new();

    fn stores_position() {
        let Some(defaults) = AnyClass::get(c"NSUserDefaults") else {
            return;
        };
        let defaults: Retained<AnyObject> = unsafe { msg_send![defaults, standardUserDefaults] };
        let key = ns_string!("NSStatusItem Preferred Position Item-0");
        let _: () = unsafe { msg_send![&*defaults, setDouble: 0.0f64, forKey: key] };
    }

    fn knock(door: Door) {
        if let Some(knocks) = KNOCKS.get() {
            let _ = knocks.send(door);
        }
    }

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "DeepAppDoors"]
        struct Doors;

        unsafe impl NSObjectProtocol for Doors {}

        unsafe impl NSMenuDelegate for Doors {
            #[unsafe(method(menuWillOpen:))]
            fn menu_will_open(&self, _menu: &NSMenu) {
                knock(Door::Count);
            }
        }

        impl Doors {
            #[unsafe(method(clicked:))]
            fn clicked(&self, _sender: &AnyObject) {
                knock(Door::Count);
            }

            #[unsafe(method(handleReopen:withReplyEvent:))]
            fn reopened(&self, _event: &AnyObject, _reply: &AnyObject) {
                knock(Door::Dock);
            }
        }
    );

    impl Doors {
        fn new(mtm: MainThreadMarker) -> Retained<Doors> {
            let this = mtm.alloc::<Doors>().set_ivars(());
            unsafe { msg_send![super(this), init] }
        }
    }

    pub fn listen(knocks: Sender<Door>) {
        let _ = KNOCKS.set(knocks);
        let mtm = MainThreadMarker::new().expect("the doors are set from the main thread");
        DOORS.with(|doors| {
            ITEM.with(|item| {
                if let Some(button) = item.button(mtm) {
                    unsafe {
                        button.setTarget(Some(doors));
                        button.setAction(Some(sel!(clicked:)));
                    }
                }
            });
            let Some(events) = AnyClass::get(c"NSAppleEventManager") else {
                return;
            };
            let events: Retained<AnyObject> = unsafe { msg_send![events, sharedAppleEventManager] };
            let (core, reopen) = (u32::from_be_bytes(*b"aevt"), u32::from_be_bytes(*b"rapp"));
            let _: () = unsafe {
                msg_send![&*events, setEventHandler: &**doors, andSelector: sel!(handleReopen:withReplyEvent:), forEventClass: core, andEventID: reopen]
            };
        });
    }

    /// The kit's menu-bar template as one image with both scales, 16 pt, marked as a template
    /// so macOS tints it for the light and the dark menu bar.
    fn template() -> Option<Retained<NSImage>> {
        let size = NSSize::new(brand::MENU_BAR_PT, brand::MENU_BAR_PT);
        let image = NSImage::initWithData(
            NSImage::alloc(),
            &NSData::with_bytes(brand::MENU_BAR_TEMPLATE),
        )?;
        if let Some(rep) =
            NSBitmapImageRep::imageRepWithData(&NSData::with_bytes(brand::MENU_BAR_TEMPLATE_2X))
        {
            rep.setSize(size);
            image.addRepresentation(&rep);
        }
        image.setSize(size);
        image.setTemplate(true);
        Some(image)
    }

    /// There is no `.app` bundle yet, so the dock shows the kit's `.icns` set on the running app.
    pub fn set_dock_icon() {
        let mtm = MainThreadMarker::new().expect("the dock icon is set from the main thread");
        let image = NSImage::initWithData(NSImage::alloc(), &NSData::with_bytes(brand::APP_ICON));
        // SAFETY: called on the main thread with an image this process owns.
        unsafe { NSApplication::sharedApplication(mtm).setApplicationIconImage(image.as_deref()) };
    }

    /// gpui-kit has no menu-bar item, so the count is one `NSStatusItem`: the mark and the number, the sentence its name.
    pub fn show_title(bar: &deep_app::MenuBar) {
        let mtm = MainThreadMarker::new().expect("the menu bar is set from the main thread");
        ITEM.with(|item| {
            if let Some(button) = item.button(mtm) {
                if button.image().is_none() {
                    if let Some(image) = template() {
                        button.setImage(Some(&image));
                        button.setImagePosition(NSCellImagePosition::ImageLeading);
                    }
                }
                let line = NSString::from_str(&bar.line);
                button.setTitle(&NSString::from_str(&bar.drawn()));
                button.setAccessibilityTitle(Some(&line));
                button.setToolTip(Some(&line));
                button.setAppearsDisabled(!bar.answering);
            }
        });
    }

    /// The status item's menu under the count (#1462): a line per session, its task's title, its state's word and
    /// its mark, as `states::menu` writes them and the replica reports them.
    pub fn show_menu(lines: &[String]) {
        let mtm = MainThreadMarker::new().expect("the menu bar is set from the main thread");
        let menu = NSMenu::new(mtm);
        for line in lines {
            // SAFETY: a plain item with no action, made and added on the main thread.
            let item = unsafe {
                NSMenuItem::initWithTitle_action_keyEquivalent(
                    mtm.alloc::<NSMenuItem>(),
                    &NSString::from_str(line),
                    None,
                    &NSString::from_str(""),
                )
            };
            menu.addItem(&item);
        }
        DOORS.with(|doors| menu.setDelegate(Some(ProtocolObject::from_ref(&**doors))));
        ITEM.with(|item| item.setMenu((!lines.is_empty()).then_some(&*menu)));
    }

    /// Whether the app is the active one.
    pub fn app_active() -> bool {
        let mtm = MainThreadMarker::new().expect("read from the main thread");
        NSApplication::sharedApplication(mtm).isActive()
    }

    /// A question sounds like a question: gpui's post carries no sound, so the app plays it.
    /// Hands macOS the Window menu by the title it draws (#2403): gpui hands it over only when the title is "Window",
    /// so in another language the OS would list no windows there.
    pub fn windows_menu(title: &str) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let app = NSApplication::sharedApplication(mtm);
        let menu = app
            .mainMenu()
            .and_then(|main| main.itemWithTitle(&NSString::from_str(title)))
            .and_then(|item| item.submenu());
        if let Some(menu) = menu {
            app.setWindowsMenu(Some(&menu));
        }
    }

    pub fn play_question() {
        if let Some(sound) = NSSound::soundNamed(&NSString::from_str("Ping")) {
            // copy-exception: a system sound's name
            sound.play();
        }
    }
}

#[cfg(windows)]
#[path = "tray_windows.rs"]
mod menu_bar;

#[cfg(not(any(target_os = "macos", windows)))]
mod menu_bar {
    pub fn listen(_: std::sync::mpsc::Sender<deep_app::open::Door>) {}
    pub fn set_dock_icon() {}
    pub fn show_title(_: &deep_app::MenuBar) {}
    pub fn show_menu(_: &[String]) {}
    pub fn app_active() -> bool {
        false
    }
    pub fn play_question() {}
    pub fn windows_menu(_: &str) {}
}
