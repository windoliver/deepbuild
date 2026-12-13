use std::collections::BTreeMap;
use std::io::Write;
use std::sync::Arc;
use std::time::Duration;

use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    application, bounds, div, gpu_ledger, layer_colorspace, point, presentation, px, rgb, size,
    white, App, AsyncApp, Context, Offscreen, TitlebarOptions, Window, WindowBounds, WindowHandle,
    WindowOptions,
};

const STILL_VSYNCS: u32 = 150;
const QUIET_VSYNCS: u32 = 24;
const FIRST_FRAME_VSYNCS: u32 = 1200;
const STEP_VSYNCS: u32 = 360;

#[derive(Clone, Copy, PartialEq)]
enum Run {
    Paths,
    Still,
}

struct Still;

impl Render for Still {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .bg(rgb(0xF2F2F0))
            .child(div().size(px(48.)).bg(rgb(0x2050D0)))
    }
}

#[derive(Clone, Default, PartialEq)]
struct Counts {
    submitted: BTreeMap<String, u64>,
    committed: u64,
    completed: u64,
    gpu_ns: u64,
}

fn counts() -> Counts {
    let ledger = gpu_ledger::read();
    Counts {
        submitted: gpu_ledger::submitted()
            .into_iter()
            .map(|(name, count)| (name.to_string(), u64::from(count)))
            .collect(),
        committed: ledger.committed,
        completed: ledger.completed,
        gpu_ns: ledger.gpu_ns,
    }
}

impl Counts {
    fn since(&self, before: &Counts) -> Counts {
        Counts {
            submitted: self
                .submitted
                .iter()
                .map(|(name, n)| {
                    let was = before.submitted.get(name).copied().unwrap_or(0);
                    (name.clone(), n.saturating_sub(was))
                })
                .filter(|(_, rose)| *rose > 0)
                .collect(),
            committed: self.committed.saturating_sub(before.committed),
            completed: self.completed.saturating_sub(before.completed),
            gpu_ns: self.gpu_ns.saturating_sub(before.gpu_ns),
        }
    }

    fn total(&self) -> u64 {
        self.submitted.values().sum()
    }

    fn of(&self, name: &str) -> u64 {
        self.submitted.get(name).copied().unwrap_or(0)
    }

    fn listed(&self) -> String {
        let named: Vec<String> = self
            .submitted
            .iter()
            .map(|(name, n)| format!("{name} {n}"))
            .collect();
        if named.is_empty() {
            "nothing".into()
        } else {
            named.join(", ")
        }
    }
}

struct Step {
    name: &'static str,
    moved: Counts,
}

struct Live<'a> {
    cx: &'a mut AsyncApp,
    handle: WindowHandle<Still>,
    vsync: Duration,
}

impl Live<'_> {
    async fn vsyncs(&mut self, n: u32) {
        self.cx.background_executor().timer(self.vsync * n).await;
    }

    async fn step(
        &mut self,
        name: &'static str,
        before: Counts,
        vsyncs: u32,
        act: impl FnOnce(&mut Window, &mut App),
    ) -> Step {
        self.cx
            .update_window(self.handle, |_, window, cx| act(window, cx))
            .expect("the window is open");
        let mut last = counts();
        let mut quiet = 0;
        for _ in 0..vsyncs {
            self.vsyncs(1).await;
            let now = counts();
            quiet = if now == last { quiet + 1 } else { 0 };
            last = now;
            let settled = quiet >= QUIET_VSYNCS && last.completed >= last.committed;
            if settled && last.since(&before).of(name) > 0 {
                break;
            }
        }
        let moved = last.since(&before);
        println!(
            "step {name}: submitted {}; the ledger committed {}, completed {}, gpu_ns {}",
            moved.listed(),
            moved.committed,
            moved.completed,
            moved.gpu_ns
        );
        Step { name, moved }
    }

    async fn next(
        &mut self,
        name: &'static str,
        act: impl FnOnce(&mut Window, &mut App),
    ) -> Step {
        self.step(name, counts(), STEP_VSYNCS, act).await
    }

    fn visible(&mut self) -> bool {
        self.cx
            .update_window(self.handle, |_, window, _| window.is_visible())
            .unwrap_or(false)
    }
}

fn judged(steps: &[Step]) -> Vec<String> {
    let mut failures = Vec::new();
    for Step { name, moved } in steps {
        if moved.of(name) == 0 {
            failures.push(format!(
                "FAIL missing {name}: the {name} step committed no {name} submission, only {}",
                moved.listed()
            ));
        }
        if moved.committed != moved.total() {
            let names: Vec<&str> = moved.submitted.keys().map(String::as_str).collect();
            failures.push(format!(
                "FAIL uncounted {}: the {name} step submitted {} and the ledger committed {}",
                names.join(", "),
                moved.listed(),
                moved.committed
            ));
        }
        if moved.completed != moved.total() {
            failures.push(format!(
                "FAIL uncompleted: the {name} step submitted {} and the ledger completed {}",
                moved.listed(),
                moved.completed
            ));
        }
    }
    failures
}

async fn paths(live: &mut Live<'_>) -> Vec<Step> {
    let mut steps = vec![
        live.next("copy", |window, _| window.refresh()).await,
        live.next("present_again", |window, _| window.request_present())
            .await,
        live.next("read_back", |window, _| {
            layer_colorspace::read_next_frame();
            window.refresh();
        })
        .await,
        live.next("present", |window, _| {
            presentation::set_hook(Some(Arc::new(|_, _| {})));
            window.refresh();
        })
        .await,
    ];
    presentation::set_hook(None);
    let mut kept = None;
    steps.push(
        live.next("offscreen_read", |window, _| {
            let mut offscreen = Offscreen::new([64, 64]).expect("an offscreen Metal device");
            offscreen.render(
                window.scene(),
                window.scale_factor(),
                &window.text.atlas,
                white(),
            );
            offscreen.read();
            kept = Some(offscreen);
        })
        .await,
    );
    drop(kept);
    steps
}

async fn moving(live: &mut Live<'_>) -> Vec<Step> {
    vec![
        live.next("copy", |window, _| window.refresh()).await,
        live.next("present_again", |window, _| window.request_present())
            .await,
    ]
}

async fn still(live: &mut Live<'_>) -> Vec<String> {
    let before = counts();
    live.vsyncs(STILL_VSYNCS).await;
    let held = counts().since(&before);
    let ms = live.vsync.as_secs_f64() * 1e3;
    println!(
        "still for {STILL_VSYNCS} vsyncs of {ms:.2} ms: submitted {}; \
         the ledger committed {}, gpu_ns {}",
        held.listed(),
        held.committed,
        held.gpu_ns
    );
    if held.committed == 0 && held.gpu_ns == 0 && held.total() == 0 {
        return Vec::new();
    }
    vec![format!(
        "FAIL still: over {STILL_VSYNCS} still vsyncs the window submitted {}, \
         the ledger committed {} and counted {} ns of GPU time",
        held.listed(),
        held.committed,
        held.gpu_ns
    )]
}

fn inconclusive(why: &str) -> (i32, Vec<String>) {
    (2, vec![format!("INCONCLUSIVE: {why}")])
}

async fn drive(run: Run, cx: &mut AsyncApp, handle: WindowHandle<Still>) -> (i32, Vec<String>) {
    let vsync = cx
        .update_window(handle, |_, window, cx| window.refresh_interval(cx))
        .ok()
        .flatten();
    let Some(vsync) = vsync else {
        return inconclusive("the display gives no refresh interval; the test runs on macOS");
    };
    let mut live = Live { cx, handle, vsync };
    let first = live
        .step("frame", Counts::default(), FIRST_FRAME_VSYNCS, |_, _| {})
        .await;
    if first.moved.of("frame") == 0 {
        return inconclusive("the window drew no frame, as on a locked screen");
    }
    let mut steps = vec![first];
    steps.extend(match run {
        Run::Paths => paths(&mut live).await,
        Run::Still => moving(&mut live).await,
    });
    let mut failures = judged(&steps);
    let missing = failures.iter().any(|f| f.starts_with("FAIL missing"));
    if missing && !live.visible() {
        return inconclusive("the window was hidden, so a step drew or presented nothing");
    }
    if run == Run::Still {
        failures.extend(still(&mut live).await);
    }
    if failures.is_empty() {
        (0, vec!["PASS".into()])
    } else {
        (1, failures)
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let chosen = match args.first().map(String::as_str) {
        Some("paths") => Run::Paths,
        Some("still") => Run::Still,
        _ => {
            println!("INCONCLUSIVE: name a run, paths or still, with --plant-main-only or not");
            std::process::exit(2);
        }
    };
    if args.iter().any(|arg| arg == "--plant-main-only") {
        gpu_ledger::plant_main_only();
    }
    application().run(move |cx| {
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds(
                point(px(160.), px(160.)),
                size(px(480.), px(320.)),
            ))),
            titlebar: Some(TitlebarOptions {
                title: Some("#3626 ledger".into()),
                ..Default::default()
            }),
            ..WindowOptions::default()
        };
        let handle = cx
            .open_window(options, |_, cx| cx.new(|_| Still))
            .expect("a window");
        cx.spawn(async move |cx| {
            let (code, said) = drive(chosen, cx, handle).await;
            let mut out = std::io::stdout().lock();
            for line in said {
                let _ = writeln!(out, "{line}");
            }
            let _ = out.flush();
            std::process::exit(code);
        })
        .detach();
    });
}
