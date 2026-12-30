//! Issue #851: a game shell played in the replica (Check input: shell journeys). `{"call": "play", "document": <a
//! shell document>, "documents": {sha256 → document}, "assets": {sha256 → base64}, "shell": {journey, device, size}}`
//! plays one journey of the shell headless on the replica's virtual clock (`deep_logic::shell`), with each screen's
//! document evaluated and drawn here by the canvas's own 2D raster: its items' boxes in the view's pixels,
//! letterboxed into the size, and its frames kept at `<out>/frames/<sha256>.png`, and a scene change's frames as one
//! animated PNG. Frames show what happened; they decide nothing.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_canvas::registry::{BuildSet, Registry, Sealed};
use deep_canvas_marks::look::Look;
use deep_canvas_marks::scene::Rgb;
use deep_logic::shell::run::{plants_of, Posed, Screens};
use deep_play::shell::{Painter, Picture};
use serde_json::{json, Value};

use super::{play::Stored, sha256, Plant};

pub(super) struct Canvas {
    painter: Painter<'static, PathBuf>,
    frames: PathBuf,
}

fn input_module() -> &'static Sealed {
    static SEALED: OnceLock<Sealed> = OnceLock::new();
    SEALED.get_or_init(|| {
        Registry::new(BuildSet::Full)
            .with(deep_canvas_input::module::module())
            .seal()
            .expect("the input module seals alone")
    })
}

impl Canvas {
    pub(super) fn in_look(out: &Path, evidence: PathBuf, look: Look) -> Canvas {
        Canvas {
            painter: Painter::new(input_module(), look, evidence),
            frames: out.join("frames"),
        }
    }

    fn keep(&self, png: &[u8]) -> Option<String> {
        let sha = sha256(png);
        std::fs::create_dir_all(&self.frames).ok()?;
        std::fs::write(self.frames.join(format!("{sha}.png")), png).ok()?;
        Some(sha)
    }
}

impl Screens for Canvas {
    fn boxes(&mut self, doc: &Value, size: [f64; 2]) -> Result<BTreeMap<String, [f64; 4]>, Value> {
        self.painter.boxes(doc, size)
    }

    fn frame(&mut self, under: &[Value], doc: &Value, size: [f64; 2], veil: f64) -> Option<String> {
        let Picture { rgba, size: [w, h] } = self.painter.picture(under, doc, size, veil)?;
        let image = image::RgbaImage::from_raw(u32::from(w), u32::from(h), rgba)?;
        let mut png = Vec::new();
        image
            .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
            .ok()?;
        self.keep(&png)
    }

    fn texts(&mut self, doc: &Value, size: [f64; 2]) -> Result<BTreeMap<String, String>, Value> {
        self.painter.texts(doc, size)
    }

    fn colors(
        &mut self,
        doc: &Value,
        size: [f64; 2],
    ) -> Result<(Rgb, BTreeMap<String, Rgb>), Value> {
        self.painter.colors(doc, size)
    }

    fn recording(&mut self, frames: &[String]) -> Option<String> {
        if frames.is_empty() {
            return None;
        }
        let paths: Vec<PathBuf> = frames
            .iter()
            .map(|f| self.frames.join(format!("{f}.png")))
            .collect();
        let apng = super::animated_png::animated_png(&paths, 60).ok()?;
        self.keep(&apng)
    }

    fn replay(&mut self, level: &Value) -> Result<(), Value> {
        self.painter.replay(level)
    }

    fn posed(&mut self, t: i64, paths: &[String]) -> Posed {
        self.painter.posed(t, paths)
    }
}

/// The play: the shell document, its documents and programs, the journey, and the planted shell when one is chosen.
pub fn run(call: &Value, plant: Option<Plant>, out: &Path) -> Result<Value, Value> {
    let document = call.get("document").ok_or_else(
        || json!({"ok": false, "code": "bad_input", "what": "a shell's play takes its document"}),
    )?;
    if call.pointer("/shell/of").is_some() {
        let plant = plant.filter(|p| *p == Plant::DailyRereadsDay);
        return replay(document, call, plant, out);
    }
    let mut call = call.clone();
    if let Some(store) = call.pointer("/shell/store").and_then(Value::as_str) {
        let name = sha256(store.as_bytes());
        let dir = out.join("profiles").join(name);
        std::fs::create_dir_all(&dir).map_err(
            |e| json!({"ok": false, "code": "blocked", "what": format!("{}: {e}", dir.display())}),
        )?;
        call["saves_dir"] = json!(dir);
    }
    let call = &call;
    let assets = Stored::new(call, Value::Null);
    let stored = |sha: &str| assets.get(sha);
    let evidence = assets.evidence.clone();
    let mut canvas = Canvas::in_look(
        out,
        evidence.unwrap_or_else(|| out.join("evidence")),
        deep_canvas_marks::modules::clean(),
    );
    let name = match plant {
        Some(Plant::ShellPauseRunsClock) => Some("pause-runs-level-clock"),
        Some(Plant::ShellFocusStaysDisabled) => Some("focus-stays-on-disabled"),
        Some(Plant::ShellPromptsKeepKeys) => Some("prompts-keep-key-glyphs"),
        Some(Plant::ShellDoneOnEnter) => Some("done-on-enter"),
        Some(Plant::ShellDoneInSave) => Some("done-in-save"),
        Some(Plant::ShellSettingInReadRegion) => Some("setting-through-reads"),
        Some(Plant::ShellFocusResetsOnBack) => Some("focus-resets-on-back"),
        Some(Plant::ShellFocusEscapesModal) => Some("focus-escapes-modal"),
        Some(Plant::ShellControlsByKeyOrder) => Some("controls-by-key-order"),
        Some(Plant::ShellReplayStepsLevel) => Some("replay-steps-level"),
        Some(Plant::ShellReplayKeysReachLevel) => Some("replay-keys-reach-level"),
        Some(Plant::ShellReplayIgnoresSkip) => Some("replay-ignores-skip"),
        Some(Plant::ShellReplayDrawsHeldState) => Some("replay-draws-held-state"),
        Some(Plant::ShellReplayFramedAtHeldStep) => Some("replay-framed-at-held-step"),
        Some(Plant::ActionsAsWritten) => Some("actions-as-written"),
        Some(Plant::DailyAddsOffset) => Some("daily-adds-offset"),
        Some(Plant::DailyKeepsBetterRun) => Some("daily-keeps-better-run"),
        Some(Plant::DailyBackResetsStreak) => Some("daily-back-resets-streak"),
        Some(Plant::DailyOutsideProfile) => Some("daily-outside-profile"),
        _ => None,
    };
    // A screen's or a level's document by hash: the call's own, or one the evidence store holds.
    let docs =
        |sha: &str| -> Option<Value> { stored(sha).and_then(|b| serde_json::from_slice(&b).ok()) };
    deep_logic::shell::run::play(document, &stored, &docs, call, &mut canvas, plants_of(name))
}

fn replay(
    document: &Value,
    call: &Value,
    plant: Option<Plant>,
    out: &Path,
) -> Result<Value, Value> {
    let spec = &call["shell"];
    let i = spec["of"].as_u64().unwrap_or(0) as usize;
    let levels = document
        .get("items")
        .and_then(Value::as_object)
        .and_then(|items| items.values().find(|it| it["kind"] == "shell@1"))
        .and_then(|it| it.pointer("/params/levels"))
        .and_then(Value::as_array);
    let mut level = levels
        .and_then(|l| l.get(i))
        .map(|l| l["doc"].clone())
        .unwrap_or(Value::Null);
    if let Some(h) = level.as_str().map(str::to_string) {
        let bytes = call
            .pointer(&format!("/documents/{h}"))
            .cloned()
            .or_else(|| {
                let b = call.pointer(&format!("/assets/{h}"))?.as_str()?;
                serde_json::from_slice(&B64.decode(b).ok()?).ok()
            });
        level = bytes.unwrap_or(Value::Null);
    }
    if !level.is_object() {
        return Err(
            json!({"ok": false, "code": "bad_input", "what": format!("the shell has no level {i} to replay")}),
        );
    }
    let alone = json!({"call": "play", "document": level, "assets": call.get("assets"), "seed": call.get("seed"),
                       "track": call.get("track"), "clock": call.get("clock"), "span": {"steps": spec["steps"]}, "values": spec["values"]});
    let reply = super::play::run(&alone, plant, out).map_err(|f| {
        let mut e = f.0;
        e.insert("ok".into(), json!(false));
        Value::Object(e)
    })?;
    Ok(
        json!({"ok": true, "shell": {"journey": "replay", "level": i, "values": reply["values"], "final": reply["final"],
                                     "steps": reply["steps"], "entries": reply["entries"]}}),
    )
}
