use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;
use std::sync::Arc;

use deep_canvas::canon::sha256_hex;
use deep_canvas::registry::Sealed;
use deep_canvas_input::pads::WEB_BUTTONS;
use deep_canvas_marks::modules::clean;
use deep_images::Store;
use deep_logic::shell::run::{Input, Inputs, Plants, Run, Shown};
use deep_logic::shell::Shell;
use deep_play::shell::{stamped, Painter, Picture};
use serde_json::{json, Map, Value};

use crate::draw::{straight_over, Draw, Frame, Maps};
use crate::play::{CopyFrame, Played};

pub const HZ: f64 = 60.0;
const ROW: [&str; 8] = [
    "screen",
    "level",
    "paused",
    "unlocked",
    "done",
    "focus",
    "layers",
    "focus_stack",
];

pub type Stage = (Played, Draw);
type Stored = dyn Fn(&str) -> Option<Vec<u8>>;
type Record = (usize, i64, String, Value);

struct Row {
    shown: Rc<Value>,
    level_step: Value,
    hash: Value,
}

struct Pictured {
    under: Vec<Value>,
    doc: Value,
    veil: f64,
    rgba: Vec<u8>,
}

#[derive(Default)]
struct Opened {
    profile: Option<Value>,
    records: Vec<Record>,
}

#[derive(Default)]
struct Offered {
    records: usize,
    profiles: usize,
}

pub struct Game {
    run: Option<Run<'static>>,
    painter: Painter<'static, Arc<Store>>,
    stages: Vec<Stage>,
    keys: BTreeSet<String>,
    held: BTreeMap<u32, Vec<bool>>,
    opened: Opened,
    offered: Offered,
    inputs: Inputs,
    last_entered: i64,
    rows: Vec<Row>,
    plays: u128,
    pictured: Option<Pictured>,
}

fn said(refusal: Value) -> String {
    let words = ["message", "what"].iter().find_map(|k| refusal[k].as_str());
    words.map_or_else(|| refusal.to_string(), str::to_string)
}

impl Game {
    pub fn of(
        sealed: &'static Sealed,
        doc: &Value,
        size: [f64; 2],
        store: &Arc<Store>,
        plants: Plants,
        stage: &dyn Fn(&Value) -> Result<Stage, String>,
    ) -> Result<Option<Game>, String> {
        let items = doc["items"].as_object().into_iter().flatten();
        if !items.into_iter().any(|(_, i)| i["kind"] == "shell@1") {
            return Ok(None);
        }
        let held = store.clone();
        let read = move |sha: &str| held.read(&deep_images::hash_of(sha)?).ok();
        let document = |sha: &str| serde_json::from_slice(&read(sha)?).ok();
        let shell = Shell::of(doc, &document).map_err(said)?;
        // fixed: the one shell the page's bundle holds, made once as it loads
        let shell: &'static Shell = Box::leak(Box::new(shell));
        // fixed: that shell's reader of the bundle's files
        let stored: &'static Stored = Box::leak(Box::new(read));
        // fixed: that shell's screens
        let screens = Box::leak(Box::new(Painter::new(sealed, clean(), store.clone())));
        let stages = shell
            .levels
            .iter()
            .map(|l| stage(&stamped(&l.doc).map_err(said)?));
        let mut run = Run::new(shell, stored, screens, plants, size);
        run.live = true;
        let mut game = Game {
            keys: run.keys_read(),
            run: Some(run),
            painter: Painter::new(sealed, clean(), store.clone()),
            stages: stages.collect::<Result<_, _>>()?,
            held: BTreeMap::new(),
            opened: Opened::default(),
            offered: Offered::default(),
            inputs: Inputs::new(),
            last_entered: -1,
            rows: Vec::new(),
            plays: 0,
            pictured: None,
        };
        game.start_over();
        Ok(Some(game))
    }

    fn run(&self) -> &Run<'static> {
        self.run.as_ref().expect("a game keeps its run")
    }

    fn run_mut(&mut self) -> &mut Run<'static> {
        self.run.as_mut().expect("a game keeps its run")
    }

    fn start_over(&mut self) {
        let mut run = self.run.take().expect("a game keeps its run").again();
        let profile = self.opened.profile.as_ref();
        run.keeper.start_from(run.shell, &mut run.state, profile);
        run.records.clone_from(&self.opened.records);
        self.run = Some(run);
        self.last_entered = -1;
        self.rows.clear();
        self.plays += 1;
    }

    fn play_afresh(&mut self) {
        self.inputs.clear();
        self.offered = Offered {
            records: self.opened.records.len(),
            profiles: 0,
        };
        self.start_over();
    }

    pub fn stages(&self) -> &[Stage] {
        &self.stages
    }

    pub fn last_step(&self) -> i64 {
        (self.run().step - 1).max(0)
    }

    pub fn play_to(&mut self, seconds: f64) -> Result<(), String> {
        let steps = (seconds * HZ + 1e-6).floor() as i64;
        if steps < self.run().step {
            self.start_over();
        }
        while self.run().step < steps {
            let input = self.inputs.get(&self.run().step).cloned();
            self.run_mut().tick(input.as_ref()).map_err(said)?;
            self.keep_row();
        }
        Ok(())
    }

    fn keep_row(&mut self) {
        let Some(mut row) = self.run_mut().rows.pop() else {
            return;
        };
        let shown: Map<String, Value> =
            ROW.iter().map(|k| (k.to_string(), row[k].take())).collect();
        let shown = Value::Object(shown);
        let same = self.rows.last().filter(|r| *r.shown == shown);
        self.rows.push(Row {
            shown: same.map_or_else(|| Rc::new(shown), |r| r.shown.clone()),
            level_step: row["level_step"].take(),
            hash: row["hash"].take(),
        });
    }

    fn enter(&mut self, input: Input) {
        let next = self.run().step;
        let at = if self.last_entered >= next {
            self.last_entered + 1
        } else {
            self.inputs.split_off(&next);
            let run = self.run();
            self.offered = Offered {
                records: self.offered.records.min(run.records.len()),
                profiles: self.offered.profiles.min(run.keeper.written.len()),
            };
            next
        };
        self.inputs.insert(at, input);
        self.last_entered = at;
    }

    pub fn key(&mut self, code: &str) -> bool {
        let tabs = matches!(code, "Tab" | "Shift+Tab");
        let back = code == "Shift+Tab";
        if !self.keys.contains(code) || tabs && self.run_mut().focus_rests_at_the_end(back) {
            return false;
        }
        self.enter(Input::Key(code.into()));
        true
    }

    pub fn pad(&mut self, slot: u32, buttons: &[f64]) {
        let now: Vec<bool> = buttons.iter().map(|v| *v >= 0.5).collect();
        let was = self.held.insert(slot, now.clone()).unwrap_or_default();
        for (i, name) in WEB_BUTTONS.iter().enumerate() {
            let held = |of: &[bool]| of.get(i) == Some(&true);
            if held(&now) && !held(&was) {
                self.enter(Input::Pad(name.to_string()));
            }
        }
    }

    pub fn pad_gone(&mut self, slot: u32) {
        self.held.remove(&slot);
    }

    pub fn touch(&mut self, from: [f64; 2], to: [f64; 2], dragged: bool) {
        self.enter(match dragged {
            true => Input::Drag(vec![from, to]),
            false => Input::Tap(from),
        });
    }

    pub fn saves(&self, piece: &str) -> Value {
        let levels = &self.run().shell.levels;
        let takes = levels
            .iter()
            .any(|l| crate::play::declares(&l.doc, "carry_in"));
        json!({"piece": piece, "slots": 0, "gives": false, "takes": takes, "profile": true, "shell": true})
    }

    pub fn records_due(&mut self) -> Vec<Value> {
        let from = self.offered.records;
        let records = &self.run().records;
        let due = records.iter().enumerate().skip(from);
        let due = due.map(|(at, (_, step, hash, r))| json!({"at": at, "step": step, "hash": hash, "layout": r["from"]["layout"]})).collect();
        self.offered.records = from.max(records.len());
        due
    }

    pub fn record(&self, at: usize) -> Option<Vec<u8>> {
        Some(self.run().records.get(at)?.3.to_string().into_bytes())
    }

    pub fn profiles_due(&mut self) -> Vec<Value> {
        let from = self.offered.profiles;
        let written = &self.run().keeper.written;
        let due = written.iter().enumerate().skip(from);
        let due = due.map(|(at, p)| json!({"at": at, "step": p["step"], "hash": sha256_hex(p["record"].to_string().as_bytes())})).collect();
        self.offered.profiles = from.max(written.len());
        due
    }

    pub fn profile(&self, at: usize) -> Option<Vec<u8>> {
        let written = self.run().keeper.written.get(at)?;
        Some(written["record"].to_string().into_bytes())
    }

    pub fn open_profile(&mut self, name: &str, bytes: &[u8]) -> Result<Value, Value> {
        let damaged = || json!({"code": "profile_damaged", "record": name});
        if sha256_hex(bytes) != name {
            return Err(damaged());
        }
        let record: Value = serde_json::from_slice(bytes).map_err(|_| damaged())?;
        let run = self.run();
        if let Some(array) = run.keeper.differs(run.shell, &run.state, &record) {
            return Err(json!({"code": "profile_refused", "record": name,
                "what": format!("its {array} isn't shaped as this game's")}));
        }
        self.opened.profile = Some(record);
        self.play_afresh();
        Ok(json!({"profile": name}))
    }

    pub fn open_record(&mut self, name: &str, bytes: &[u8]) -> Result<Value, Value> {
        let refused = |what: &str| json!({"code": "carry_refused", "record": name, "differs": [{"what": what}]});
        if sha256_hex(bytes) != name {
            return Err(refused("hash"));
        }
        let record: Value = serde_json::from_slice(bytes).map_err(|_| refused("record"))?;
        let step = record["step"].as_i64().unwrap_or(0);
        self.opened.records.push((0, step, name.into(), record));
        self.play_afresh();
        Ok(json!({"record": name}))
    }

    pub fn start_fresh(&mut self) {
        self.opened = Opened::default();
        self.play_afresh();
    }

    pub fn probe(&self, from: i64, to: i64) -> Value {
        let run = self.run();
        let steps = from.max(0)..to.min(self.rows.len() as i64);
        let rows = steps.map(|k| {
            let r = &self.rows[k as usize];
            let mut row = (*r.shown).clone();
            row["step"] = json!(k);
            row["level_step"] = r.level_step.clone();
            row["hash"] = r.hash.clone();
            row
        });
        let inputs = self.inputs.iter().map(|(step, input)| {
            let mut row = input.json();
            row["step"] = json!(step);
            row
        });
        let arrays: BTreeMap<&str, Value> = run.arrays().into_iter().collect();
        json!({"size": run.size, "steps": rows.collect::<Vec<_>>(), "inputs": inputs.collect::<Vec<_>>(),
               "track": run.track, "arrays": arrays, "entered": run.entered, "carry": run.carry,
               "refusals": run.refusals})
    }

    pub fn frame(&mut self, maps: &Maps) -> Option<Frame> {
        let run = self.run.as_mut()?;
        let size = run.size;
        let (shown, veil) = run.view()?;
        let index = match shown {
            Shown::Level(index) => index,
            Shown::Screens(under, doc) => {
                let kept = self.pictured.as_ref();
                let same = |p: &&Pictured| p.veil == veil && p.doc == doc && p.under == under;
                if let Some(p) = kept.filter(same) {
                    return Some(Frame::Pixels(p.rgba.clone()));
                }
                let Picture { rgba, .. } = self.painter.picture(&under, &doc, size, veil)?;
                self.pictured = Some(Pictured {
                    under,
                    doc,
                    veil,
                    rgba: rgba.clone(),
                });
                return Some(Frame::Pixels(rgba));
            }
        };
        let (played, draw) = &mut self.stages[index];
        let level = run.level.as_ref().filter(|l| l.index == index);
        if let Some(level) = level {
            let copy = CopyFrame {
                game: self.plays.to_le_bytes(),
                t: level.shown_at(),
                rollbacks: run.entered.len(),
            };
            played.frame_copy(copy, &|| Some(level.drawn()));
        }
        let mut frame = draw.frame(played, size.map(|v| v as u32), maps, None);
        let over = match &mut frame {
            Frame::Pixels(rgba) => rgba,
            #[cfg(feature = "full")]
            Frame::Scene(.., over) => Arc::make_mut(over),
        };
        if level.is_some() && run.device == Some("touch") {
            let ink = played.look.light.get("ink").copied().unwrap_or([0; 3]);
            pause_button(
                over,
                size[0] as usize,
                run.pause_button(),
                played.ground,
                ink,
            );
        }
        if veil > 0.0 {
            let [r, g, b] = played.ground;
            let veil = [r, g, b, (veil * 255.0).round() as u8].repeat(over.len() / 4);
            straight_over(over, &veil);
        }
        Some(frame)
    }
}

fn pause_button(
    rgba: &mut [u8],
    width: usize,
    [x, y, w, h]: [f64; 4],
    ground: [u8; 3],
    ink: [u8; 3],
) {
    let mut fill = |at: [f64; 4], [r, g, b]: [u8; 3]| {
        let [x, y, w, h] = at.map(|v| v.round().max(0.0) as usize);
        for row in rgba.chunks_mut(width * 4).skip(y).take(h) {
            for p in row.as_chunks_mut::<4>().0.iter_mut().skip(x).take(w) {
                *p = [r, g, b, 255];
            }
        }
    };
    fill([x, y, w, h], ground);
    for bar in [0.3, 0.58] {
        fill([x + w * bar, y + h * 0.28, w * 0.12, h * 0.44], ink);
    }
}
