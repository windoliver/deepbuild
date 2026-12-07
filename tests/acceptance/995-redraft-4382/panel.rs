use std::cell::RefCell;
use std::path::{Path, PathBuf};

use deep_app::show::{CanvasPanel, Presented};
use deep_shell::ui::{
    px, size, AnyWindowHandle, AppContext as _, Bounds, Entity, HeadlessAppContext, Point, WindowBounds,
    WindowOptions,
};
use serde_json::json;
use sha2::{Digest, Sha256};

const REVISIONS: u32 = 1_000;
const FIRST: u32 = 10;
const BUDGET_BYTES: u64 = 20_000_000;
const SIDE: u32 = 512;
const PICTURE_BYTES: u64 = 1_000_000;
const BLOCK: u32 = 128;
const REDRAWN: [f32; 4] = [0., 0., 512., 512.];
const OTHER: [f32; 4] = [512., 0., 512., 512.];
const WINDOW: (f32, f32) = (1024., 640.);
const OTHER_PICTURE: u32 = 1_010;
const TOLERANCE: i32 = 6;

fn color(n: u32) -> [u8; 3] {
    [
        (n * 97 % 256) as u8,
        (n / 4 % 256) as u8,
        (n * 31 % 256) as u8,
    ]
}

fn near(a: [u8; 3], b: [u8; 3]) -> bool {
    (0..3).all(|i| (i32::from(a[i]) - i32::from(b[i])).abs() <= TOLERANCE)
}

fn png(n: u32) -> Result<Vec<u8>, String> {
    let mut state = 0x9E37_79B9_7F4A_7C15u64 ^ (u64::from(n) + 1).wrapping_mul(0xD1B5_4A32_D192_ED03);
    let mut pixels = Vec::with_capacity((SIDE * SIDE * 4) as usize);
    let middle = (SIDE - BLOCK) / 2..(SIDE + BLOCK) / 2;
    let [r, g, b] = color(n);
    for y in 0..SIDE {
        for x in 0..SIDE {
            if middle.contains(&x) && middle.contains(&y) {
                pixels.extend_from_slice(&[r, g, b, 255]);
            } else {
                state ^= state << 13;
                state ^= state >> 7;
                state ^= state << 17;
                let noise = state.to_le_bytes();
                pixels.extend_from_slice(&[noise[0], noise[1], noise[2], 255]);
            }
        }
    }
    let picture = image::RgbaImage::from_raw(SIDE, SIDE, pixels).expect("512 × 512 RGBA");
    let mut bytes = Vec::new();
    picture
        .write_to(
            &mut std::io::Cursor::new(&mut bytes),
            image::ImageFormat::Png,
        )
        .map_err(|e| format!("BLOCKED: picture {n} couldn't be encoded as a PNG ({e})"))?;
    if (bytes.len() as u64) < PICTURE_BYTES {
        return Err(format!(
            "BLOCKED: picture {n}'s PNG is {} bytes, under the issue's 1 MB",
            bytes.len()
        ));
    }
    Ok(bytes)
}

struct Evidence {
    dir: PathBuf,
}

impl Drop for Evidence {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

impl Evidence {
    fn new() -> Result<Evidence, String> {
        let dir = std::env::temp_dir().join(format!("da995-redraft-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("BLOCKED: no evidence store under the temp directory ({e})"))?;
        Ok(Evidence { dir })
    }

    fn file(&self, sha: &str) -> PathBuf {
        self.dir.join(&sha[..2]).join(&sha[2..])
    }

    fn store(&self, n: u32) -> Result<String, String> {
        let bytes = png(n)?;
        let sha: String = Sha256::digest(&bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        let file = self.file(&sha);
        let stored = std::fs::create_dir_all(file.parent().expect("a hash's directory"))
            .and_then(|()| std::fs::write(&file, &bytes));
        stored.map_err(|e| format!("BLOCKED: picture {n} couldn't be stored ({e})"))?;
        Ok(sha)
    }

    fn remove(&self, sha: &str) {
        let _ = std::fs::remove_file(self.file(sha));
    }
}

fn revision(doc: &str, rev: u32, rect: [f32; 4], sha: &str) -> Presented {
    Presented::from_json(&json!({
        "doc": doc,
        "rev": rev,
        "rect": rect,
        "layers": [{
            "layer": "figure",
            "owner": { "session": "session:01K9ACCEPTANCE0000000000995" },
            "band": "agent",
            "outline": false,
            "items": ["item:figure"],
            "picture": sha,
        }],
    }))
    .expect("a presented revision in the hub's shape")
}

#[cfg(target_os = "linux")]
fn memory() -> Result<u64, String> {
    let status = std::fs::read_to_string("/proc/self/status")
        .map_err(|e| format!("INCONCLUSIVE: /proc/self/status can't be read ({e})"))?;
    let kb = |key: &str| {
        (status.lines().find_map(|line| line.strip_prefix(key)))
            .and_then(|v| v.trim().trim_end_matches("kB").trim().parse::<u64>().ok())
    };
    match (kb("VmRSS:"), kb("VmSwap:")) {
        (Some(resident), Some(swapped)) => Ok((resident + swapped) * 1024),
        _ => Err("INCONCLUSIVE: /proc/self/status gives no VmRSS and VmSwap".to_owned()),
    }
}

#[cfg(target_os = "macos")]
fn memory() -> Result<u64, String> {
    #[repr(C)]
    #[derive(Default)]
    struct RusageInfoV0 {
        uuid: [u8; 16],
        user_time: u64,
        system_time: u64,
        pkg_idle_wkups: u64,
        interrupt_wkups: u64,
        pageins: u64,
        wired_size: u64,
        resident_size: u64,
        phys_footprint: u64,
        proc_start_abstime: u64,
        proc_exit_abstime: u64,
    }
    extern "C" {
        fn proc_pid_rusage(pid: i32, flavor: i32, buffer: *mut RusageInfoV0) -> i32;
    }
    let mut info = RusageInfoV0::default();
    let failed = unsafe { proc_pid_rusage(std::process::id() as i32, 0, &mut info) };
    if failed != 0 || info.phys_footprint == 0 {
        return Err("BLOCKED: proc_pid_rusage gave no physical footprint for this process".to_owned());
    }
    Ok(info.phys_footprint)
}

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
fn memory() -> Result<u64, String> {
    Err("INCONCLUSIVE: this platform's process memory isn't read; the reference machines are Macs".to_owned())
}

fn unavailable(what: &str) -> String {
    let word = if cfg!(target_os = "macos") {
        "BLOCKED"
    } else {
        "INCONCLUSIVE"
    };
    format!("{word}: {what}")
}

fn mb(bytes: u64) -> String {
    format!("{:.1} MB", bytes as f64 / 1e6)
}

struct Shown {
    cx: HeadlessAppContext,
    window: AnyWindowHandle,
    panel: Entity<CanvasPanel>,
}

impl Shown {
    fn open(evidence: &Path) -> Result<Shown, String> {
        let mut cx = deep_replica::headless_context();
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds {
                origin: Point::default(),
                size: size(px(WINDOW.0), px(WINDOW.1)),
            })),
            titlebar: None,
            focus: false,
            show: false,
            ..Default::default()
        };
        let evidence = evidence.to_owned();
        let made = RefCell::new(None);
        let window: AnyWindowHandle = cx
            .update(|cx| {
                cx.open_window(options, |_, cx| {
                    let panel = cx.new(|_| CanvasPanel::new(evidence));
                    *made.borrow_mut() = Some(panel.clone());
                    panel
                })
            })
            .map_err(|e| unavailable(&format!("no headless window opened ({e})")))?
            .into();
        let panel = made.into_inner().expect("the window was built");
        Ok(Shown { cx, window, panel })
    }

    fn present(&mut self, revision: Presented) {
        let panel = self.panel.clone();
        self.cx.update(|cx| {
            panel.update(cx, |panel, cx| panel.present(revision, cx));
            cx.refresh_windows();
        });
        self.cx.run_until_parked();
        self.cx.present_frame(self.window);
        self.cx.run_until_parked();
    }

    fn pixels(&mut self) -> Result<[[u8; 3]; 3], String> {
        let shot = (self.cx.capture_screenshot(self.window))
            .map_err(|e| unavailable(&format!("the window's pixels can't be read back ({e})")))?;
        let scale = shot.width() as f32 / WINDOW.0;
        let at = |x: f32, y: f32| {
            let (x, y) = ((x * scale) as u32, (y * scale) as u32);
            let p = shot.get_pixel(x.min(shot.width() - 1), y.min(shot.height() - 1)).0;
            [p[0], p[1], p[2]]
        };
        let middle = |r: [f32; 4]| at(r[0] + r[2] / 2., r[1] + r[3] / 2.);
        Ok([
            middle(REDRAWN),
            middle(OTHER),
            at(WINDOW.0 / 2., (REDRAWN[3] + WINDOW.1) / 2.),
        ])
    }
}

struct Reading {
    first: u64,
    last: u64,
    undrawn: Vec<String>,
    held: Vec<String>,
    unjudged: Option<String>,
}

fn run() -> Result<Reading, String> {
    let evidence = Evidence::new()?;
    let mut shown = Shown::open(&evidence.dir)?;
    let (mut undrawn, mut held) = (Vec::new(), Vec::new());

    let other = evidence.store(OTHER_PICTURE)?;
    shown.present(revision("doc:other", 1, OTHER, &other));

    let (mut first, mut newest, mut replaced) = (0, String::new(), String::new());
    for n in 1..=REVISIONS {
        let sha = evidence.store(n)?;
        shown.present(revision("doc:redrawn", n, REDRAWN, &sha));
        if n > 1 {
            evidence.remove(&newest);
        }
        replaced = std::mem::replace(&mut newest, sha);
        if n == FIRST {
            let [redrawn, _, _] = shown.pixels()?;
            if !near(redrawn, color(n)) {
                undrawn.push(format!(
                    "after revision {n}, the canvas panel drew {redrawn:?} at the middle of its panel, not revision \
                     {n}'s picture ({:?})",
                    color(n)
                ));
            }
            first = memory()?;
        }
    }
    let last = memory()?;

    let [redrawn, others, ground] = shown.pixels()?;
    if !near(redrawn, color(REVISIONS)) {
        let said = format!(
            "after revision {REVISIONS}, the canvas panel drew {redrawn:?} at the middle of its panel, not revision \
             {REVISIONS}'s picture ({:?})",
            color(REVISIONS)
        );
        undrawn.push(said.clone());
        held.push(said);
    }
    if !near(others, color(OTHER_PICTURE)) {
        held.push(format!(
            "after revision {REVISIONS} of one document, the canvas panel drew {others:?} at the middle of the other \
             document's panel, not its shown revision's picture ({:?}): it freed a picture a shown revision uses",
            color(OTHER_PICTURE)
        ));
    }

    shown.present(revision("doc:redrawn", REVISIONS + 1, REDRAWN, &newest));
    let [redrawn, others, _] = shown.pixels()?;
    if !near(redrawn, color(REVISIONS)) || !near(others, color(OTHER_PICTURE)) {
        held.push(format!(
            "after revision {} with revision {REVISIONS}'s picture again, the canvas panel drew {redrawn:?} and \
             {others:?} at the middles of its panels, not the shown pictures ({:?} and {:?}): it freed a picture a \
             shown revision uses",
            REVISIONS + 1,
            color(REVISIONS),
            color(OTHER_PICTURE)
        ));
    }

    let before = color(REVISIONS - 1);
    let grounds = [before, color(REVISIONS), color(OTHER_PICTURE)];
    let kept = evidence.file(&replaced).exists();
    let unjudged = (kept || grounds.iter().any(|c| near(ground, *c))).then(|| {
        format!(
            "BLOCKED: a held picture can't be told from none: the window's ground is {ground:?}, the pictures are \
             {grounds:?}, and revision {}'s file is {} the store",
            REVISIONS - 1,
            if kept { "still in" } else { "out of" }
        )
    });
    shown.present(revision(
        "doc:redrawn",
        REVISIONS + 2,
        REDRAWN,
        &replaced,
    ));
    let [redrawn, _, _] = shown.pixels()?;
    if unjudged.is_none() && near(redrawn, before) {
        held.push(format!(
            "the canvas panel still held revision {}'s picture after revision {REVISIONS} replaced it: with the \
             picture gone from the evidence store, a later revision naming it drew {redrawn:?}, its color \
             ({before:?}); only the shown pictures may be held",
            REVISIONS - 1
        ));
    }
    Ok(Reading {
        first,
        last,
        undrawn,
        held,
        unjudged,
    })
}

impl Reading {
    fn grew(&self) -> u64 {
        self.last.saturating_sub(self.first)
    }

    fn levels(&self) -> String {
        format!(
            "{} after revision {FIRST}, {} after revision {REVISIONS}",
            mb(self.first),
            mb(self.last)
        )
    }

    fn memory(&self) -> Result<(), String> {
        if self.grew() > BUDGET_BYTES {
            return Err(format!(
                "FAIL: the canvas panel held {} more after {REVISIONS} revisions than after the first {FIRST} ({}): \
                 past the issue's 20 MB, about {:.2} MB a revision, each with a new 1 MB picture",
                mb(self.grew()),
                self.levels(),
                self.grew() as f64 / 1e6 / f64::from(REVISIONS - FIRST)
            ));
        }
        match self.undrawn.as_slice() {
            [] => Ok(()),
            undrawn => Err(format!("FAIL: {}", undrawn.join("; "))),
        }
    }

    fn only_shown_held(&self) -> Result<(), String> {
        match (self.held.as_slice(), &self.unjudged) {
            ([], None) => Ok(()),
            ([], Some(unjudged)) => Err(unjudged.clone()),
            (held, _) => Err(format!("FAIL: {}", held.join("; "))),
        }
    }

    fn gpu(&self) -> Result<(), String> {
        if !cfg!(target_os = "macos") {
            return Err(format!(
                "INCONCLUSIVE: off macOS the GPU's textures needn't count in the process's memory, so the reading \
                 ({}) can't show them freed; the reference Macs judge this",
                self.levels()
            ));
        }
        if self.grew() > BUDGET_BYTES {
            return Err(format!(
                "FAIL: counting the GPU's textures, the canvas panel held {} more after {REVISIONS} revisions than \
                 after the first {FIRST} ({}): past the issue's 20 MB",
                mb(self.grew()),
                self.levels()
            ));
        }
        match self.undrawn.as_slice() {
            [] => Ok(()),
            undrawn => Err(format!("FAIL: {}", undrawn.join("; "))),
        }
    }
}

type Verdict = fn(&Reading) -> Result<(), String>;

const VERDICTS: [(&str, Verdict); 3] = [
    (
        "presenting_1000_revisions_each_with_a_new_1_mb_picture_leaves_memory_within_20_mb_of_its_level_after_the_first_10",
        Reading::memory,
    ),
    (
        "after_1000_revisions_the_panel_holds_only_the_pictures_a_shown_revision_uses",
        Reading::only_shown_held,
    ),
    (
        "the_pictures_no_shown_revision_uses_are_freed_from_the_gpu",
        Reading::gpu,
    ),
];

fn main() {
    let filters: Vec<String> = std::env::args()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .collect();
    let chosen: Vec<&(&str, Verdict)> = VERDICTS
        .iter()
        .filter(|(name, _)| filters.is_empty() || filters.iter().any(|f| name.contains(f.as_str())))
        .collect();
    println!("\nrunning {} tests", chosen.len());
    let reading = std::panic::catch_unwind(run).unwrap_or_else(|panic| {
        let said = (panic.downcast_ref::<String>().cloned())
            .or_else(|| panic.downcast_ref::<&str>().map(|s| (*s).to_owned()))
            .unwrap_or_default();
        Err(format!(
            "FAIL: presenting the revisions panicked: {said}"
        ))
    });
    if let Ok(reading) = &reading {
        println!(
            "the canvas panel's process held {}: {} more",
            reading.levels(),
            mb(reading.grew())
        );
    }
    let (mut passed, mut failed) = (0, 0);
    for (name, verdict) in chosen {
        let said = match &reading {
            Ok(reading) => verdict(reading),
            Err(why) => Err(why.clone()),
        };
        match said {
            Ok(()) => {
                println!("test {name} ... ok");
                passed += 1;
            }
            Err(why) => {
                println!("test {name} ... FAILED\n\n---- {name} ----\n{why}\n");
                failed += 1;
            }
        }
    }
    let word = if failed == 0 { "ok" } else { "FAILED" };
    println!("\ntest result: {word}. {passed} passed; {failed} failed\n");
    std::process::exit(i32::from(failed > 0));
}
