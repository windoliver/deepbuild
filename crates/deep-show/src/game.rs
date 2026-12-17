use std::cell::RefCell;
use std::collections::BTreeMap;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use deep_canvas::document::canonical_in;
use deep_canvas::kinds::Registry;
use deep_canvas_input::pads::WEB_BUTTONS;
use deep_canvas_scene3d::light::material_maps;
use deep_effects_render::scene::Staged;
use deep_images::Store;
use deep_logic::shell::run::{plants_of, Input};
use deep_play::shell::clean_look;
use deep_player::draw::{straight_over, Draw, Frame, Maps};
use deep_player::play::Played;
use deep_player::shell::{Game, Stage, HZ};
use serde_json::{json, Map, Value};

use crate::evidence;
use crate::hub::Hub;
use crate::scene3d::Frame3d;
use crate::snapshot::Unfit;
use crate::Startup;

type Why = String;

struct Host<'a> {
    hub: Hub<'a>,
    game: Game,
    maps: Maps,
    size: [u32; 2],
    saves: Option<PathBuf>,
    records: Vec<Value>,
    profiles: Vec<Value>,
    keeps_rows: bool,
    shown: Vec<u8>,
}

pub(crate) fn layer_game(
    root: &Path,
    layer: &Value,
    doc: &Value,
    kinds: &Registry,
) -> Option<Value> {
    let mut items = layer["items"].as_object()?.values();
    items.find(|item| item["kind"] == "shell@1")?;
    let canonical = canonical_in(doc, kinds).ok()?;
    let document = evidence::put(root, canonical.bytes.as_bytes()).ok()?;
    let saves = root.parent()?.join("saves").join(doc["id"].as_str()?);
    Some(json!({"document": document, "core": std::env::current_exe().ok()?, "saves": saves}))
}

pub(crate) fn serve(startup: &'static Startup) {
    let lines = io::stdin().lock().lines().map_while(Result::ok);
    let mut asked = lines.filter_map(|line| serde_json::from_str::<Value>(&line).ok());
    let mut out = io::stdout().lock();
    let Some(open) = asked.next() else {
        return;
    };
    let world = Map::from_iter([
        ("evidence".to_string(), open["evidence"].clone()),
        ("calls".to_string(), json!([])),
    ]);
    let opened = crate::scenario(&world)
        .ok_or_else(|| "the game names no evidence folder".to_string())
        .map(Box::new)
        .and_then(|world| Host::open(startup, Box::leak(world), &open)); // fixed: the one world of the process's one game
    let mut host = match opened {
        Ok(host) => host,
        Err(why) => return drop(writeln!(out, "{}", json!({"why": why}))),
    };
    if writeln!(out, "{}", json!({"size": host.size})).is_err() {
        return;
    }
    for ask in asked {
        let (reply, frame) = match ask["to"].as_i64() {
            Some(to) => match host.play(to, &ask["inputs"]) {
                Ok(played) => played,
                Err(why) => (json!({"why": why}), None),
            },
            None => (host.game.probe(0, i64::MAX), None),
        };
        let frame = frame.unwrap_or_default();
        let sent = writeln!(out, "{reply}")
            .and_then(|()| out.write_all(&frame))
            .and_then(|()| out.flush());
        if sent.is_err() || reply.get("why").is_some() {
            return;
        }
    }
}

fn said(unfit: Unfit) -> Why {
    format!("{}: {}", unfit.code, unfit.path)
}

impl<'a> Host<'a> {
    fn open(
        startup: &'static Startup,
        world: &'a crate::Scenario,
        open: &Value,
    ) -> Result<Host<'a>, Why> {
        let root = world.evidence.clone();
        let read = |sha: &str| evidence::read(&root, sha);
        let named = open["document"].as_str().unwrap_or_default();
        let doc: Value = read(named)
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .ok_or_else(|| format!("the evidence store holds no document {named}"))?;
        let store = Arc::new(Store::split(&root));
        let hub = RefCell::new(Hub::new(world, startup));
        let stage = |level: &Value| -> Result<Stage, Why> {
            let mut hub = hub.borrow_mut();
            let look = hub.look_of(level).unwrap_or_else(clean_look);
            let mut draw = Draw::new(store.clone());
            draw.look = Some(hub.look3(level).map_err(said)?.look);
            let played = Played::new(&startup.sealed, level, &[], &read, look)?;
            Ok((played, draw))
        };
        let side = |i: usize| doc["size"][i].as_f64().unwrap_or(1.0).clamp(1.0, 8192.0);
        let size = [side(0), side(1)];
        let plants = plants_of(open["plant"].as_str());
        let game = Game::of(&startup.sealed, &doc, size, &store, plants, &stage)?
            .ok_or("the document holds no game shell")?;
        let mut host = Host {
            hub: hub.into_inner(),
            game,
            maps: Maps::new(),
            size: size.map(|v| v as u32),
            saves: open["saves"].as_str().map(PathBuf::from),
            records: Vec::new(),
            profiles: Vec::new(),
            keeps_rows: open["rows"] == true,
            shown: Vec::new(),
        };
        host.ready_maps().map_err(said)?;
        host.carry_on();
        Ok(host)
    }

    fn ready_maps(&mut self) -> Result<(), Unfit> {
        for (played, _) in self.game.stages() {
            let doc = played.document();
            for (map, of) in material_maps(doc) {
                if let Some(texels) = self.hub.transcode(doc, &of)? {
                    self.maps.insert(map, Arc::new(texels));
                }
            }
        }
        Ok(())
    }

    fn carry_on(&mut self) {
        let Some(saves) = &self.saves else {
            return;
        };
        let named = deep_logic::profile::newest(saves).0.map(|(name, _)| name);
        let profile = named.and_then(|name| {
            let bytes = std::fs::read(saves.join(format!("{name}.profile"))).ok()?;
            Some((name, bytes))
        });
        if let Some((name, bytes)) = profile {
            let _ = self.game.open_profile(&name, &bytes);
        }
        for (_, name, bytes) in newest_records(saves) {
            let _ = self.game.open_record(&name, &bytes);
        }
    }

    fn keep(&mut self) -> Result<(), Why> {
        self.records.extend(self.game.records_due());
        self.profiles.extend(self.game.profiles_due());
        let kept = self.records.is_empty() && self.profiles.is_empty();
        let Some(saves) = self.saves.as_ref().filter(|_| !kept) else {
            return Ok(());
        };
        std::fs::create_dir_all(saves).map_err(|e| format!("{}: {e}", saves.display()))?;
        let at = |due: &Value| due["at"].as_u64().unwrap_or_default() as usize;
        for due in &self.records {
            let name = due["hash"].as_str().unwrap_or_default();
            let bytes = self.game.record(at(due)).unwrap_or_default();
            deep_logic::carry::write(saves, name, &bytes)?;
        }
        for due in &self.profiles {
            let bytes = self.game.profile(at(due)).unwrap_or_default();
            let record = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
            deep_logic::profile::write(saves, &record)?;
        }
        self.records.clear();
        self.profiles.clear();
        Ok(())
    }

    fn play(&mut self, to: i64, inputs: &Value) -> Result<(Value, Option<Vec<u8>>), Why> {
        let inputs = inputs.as_array().into_iter().flatten();
        let left = inputs.fold(None, |left, input| self.take(input).or(left));
        self.game.play_to(to as f64 / HZ)?;
        let unkept = self.keep().err();
        let drawn = self.drawn().filter(|rgba| *rgba != self.shown);
        let frame = drawn.map(|rgba| {
            let mut bgra = rgba.clone();
            for p in bgra.as_chunks_mut::<4>().0 {
                p.swap(0, 2);
            }
            self.shown = rgba;
            bgra
        });
        if !self.keeps_rows {
            self.game.forget_rows();
        }
        let bytes = frame.as_ref().map_or(0, Vec::len);
        Ok((
            json!({"step": to - 1, "left": left, "unkept": unkept, "frame": bytes}),
            frame,
        ))
    }

    fn take(&mut self, input: &Value) -> Option<String> {
        match Input::parse(input)? {
            Input::Key(code) => {
                let tab = code.ends_with("Tab");
                return (!self.game.key(&code) && tab).then_some(code);
            }
            Input::Pad(button) => {
                let held = WEB_BUTTONS.map(|b| f64::from(u8::from(b == button)));
                self.game.pad(0, &held);
                self.game.pad_gone(0);
            }
            Input::Tap(at) => self.game.touch(at, at, false),
            Input::Drag(along) => {
                let (from, to) = (along.first()?, along.last()?);
                self.game.touch(*from, *to, true);
            }
        }
        None
    }

    fn drawn(&mut self) -> Option<Vec<u8>> {
        let (scene, look, settings, over) = match self.game.frame(&self.maps)? {
            Frame::Pixels(rgba) => return Some(rgba),
            Frame::Scene(scene, look, light, over) => (*scene, *look, *light, over),
        };
        let staged = Staged {
            scene,
            look,
            settings,
            operators: None,
            want: Default::default(),
        };
        let mut rgba = self.hub.gpu3()?.draw(&Frame3d {
            staged,
            drawn: Default::default(),
            finish: Default::default(),
        })?;
        straight_over(&mut rgba, &over);
        Some(rgba)
    }
}

type Kept = (std::time::SystemTime, String, Vec<u8>);

fn newest_records(saves: &Path) -> Vec<Kept> {
    let mut newest: BTreeMap<String, Kept> = BTreeMap::new();
    for entry in std::fs::read_dir(saves).into_iter().flatten().flatten() {
        let file = entry.path();
        let name = file
            .file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or_default();
        let written = entry.metadata().and_then(|m| m.modified());
        let (Some("carry"), Ok(written), Ok(bytes)) = (
            file.extension().and_then(|e| e.to_str()),
            written,
            std::fs::read(&file),
        ) else {
            continue;
        };
        let record = serde_json::from_slice::<Value>(&bytes).unwrap_or_default();
        let layout = record["from"]["layout"].to_string();
        let kept = (written, name.to_string(), bytes);
        if evidence::sha256_hex(&kept.2) == name && newest.get(&layout).is_none_or(|k| *k < kept) {
            newest.insert(layout, kept);
        }
    }
    let mut records: Vec<Kept> = newest.into_values().collect();
    records.sort();
    records
}
