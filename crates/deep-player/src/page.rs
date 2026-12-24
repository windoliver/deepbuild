//! The player's surface to its index page: one `Player` per page, on the page's one thread. The
//! page fetches every file the bundle names and checks it against its SHA-256 before it hands it
//! here; nothing here reaches the network, a store or anything outside the bundle.

use std::collections::HashMap;

use deep_canvas::registry::Sealed;
use deep_canvas_marks::look::{self, Look};
#[cfg(feature = "full")]
use deep_canvas_scene3d::look::Look3;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

use crate::play::{Played, FLICKS};

fn fail(what: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&what.to_string())
}

#[cfg(feature = "full")]
#[wasm_bindgen]
pub struct TargetPress {
    t: i64,
    scene: Box<deep_canvas_scene3d::scene::Scene>,
    targets: Vec<deep_canvas::scope::PickTarget>,
    size: [u32; 2],
    picks: std::collections::BTreeMap<u32, String>,
    read: crate::gpu::IdsRead,
}

/// A bundled face's bytes, `file` its name among the bundled faces: given before the player seals,
/// since the text module's kit sets text in them.
#[wasm_bindgen]
pub fn provide_font(file: &str, bytes: Vec<u8>) {
    deep_text::provide(file, bytes);
}

/// #3257: a PNG's or a JPEG's map as [`Player::attach`] makes it where the device has no block
/// format, every level end to end, largest first: the bytes a check holds to the decode worker's.
#[cfg(feature = "full")]
#[wasm_bindgen]
pub fn map_chain(bytes: &[u8], role: &str, alpha_cutoff: Option<f64>) -> Result<Vec<u8>, JsValue> {
    use deep_codecs::maps::{ready, Blocks, Role};
    let role = Role::read(role).unwrap_or(Role::Data);
    let cutoff = alpha_cutoff.map(|c| c as f32);
    let made = ready(bytes, role, cutoff, Blocks::None, false).map_err(fail)?;
    Ok(made.data)
}

#[wasm_bindgen]
pub struct Player {
    sealed: &'static Sealed,
    files: HashMap<String, Vec<u8>>,
    played: Option<Played>,
    /// The piece's stage markers in time order: ID and time in flicks.
    stages: Vec<(String, i64)>,
    /// Every marker, by ID, with its time in flicks.
    markers: Vec<(String, i64)>,
    gpu: Option<crate::gpu::Gpu>,
    /// The bundle's files held for the image service, and the painter that draws from them.
    store: std::sync::Arc<deep_images::Store>,
    draw: Option<crate::draw::Draw>,
    /// Each picture's level file by its source's SHA-256.
    levels: HashMap<String, String>,
    /// Each texture map the document's materials name, ready for the device, by its key.
    maps: crate::draw::Maps,
    /// #549: the piece's match, when its net item declares a relay; the full set's player alone
    /// holds the net module.
    #[cfg(feature = "full")]
    net: Option<crate::net::Match>,
    #[cfg(feature = "full")]
    hosted: Option<crate::net::Hosted>,
    /// #1217: the viewer's measure tool, and the 3D frame last drawn while it is on, which a
    /// click's ray is met on.
    #[cfg(feature = "full")]
    measure: deep_canvas_scene3d::measure::Tool,
    #[cfg(feature = "full")]
    measured: Option<Box<deep_canvas_scene3d::scene::Scene>>,
    #[cfg(feature = "full")]
    selectable: Option<Box<deep_canvas_scene3d::scene::Scene>>,
    /// #1217: the frame a click landed on, kept while its object-ID target is read back.
    #[cfg(feature = "full")]
    clicked: Option<(Box<deep_canvas_scene3d::scene::Scene>, crate::gpu::IdsRead)>,
    view: Option<deep_canvas::scope::Scope>,
    #[cfg(feature = "full")]
    disclosing: Option<crate::gpu::Disclosing>,
    #[cfg(feature = "full")]
    line: Option<String>,
    pads: crate::pads::Pads,
    looks: u32,
    #[cfg(feature = "game2d")]
    game: Option<crate::shell::Game>,
    #[cfg(feature = "game2d")]
    shell_plants: deep_logic::shell::run::Plants,
}

#[wasm_bindgen]
impl Player {
    /// A player of the sealed module set, holding no piece yet; the bundled faces are given first
    /// ([`provide_font`]).
    #[wasm_bindgen(constructor)]
    pub fn new() -> Result<Player, JsValue> {
        // A panic names itself in the page's console, and the page shows it as a notice.
        std::panic::set_hook(Box::new(|info| {
            web_sys::console::error_1(&JsValue::from_str(&format!("the player stopped: {info}")));
        }));
        // fixed: the sealed module set, made once when the page's player starts
        let sealed: &'static Sealed = Box::leak(Box::new(crate::seal::sealed().map_err(fail)?));
        Ok(Player {
            sealed,
            files: HashMap::new(),
            played: None,
            stages: Vec::new(),
            markers: Vec::new(),
            gpu: None,
            store: std::sync::Arc::new(deep_images::Store::memory()),
            draw: None,
            levels: HashMap::new(),
            maps: Default::default(),
            pads: Default::default(),
            looks: 0,
            #[cfg(feature = "game2d")]
            game: None,
            #[cfg(feature = "game2d")]
            shell_plants: Default::default(),
            #[cfg(feature = "full")]
            net: None,
            #[cfg(feature = "full")]
            hosted: None,
            #[cfg(feature = "full")]
            measure: Default::default(),
            #[cfg(feature = "full")]
            measured: None,
            #[cfg(feature = "full")]
            selectable: None,
            #[cfg(feature = "full")]
            clicked: None,
            view: None,
            #[cfg(feature = "full")]
            disclosing: None,
            #[cfg(feature = "full")]
            line: None,
        })
    }

    /// One of the bundle's files, already checked against `sha256` by the page.
    pub fn add_file(&mut self, sha256: String, bytes: Vec<u8>) {
        self.store.hold(bytes.clone());
        self.files.insert(sha256, bytes);
    }

    /// The pictures' levels the bundle carries (`[{source, row, level}]`): each row names its
    /// level for the image service, so a picture draws from its level and never decodes its source.
    pub fn levels(&mut self, images: &str) -> Result<(), JsValue> {
        let images: Value = serde_json::from_str(images).map_err(fail)?;
        let mut rows: HashMap<String, String> = HashMap::new();
        for i in images.as_array().into_iter().flatten() {
            let (Some(source), Some(row), Some(level)) =
                (i["source"].as_str(), i["row"].as_str(), i["level"].as_str())
            else {
                continue;
            };
            let Some(hash) = deep_images::hash_of(source) else {
                continue;
            };
            rows.entry(deep_images::rows_file(&hash))
                .or_default()
                .push_str(&format!("{row} {level}\n"));
            self.levels.insert(source.to_string(), level.to_string());
        }
        for (file, text) in rows {
            self.store.hold_text(&file, &text);
        }
        Ok(())
    }

    /// Each picture file the image service has read or decoded, by its SHA-256 (a level's for a
    /// picture drawn from its level), with how many times: `{sha → n}` as JSON.
    pub fn decoded(&self) -> String {
        let mut out: std::collections::BTreeMap<String, u32> = std::collections::BTreeMap::new();
        for job in deep_images::shared()
            .jobs()
            .iter()
            .filter(|j| j.op == "read" || j.op == "decode")
        {
            let source: String = job.key.hash.iter().map(|b| format!("{b:02x}")).collect();
            let file = self.levels.get(&source).cloned().unwrap_or(source);
            *out.entry(file).or_default() += 1;
        }
        json!(out).to_string()
    }

    /// Loads the piece: the document and the input track by their files' SHA-256, and each logic
    /// item's rewritten program as the export recorded it (`[{item, sha256}]`), which this
    /// player's own rewrite must equal or the piece doesn't start, naming it.
    pub fn load(&mut self, doc: &str, track: &str, logic: &str) -> Result<(), JsValue> {
        #[cfg(feature = "full")]
        let (doc_sha, track_sha) = (doc, track);
        let text = |sha: &str| {
            self.files
                .get(sha)
                .ok_or_else(|| fail(format!("the bundle holds no file {sha}")))
        };
        let doc: Value = serde_json::from_slice(text(doc)?).map_err(fail)?;
        // The track as the app holds it: its entries and its fork (#1040).
        let track: Value = serde_json::from_slice(text(track)?).map_err(fail)?;
        let track = track["entries"].as_array().cloned().unwrap_or_default();
        let logic: Value = serde_json::from_str(logic).map_err(fail)?;
        #[cfg(feature = "full")]
        let files = &self.files;
        #[cfg(feature = "full")]
        let read = |sha: &str| files.get(sha).cloned();
        let (played, draw) = self.staged(&doc, &track).map_err(fail)?;
        let size = viewed_size(&doc);
        #[cfg(feature = "game2d")]
        {
            self.game = crate::shell::Game::of(
                self.sealed,
                &doc,
                size.map(f64::from),
                &self.store,
                self.shell_plants,
                &|level| self.staged(level, &[]),
            )
            .map_err(fail)?;
        }
        for l in logic.as_array().into_iter().flatten() {
            let item = l["item"].as_str().unwrap_or_default();
            let recorded = l["sha256"].as_str().unwrap_or_default();
            #[cfg(feature = "game2d")]
            let level = (self.game.as_ref())
                .and_then(|g| Some(&g.stages().get(l["level"].as_u64()? as usize)?.0));
            #[cfg(not(feature = "game2d"))]
            let level = None;
            let ours = level
                .unwrap_or(&played)
                .rewritten
                .get(item)
                .map(String::as_str)
                .unwrap_or("none");
            if ours != recorded {
                return Err(fail(format!(
                    "the logic item {item}'s program {recorded} isn't the program this player rewrote ({ours}); it doesn't start"
                )));
            }
        }
        // #549: the match the piece declares, on the logic items this player checked.
        #[cfg(feature = "full")]
        {
            let piece =
                deep_play::logic::logic_piece(self.sealed, played.document(), &track, &read, false);
            let piece = piece.ok().flatten();
            match deep_net::server::item(&doc) {
                Some(_) => {
                    self.hosted =
                        crate::net::Hosted::of(self.sealed, &doc, piece, &track, doc_sha, track_sha)
                }
                None => {
                    self.net =
                        crate::net::Match::of(self.sealed, &doc, piece, &track, doc_sha, track_sha)
                }
            }
        }
        self.stages = markers(&doc, Some("stage"));
        self.markers = markers(&doc, None);
        let rect = [0.0, 0.0, f64::from(size[0]), f64::from(size[1])];
        let planted = deep_canvas::scope::Planted::default();
        self.view = deep_canvas::scope::Scope::new(&doc, rect, [rect[2], rect[3]], planted).ok();
        #[cfg(feature = "game2d")]
        if self.game.is_some() {
            self.view = None;
        }
        self.played = Some(played);
        self.draw = Some(draw);
        Ok(())
    }

    /// The piece's span in seconds.
    pub fn duration(&self) -> f64 {
        #[cfg(feature = "game2d")]
        if self.game.is_some() {
            return f64::INFINITY;
        }
        self.played
            .as_ref()
            .map_or(f64::NAN, |p| p.span as f64 / FLICKS as f64)
    }

    /// The piece's step in seconds.
    pub fn step(&self) -> f64 {
        self.played
            .as_ref()
            .map_or(0.0, |p| p.step as f64 / FLICKS as f64)
    }

    /// The frame at `seconds`, evaluated.
    pub fn frame(&mut self, seconds: f64) -> Result<(), JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            return game.play_to(seconds).map_err(fail);
        }
        let t = (seconds * FLICKS as f64).round() as i64;
        #[cfg(feature = "full")]
        let drawn = self.frame_copy();
        #[cfg(not(feature = "full"))]
        let drawn = false;
        if let Some(p) = self.played.as_mut().filter(|_| !drawn) {
            p.frame(t);
        }
        #[cfg(feature = "full")]
        self.follow_step();
        Ok(())
    }

    /// The stage markers, `[{id, t}]` with `t` in seconds, in time order.
    pub fn stages(&self) -> String {
        Value::Array(
            self.stages
                .iter()
                .map(|(id, t)| json!({"id": id, "t": *t as f64 / FLICKS as f64}))
                .collect(),
        )
        .to_string()
    }

    /// Every marker, `[{id, t}]` with `t` in seconds, in time order.
    pub fn markers(&self) -> String {
        Value::Array(
            self.markers
                .iter()
                .map(|(id, t)| json!({"id": id, "t": *t as f64 / FLICKS as f64}))
                .collect(),
        )
        .to_string()
    }

    /// The canvas's GPU, which every frame draws on from now, and each texture map the document's
    /// materials name made ready for it, at load on this one thread, as the app's decode worker
    /// makes it (Export: web player): BC where the device has texture-compression-bc, ASTC 4 × 4
    /// where it has only texture-compression-astc, RGBA8 otherwise.
    pub fn attach(&mut self, gpu: crate::gpu::Gpu) -> Result<(), JsValue> {
        #[cfg(feature = "full")]
        let blocks = gpu.blocks();
        self.gpu = Some(gpu);
        #[cfg(feature = "full")]
        self.ready_maps(blocks)?;
        Ok(())
    }

    #[cfg(feature = "full")]
    fn ready_maps(&mut self, blocks: deep_codecs::maps::Blocks) -> Result<(), JsValue> {
        use deep_canvas_scene3d::light::{material_maps, Texels};
        use deep_codecs::maps::Role;
        let Some(p) = self.played.as_ref() else {
            return Ok(());
        };
        let levels = self.game.iter().flat_map(|g| g.stages()).map(|s| &s.0);
        let documents = levels.chain([p]).map(Played::document);
        for (map, of) in documents.flat_map(material_maps) {
            let role = Role::read(of.role()).unwrap_or(Role::Data);
            let sha = &of.sha;
            let bytes = (self.files.get(sha))
                .ok_or_else(|| fail(format!("the bundle holds no map {sha}")))?;
            let r = deep_codecs::maps::ready(bytes, role, of.cutoff, blocks, false)
                .map_err(|e| fail(format!("the map {sha} doesn't load: {e}")))?;
            let texels = Texels {
                format: r.format.into(),
                size: r.size,
                mips: r.mips,
                data: std::sync::Arc::new(r.data),
            };
            self.maps.insert(map, std::sync::Arc::new(texels));
        }
        Ok(())
    }

    /// Draws the frame the session last evaluated onto the canvas; whether it drew.
    pub fn draw(&mut self) -> bool {
        let moved = self.view.as_ref().is_some_and(|view| view.moved());
        let viewed = moved.then(|| Some(self.viewing()?.1.pose())).flatten();
        let (Some(gpu), Some(p)) = (self.gpu.as_ref(), self.played.as_ref()) else {
            return false;
        };
        let size = gpu.size();
        let draw = self
            .draw
            .get_or_insert_with(|| crate::draw::Draw::new(self.store.clone()));
        let Some(gpu) = self.gpu.as_mut() else {
            return false;
        };
        #[cfg(feature = "full")]
        {
            self.selectable = None;
        }
        #[cfg(feature = "game2d")]
        let playing = self.game.as_mut().map(|g| g.frame(&self.maps));
        #[cfg(not(feature = "game2d"))]
        let playing = None;
        let frame = match playing {
            Some(None) => return false,
            Some(Some(frame)) => frame,
            None => draw.frame(p, size, &self.maps, viewed.as_ref()),
        };
        match frame {
            crate::draw::Frame::Pixels(rgba) => gpu.show(&rgba, size),
            #[cfg(feature = "full")]
            crate::draw::Frame::Scene(scene, look, light, over) => {
                let drew = gpu.show3d(&scene, &look, &light, &over, &draw.laid, size);
                if self.measure.on {
                    self.measured = Some(scene);
                } else if drew
                    && p.document()["controls"]
                        .as_object()
                        .is_some_and(|controls| {
                            controls
                                .values()
                                .any(|c| c["targets"].is_object() && c["class"] == "document")
                        })
                {
                    self.selectable = Some(scene);
                }
                self.disclosing = drew.then(|| gpu.disclosing(&p.shown())).flatten();
                if drew && self.disclosing.is_none() {
                    self.line = None;
                }
                drew
            }
        }
    }

    #[cfg(feature = "full")]
    pub fn disclosure(&mut self) -> String {
        if let Some(d) = self.disclosing.as_ref() {
            let Some(line) = d.line() else {
                return json!({"pending": true}).to_string();
            };
            self.line = line;
            self.disclosing = None;
        }
        json!({"line": self.line}).to_string()
    }

    /// An entry of the page's own pointer or keys on control `control` at the shown time, its
    /// value JSON: the input track gains it, and the piece plays on from it as the app's does.
    pub fn input(&mut self, control: &str, value: &str) -> Result<(), JsValue> {
        let value: Value = serde_json::from_str(value).map_err(fail)?;
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        if let Some(p) = self.played.as_mut() {
            if p.document().get(deep_canvas_input::local::FIELD).is_none() {
                return p.enter(self.sealed, control, value, &read).map_err(fail);
            }
            let t = p.step_at() * p.step;
            let Some(player) = self.pads.pointer(p.document(), t) else {
                return Ok(());
            };
            let entry = json!({"t": t, "control": control, "value": value, "writer": "you", "player": player});
            p.written(self.sealed, vec![entry], &read).map_err(fail)?;
        }
        Ok(())
    }

    pub fn look_control(&self) -> Option<String> {
        let doc = self.played.as_ref()?.document();
        let controls = doc.get("controls")?.as_object()?;
        let look = |(_, c): &(&String, &Value)| {
            c.get("kind") == Some(&json!("actions")) && c.get("look").is_some_and(Value::is_object)
        };
        controls.iter().find(look).map(|(id, _)| id.clone())
    }

    pub fn look(&mut self, dx: f64, dy: f64, raw: bool) -> Result<(), JsValue> {
        let Some(control) = self.look_control() else {
            return Ok(());
        };
        let units = |px: f64| (px * deep_canvas_input::look::UNITS_PER_PX).round() as i32;
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        if let Some(p) = self.played.as_mut() {
            let t = p.step_at() * p.step;
            let Some(player) = self.pads.pointer(p.document(), t) else {
                return Ok(());
            };
            self.looks += 1;
            let entry = json!({"t": t, "control": control, "value": {"dx": units(dx), "dy": units(dy), "raw": raw},
                "writer": "you", "serial": self.looks, "player": player});
            p.written(self.sealed, vec![entry], &read).map_err(fail)?;
        }
        Ok(())
    }

    pub fn pad(&mut self, slot: u32, buttons: Vec<f64>, axes: Vec<f64>) -> Result<(), JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            game.pad(slot, &buttons);
            return Ok(());
        }
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        if let Some(p) = self.played.as_mut() {
            let t = p.step_at() * p.step;
            let wrote = self.pads.read(p.document(), slot, &buttons, &axes, t);
            p.written(self.sealed, wrote, &read).map_err(fail)?;
        }
        Ok(())
    }

    pub fn takes_keys(&self) -> bool {
        #[cfg(feature = "game2d")]
        if self.game.is_some() {
            return true;
        }
        let Some(p) = self.played.as_ref() else {
            return false;
        };
        let doc = p.document();
        let controls = doc.get("controls").and_then(Value::as_object);
        controls.is_some_and(|c| c.values().any(|c| c.get("kind") == Some(&json!("actions"))))
            || deep_canvas::scope::reset_keys(doc).next().is_some()
    }

    pub fn action_key(&mut self, code: &str, down: bool) -> Result<bool, JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            return Ok(down && game.key(code));
        }
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        let Some(p) = self.played.as_mut() else {
            return Ok(false);
        };
        let t = p.step_at() * p.step;
        let wrote = self.pads.key(p.document(), code, down, t);
        let took = !wrote.is_empty();
        p.written(self.sealed, wrote, &read).map_err(fail)?;
        Ok(took)
    }

    pub fn pads_due(&mut self) -> Result<(), JsValue> {
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        if let Some(p) = self.played.as_mut() {
            let wrote = self.pads.due(p.step_at() * p.step);
            p.written(self.sealed, wrote, &read).map_err(fail)?;
        }
        Ok(())
    }

    pub fn pad_gone(&mut self, slot: u32) -> Result<(), JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            game.pad_gone(slot);
            return Ok(());
        }
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        if let Some(p) = self.played.as_mut() {
            let t = p.step_at() * p.step;
            let wrote = self.pads.gone(p.document(), slot, t);
            p.written(self.sealed, wrote, &read).map_err(fail)?;
        }
        Ok(())
    }

    /// #1042: the readings the export recorded, the bundle's file `sha256` (`{handle: {value,
    /// as_of}}`): what the piece's bound values show from its first frame.
    pub fn recorded_readings(&mut self, sha256: &str) -> Result<(), JsValue> {
        let bytes = (self.files.get(sha256))
            .ok_or_else(|| fail(format!("the bundle holds no file {sha256}")))?;
        let readings = serde_json::from_slice(bytes).map_err(fail)?;
        if let Some(p) = self.played.as_mut() {
            p.set_recorded(readings);
        }
        Ok(())
    }

    /// #1042: a value one of the piece's public sources gave the page, its value JSON, with its
    /// as-of time in microseconds: the input track gains it as a reading at the first step not
    /// yet run, and the entry it became is answered as JSON.
    pub fn reading(&mut self, source: &str, value: &str, as_of: f64) -> Result<String, JsValue> {
        let value: Value = serde_json::from_str(value).map_err(fail)?;
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        let p = self.played.as_mut().ok_or_else(|| fail("no piece plays"))?;
        let entry = p.read(self.sealed, source, value, as_of as i64, &read);
        entry.map(|e| e.to_string()).map_err(fail)
    }

    /// The piece's saves as the page keeps them (Logic: saves): `{piece, slots, gives, takes,
    /// profile}` as JSON, the document's stable ID, the most slots its logic declares (0 for a
    /// piece with no saves), whether its logic gives a carry record (`carry`) or takes one
    /// (`carry_in`), and whether it keeps a profile record (#276).
    pub fn saves(&self) -> String {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_ref() {
            return game
                .saves(self.played.as_ref().map_or("", Played::id))
                .to_string();
        }
        let p = self.played.as_ref();
        let declares = |f: &str| p.is_some_and(|p| p.declares(f));
        json!({"piece": p.map_or("", Played::id), "slots": p.map_or(0, Played::slots),
               "gives": declares("carry"), "takes": declares("carry_in"), "profile": declares("profile")})
        .to_string()
    }

    /// #276: the profile records the steps the shown time has reached since the last call wrote,
    /// as JSON in step order: each `{at, item, step, hash}`.
    pub fn profiles_due(&mut self) -> String {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            return Value::Array(game.profiles_due()).to_string();
        }
        Value::Array(
            self.played
                .as_mut()
                .map(Played::profiles_due)
                .unwrap_or_default(),
        )
        .to_string()
    }

    /// The profile record at `at` of [`Self::profiles_due`]: the bytes the page stores whole under
    /// their SHA-256.
    pub fn profile_bytes(&self, at: usize) -> Result<Vec<u8>, JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_ref() {
            return (game.profile(at)).ok_or_else(|| fail("the game wrote no such profile record"));
        }
        self.played
            .as_ref()
            .and_then(|p| p.profile(at))
            .ok_or_else(|| fail("the piece wrote no such profile record"))
    }

    /// The page reopens the profile record `name`, its bytes' SHA-256, when the piece starts:
    /// `{profile}` as JSON once the piece is made again with its entry at step 0, or its refusal
    /// as JSON, naming the first array that differs.
    pub fn open_profile(&mut self, name: &str, bytes: Vec<u8>) -> Result<String, JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            let opened = game.open_profile(name, &bytes);
            return opened.map(|v| v.to_string()).map_err(fail);
        }
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        let p = self
            .played
            .as_mut()
            .ok_or_else(|| fail("no piece is loaded"))?;
        p.take_profile(self.sealed, name, &bytes, &read)
            .map(|v| v.to_string())
            .map_err(fail)
    }

    /// The viewer's start fresh, this run only: the piece made again from its start reading
    /// zeros, the stored profile record kept.
    pub fn start_fresh(&mut self) -> Result<(), JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            game.start_fresh();
            return Ok(());
        }
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        match self.played.as_mut() {
            Some(p) => p.fresh(self.sealed, &read).map_err(fail),
            None => Ok(()),
        }
    }

    /// #189: the carry records the steps the shown time has reached since the last call wrote, as
    /// JSON in step order: each `{at, item, step, hash, layout}`.
    pub fn records_due(&mut self) -> String {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            return Value::Array(game.records_due()).to_string();
        }
        Value::Array(
            self.played
                .as_mut()
                .map(Played::records_due)
                .unwrap_or_default(),
        )
        .to_string()
    }

    /// The record at `at` of [`Self::records_due`]: the bytes the page stores whole under their
    /// SHA-256, as the app's record file holds them.
    pub fn record_bytes(&self, at: usize) -> Result<Vec<u8>, JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_ref() {
            return (game.record(at)).ok_or_else(|| fail("the game wrote no such record"));
        }
        self.played
            .as_ref()
            .and_then(|p| p.record(at))
            .ok_or_else(|| fail("the piece wrote no such record"))
    }

    /// The viewer opens the carry record `name`, its bytes' SHA-256, into the piece: `{record}` as
    /// JSON once the piece is made again with its entry at step 0, or its refusal as JSON, naming
    /// what differs.
    pub fn open_record(&mut self, name: &str, bytes: Vec<u8>) -> Result<String, JsValue> {
        #[cfg(feature = "game2d")]
        if let Some(game) = self.game.as_mut() {
            let opened = game.open_record(name, &bytes);
            return opened.map(|v| v.to_string()).map_err(fail);
        }
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        let p = self
            .played
            .as_mut()
            .ok_or_else(|| fail("no piece is loaded"))?;
        p.take_record(self.sealed, name, &bytes, &read)
            .map(|v| v.to_string())
            .map_err(fail)
    }

    /// The saves asked for by the steps the shown time has reached since the last call, as JSON
    /// in step order: each `{at, item, slot, step, ended, deep_hash}`.
    pub fn saves_due(&mut self) -> String {
        Value::Array(self.played.as_mut().map(Played::due).unwrap_or_default()).to_string()
    }

    /// The save at `at` of [`Self::saves_due`] as its slot's save number `seq`: the bytes the
    /// page stores whole under their SHA-256.
    pub fn save_bytes(&self, at: usize, seq: u32) -> Result<Vec<u8>, JsValue> {
        self.played
            .as_ref()
            .and_then(|p| p.save(at, seq.into()))
            .ok_or_else(|| fail("the piece asked for no such save"))
    }

    /// The viewer opens the save `name`, its bytes' SHA-256: `{hash, step, deep_hash}` as JSON
    /// once every logic item plays on from it, or its refusal as JSON, naming what differs.
    pub fn open_save(&mut self, name: &str, bytes: Vec<u8>) -> Result<String, JsValue> {
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        let p = self
            .played
            .as_mut()
            .ok_or_else(|| fail("no piece is loaded"))?;
        p.open(name, &bytes, &read)
            .map(|v| v.to_string())
            .map_err(fail)
    }

    /// #860: the viewer's back. On a piece that declares rewind it is a rewind to the stop before,
    /// at the shown time, which the piece plays on from as the app's does; whether it wrote one.
    pub fn back(&mut self) -> Result<bool, JsValue> {
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        match self.played.as_mut() {
            Some(p) => p.back(self.sealed, &read).map_err(fail),
            None => Ok(false),
        }
    }

    /// The document's accessibility tree (#1045), as JSON `[{id, role, name, …}]` in reading
    /// order: the one the app gives its accessibility seam, read through the core.
    pub fn tree(&self) -> String {
        Value::Array(self.played.as_ref().map(Played::tree).unwrap_or_default()).to_string()
    }

    /// A set's walk (#3236), as JSON `[{id, text}]` in the order its reading focus takes it.
    pub fn walk(&self, set: &str) -> String {
        Value::Array(
            self.played
                .as_ref()
                .map(|p| p.walk(set))
                .unwrap_or_default(),
        )
        .to_string()
    }

    /// Each readout heard and what it says in the frame shown (#1045), as JSON `{id: text}`.
    pub fn readouts(&self) -> String {
        let readouts = self.played.as_ref().map(Played::readouts);
        json!(readouts.unwrap_or_default()).to_string()
    }

    pub fn gpu_raised(&self) -> String {
        let raised = self.gpu.as_ref().map(crate::gpu::Gpu::take_raised);
        let raised = raised.unwrap_or_default().into_iter();
        let out: Vec<Value> = raised
            .map(|(kind, error)| json!({"gpu": kind, "error": error}))
            .collect();
        Value::Array(out).to_string()
    }

    /// What the player holds at its shown time, as JSON; it writes nothing and changes no state.
    pub fn probe(&mut self) -> String {
        self.viewing();
        let mut out = self.played.as_ref().map(Played::probe).unwrap_or_default();
        out.insert("set_digest".into(), json!(self.sealed.set_digest));
        #[cfg(feature = "game2d")]
        if let Some(game) = &self.game {
            out.insert("step".into(), json!(game.last_step()));
        }
        // #549: the player's copy of the piece's match; the page writes null where there is none.
        #[cfg(feature = "full")]
        if let Some(net) = &self.net {
            out.insert("match".into(), net.probe());
        }
        #[cfg(feature = "full")]
        if let Some(hosted) = &self.hosted {
            out.insert("match".into(), hosted.probe());
        }
        // #1217: the measure tool's state, in a piece that offers it.
        #[cfg(feature = "full")]
        if let Some(doc) = self.offers_measure() {
            out.insert("measure".into(), self.measure.to_json(doc, None));
        }
        if let Some(view) = &self.view {
            out.insert("camera".into(), view.pose().to_json());
            out.insert("view".into(), view.view_json());
        }
        Value::Object(out).to_string()
    }
}

#[cfg(feature = "game2d")]
#[wasm_bindgen]
impl Player {
    pub fn shell_plant(&mut self, name: &str) {
        self.shell_plants = deep_logic::shell::run::plants_of(Some(name));
    }

    pub fn shell_touch(&mut self, from: Vec<f64>, to: Vec<f64>, dragged: bool) {
        if let (Some(game), [x0, y0], [x1, y1]) = (self.game.as_mut(), &from[..], &to[..]) {
            game.touch([*x0, *y0], [*x1, *y1], dragged);
        }
    }

    pub fn shell_probe(&self, from: Option<f64>, to: Option<f64>) -> String {
        let probed = self.game.as_ref().map(|g| {
            let last = g.last_step() as f64;
            let [from, to] = [from.unwrap_or(last), to.unwrap_or(last + 1.0)].map(|k| k as i64);
            g.probe(from, to)
        });
        json!(probed).to_string()
    }
}

impl Player {
    fn viewing(&mut self) -> Option<(&Played, &mut deep_canvas::scope::Scope)> {
        let (p, view) = (self.played.as_ref()?, self.view.as_mut()?);
        view.shot_camera(p.camera().as_ref()).ok()?;
        Some((p, view))
    }
}

#[wasm_bindgen]
impl Player {
    pub fn view_input(&mut self, kind: &str, x: f64, y: f64, delta: f64, now_ms: f64) -> bool {
        use deep_canvas::scope::{Event, Phase};
        let Some((p, view)) = self.viewing() else {
            return false;
        };
        let pos = [x, y];
        let event = match kind {
            "down" => Event::Down {
                pos,
                toggle: false,
                alt: false,
            },
            "move" => Event::Move(pos),
            "up" => Event::Up(pos),
            "wheel" => Event::Scroll {
                phase: Phase::Change,
                pos,
                delta: [0.0, delta],
            },
            _ => return false,
        };
        let before = view.pose();
        view.input(p.document(), clock(now_ms), 0, &event);
        view.hold(p.document());
        view.pose() != before
    }

    pub fn view_tick(&mut self, now_ms: f64) -> bool {
        let Some((p, view)) = self.viewing() else {
            return false;
        };
        view.settle(p.document(), clock(now_ms));
        view.gliding()
    }

    pub fn view_key(&mut self, key: &str, now_ms: f64, cut: bool) -> bool {
        let Some((p, view)) = self.viewing() else {
            return false;
        };
        let bound = deep_canvas::scope::reset_keys(p.document()).any(|bound| bound == key);
        if bound {
            view.reset(p.document(), clock(now_ms), cut);
        }
        bound
    }

    pub fn view_text(&self) -> String {
        self.view
            .as_ref()
            .filter(|v| v.moved())
            .map(|v| v.view_text())
            .unwrap_or_default()
    }

    pub fn view_read(&mut self, text: &str) -> String {
        let Some((p, view)) = self.viewing() else {
            return "null".into();
        };
        match view.read_view(p.document(), text) {
            Some(clamps) => Value::Array(clamps.iter().map(|c| c.to_json()).collect()).to_string(),
            None => "null".into(),
        }
    }

    pub fn view_snap(&mut self) {
        if let Some((_, view)) = self.viewing() {
            view.snap_view();
        }
    }

    pub fn goto_offered(&self) -> bool {
        let doc = self.played.as_ref().map(Played::document);
        self.view.is_some() && doc.is_some_and(deep_canvas::scope::places::offered)
    }

    pub fn places_found(&self, query: &str) -> String {
        use deep_canvas::scope::places;
        let (Some(p), Some(view)) = (self.played.as_ref(), self.view.as_ref()) else {
            return "[]".into();
        };
        let doc = p.document();
        let all = places::places(doc, view.pose().flat);
        let found = places::matching(&all, query, places::most(doc));
        let rows = found
            .iter()
            .map(|&i| json!({"index": i, "name": all[i].name}));
        Value::Array(rows.collect()).to_string()
    }

    pub fn place_go(&mut self, index: usize, now_ms: f64, cut: bool) -> bool {
        let Some((p, view)) = self.viewing() else {
            return false;
        };
        let doc = p.document();
        let all = deep_canvas::scope::places::places(doc, view.pose().flat);
        let Some(place) = all.get(index) else {
            return false;
        };
        view.unfollow();
        view.go_to(doc, place, clock(now_ms), cut);
        true
    }
}

fn clock(now_ms: f64) -> i64 {
    (now_ms * FLICKS as f64 / 1000.0).round() as i64
}

/// #1217: the viewer's measure tool (Selection: `viewer_tools.measure`), the app's own
/// (`deep_canvas_scene3d::measure`), as session state of the page: nothing it does writes an
/// input entry or reaches the piece.
#[cfg(feature = "full")]
#[wasm_bindgen]
impl Player {
    pub fn target_press(&self) -> Option<TargetPress> {
        let scene = self.selectable.as_ref()?;
        let p = self.played.as_ref()?;
        let doc = p.shown();
        let mut targets = deep_canvas::scope::pick_targets(&doc, &[]);
        targets.retain(|target| {
            let spec = &doc["controls"][&target.control];
            spec["class"] == "document"
                && spec["enabled"] != false
                && matches!(
                    spec["kind"].as_str(),
                    Some("toggle" | "press" | "choice" | "stages")
                )
        });
        if targets.is_empty() || self.measure.on {
            return None;
        }
        let gpu = self.gpu.as_ref()?;
        let (size, picks) = gpu.picks()?;
        Some(TargetPress {
            t: p.t(),
            scene: scene.clone(),
            targets,
            size,
            picks,
            read: gpu.read_ids()?,
        })
    }

    pub fn target_click(&mut self, press: &TargetPress, x: f64, y: f64) -> Result<u8, JsValue> {
        use deep_canvas_scene3d::{measure, pointer};
        let Some(ids) = press.read.take() else {
            return Ok(0);
        };
        let target = pointer::Ids {
            size: press.size,
            ids: &ids,
            picks: &press.picks,
        };
        let find = |id: &str| {
            press
                .targets
                .iter()
                .find(|t| id.split('#').next() == Some(t.item.as_str()))
        };
        let Some(pick) = pointer::topmost(
            &press.scene,
            &target,
            [x, y],
            measure::MARGIN,
            &|id| find(id).is_some(),
            None,
        )
        .as_deref()
        .and_then(find) else {
            return Ok(2);
        };
        let files = &self.files;
        let p = self.played.as_mut().ok_or_else(|| fail("missing piece"))?;
        let spec = &p.document()["controls"][&pick.control];
        let value = match spec["kind"].as_str() {
            Some("toggle") => {
                let held = p.control_at(&pick.control, spec, press.t);
                json!(!(held == true || held.as_f64() == Some(1.0)))
            }
            Some("press") => json!(1),
            _ => json!(pick.option),
        };
        let entry =
            json!({"t":press.t,"control":pick.control,"value":value,"writer":"you","player":1});
        p.written(self.sealed, vec![entry], &|sha| files.get(sha).cloned())
            .map_err(fail)?;
        Ok(1)
    }

    /// Whether the tool is on.
    pub fn measure_on(&self) -> bool {
        self.measure.on
    }

    /// The viewer's setting: on in a piece that offers the tool; off drops its points.
    pub fn measure_set(&mut self, on: bool) {
        if let Some(p) = self.played.as_ref() {
            self.measure.set(p.document(), on);
        }
        if !self.measure.on {
            self.measured = None;
        }
    }

    /// Esc: both points go; whether there was one.
    pub fn measure_clear(&mut self) -> bool {
        self.measure.clear()
    }

    /// A click lands on the frame last drawn: that frame's object-ID target starts to read
    /// back; false before a 3D frame is drawn with the tool on.
    pub fn measure_press(&mut self) -> bool {
        let read = self.gpu.as_ref().and_then(crate::gpu::Gpu::read_ids);
        self.clicked = self.measured.clone().zip(read);
        self.clicked.is_some()
    }

    /// That click at frame px (`x`, `y`), once its target is read: a point where the click's
    /// ray meets the item named there. 0 while the device still maps the target, 1 for a point
    /// placed, 2 for none.
    pub fn measure_click(&mut self, x: f64, y: f64) -> u8 {
        use deep_canvas_scene3d::{measure, pointer};
        let Some(ids) = self.clicked.as_ref().map(|(_, read)| read.take()) else {
            return 2;
        };
        let Some(ids) = ids else {
            return 0;
        };
        let Some(gpu) = self.gpu.as_ref() else {
            return 2;
        };
        let (Some((scene, _)), Some((size, picks))) = (self.clicked.take(), gpu.picks()) else {
            return 2;
        };
        let target = pointer::Ids {
            size,
            ids: &ids,
            picks: &picks,
        };
        let named = pointer::topmost(
            &scene,
            &target,
            [x, y],
            measure::MARGIN,
            &|_: &str| true,
            None,
        );
        let placed = named.and_then(|t| measure::place(&scene, [x, y], &t, self.measure.snap));
        placed.map_or(2, |p| {
            self.measure.put(p);
            1
        })
    }

    /// Tab or Enter with the tool on: Tab moves among the parts' anchors and Enter places a
    /// point at the one focused; whether the tool took the key (Tab past the last anchor is the
    /// page's again).
    pub fn measure_key(&mut self, key: &str) -> bool {
        use deep_canvas_scene3d::measure;
        let (Some(p), Some(scene)) = (self.played.as_ref(), self.measured.as_ref()) else {
            return false;
        };
        let anchors = measure::anchors(scene, p.document());
        match key {
            "Tab" => {
                self.measure.tab(&anchors);
                self.measure.focus.is_some()
            }
            "Enter" => self.measure.enter(&anchors),
            _ => false,
        }
    }

    /// The measure as the page draws it over the canvas, JSON `{a, b, text, color, ground}`:
    /// each point where the frame last drawn shows it, in frame px, or null; the readout's
    /// line; and the look's accent and ground. `null` while the tool is off.
    pub fn measure_shown(&self) -> String {
        use deep_canvas_scene3d::measure;
        let (Some(p), Some(scene)) = (self.played.as_ref(), self.measured.as_ref()) else {
            return "null".into();
        };
        let [a, b] = measure::shown(&self.measure, scene);
        let readout = self.measure.readout(p.document(), None);
        let role = |name: &str| p.look.light.get(name).copied();
        let hex = |[r, g, b]: [u8; 3]| format!("#{r:02x}{g:02x}{b:02x}");
        let color = role("accent").or(role("ink")).unwrap_or([0; 3]);
        json!({"a": a, "b": b, "text": readout.as_ref().map(measure::label),
               "color": hex(color), "ground": hex(role("ground").unwrap_or([255; 3]))})
        .to_string()
    }
}

#[cfg(feature = "full")]
#[wasm_bindgen]
impl Player {
    pub fn follow(&mut self, entity: &str, distance: &str, reduced_motion: bool) -> bool {
        use deep_canvas::scope::follow::{Distance, Settings};
        let (Some(p), Some(distance)) = (self.played.as_ref(), Distance::parse(distance)) else {
            return false;
        };
        let doc = p.document();
        let controls = doc.get("controls").and_then(Value::as_object);
        let settings = controls
            .into_iter()
            .flat_map(|c| c.values())
            .find_map(Settings::of)
            .unwrap_or_default();
        let t = p.t();
        let Some(scene) = self.scene_shown() else {
            return false;
        };
        let bounds = deep_canvas_scene3d::follow::meshes(&scene);
        let Some(seen) = deep_canvas_scene3d::follow::sighted(&bounds, entity) else {
            return false;
        };
        let Some((_, view)) = self.viewing() else {
            return false;
        };
        let on = view.follow(entity, settings.at(distance), t, reduced_motion, seen);
        self.follow_step();
        on
    }

    pub fn unfollow(&mut self) {
        if let Some(view) = self.view.as_mut() {
            view.unfollow();
        }
    }
}

fn viewed_size(doc: &Value) -> [u16; 2] {
    let dim = |i: usize| doc["size"][i].as_f64().unwrap_or(1.0).clamp(1.0, 8192.0) as u16;
    [dim(0), dim(1)]
}

#[cfg(feature = "full")]
impl Player {
    fn scene_shown(&mut self) -> Option<deep_canvas_scene3d::scene::Scene> {
        let p = self.played.as_ref()?;
        let draw = self
            .draw
            .get_or_insert_with(|| crate::draw::Draw::new(self.store.clone()));
        draw.evaluated(p, p.document(), viewed_size(p.document()))
            .map(|(scene, _)| scene)
    }

    fn follow_step(&mut self) {
        if self.view.as_ref().and_then(|v| v.following()).is_none() {
            return;
        }
        let t = self.played.as_ref().map_or(0, Played::t);
        let scene = self.scene_shown();
        if let Some((_, view)) = self.viewing() {
            match scene {
                Some(scene) => deep_canvas_scene3d::follow::step(view, &scene, t),
                None => view.follow_seen(t, None, &[]),
            }
        }
    }

    fn frame_copy(&mut self) -> bool {
        if let Some(hosted) = self.hosted.as_mut() {
            let (Some(shown), Some(p)) = (hosted.copy_frame(), self.played.as_mut()) else {
                return false;
            };
            let fresh = p.copy_shown() != Some(shown);
            let arrays = std::cell::Cell::new(fresh.then(|| hosted.copy_arrays()).flatten());
            p.frame_copy(shown, &|| arrays.take());
            return true;
        }
        let net = &self.net;
        let shown = net.as_ref().and_then(crate::net::Match::copy_frame);
        let (Some(shown), Some(p)) = (shown, self.played.as_mut()) else {
            return false;
        };
        p.frame_copy(shown, &|| {
            net.as_ref().and_then(crate::net::Match::copy_arrays)
        });
        true
    }

    /// The piece's document, when it offers the measure tool.
    fn offers_measure(&self) -> Option<&Value> {
        let doc = self.played.as_ref()?.document();
        deep_canvas_scene3d::measure::Tool::offered(doc).then_some(doc)
    }
}

/// #549: the piece's match (Net: relay and Join). The page draws the prompt and owns the
/// connection, the viewer's browser's own; what it says and reads comes from here.
#[cfg(feature = "full")]
#[wasm_bindgen]
impl Player {
    /// The Join prompt as the page draws it, `{state, relay, players, refused, text}`; `null`
    /// for a piece that declares no relay.
    pub fn join_prompt(&self) -> String {
        if let Some(hosted) = &self.hosted {
            return hosted.prompt().to_string();
        }
        self.net
            .as_ref()
            .map_or(Value::Null, crate::net::Match::prompt)
            .to_string()
    }

    /// A person clicked Join: `link` is the page's link and `drawn` 16 bytes from the browser's
    /// secure random source. `{url, step_ms}`, the connection to open, or `{}` when refused.
    pub fn join(&mut self, link: &str, drawn: Vec<u8>) -> String {
        if let Some(hosted) = self.hosted.as_mut() {
            return hosted.join(link).to_string();
        }
        let drawn: [u8; 16] = drawn.try_into().unwrap_or_default();
        self.net
            .as_mut()
            .map_or(json!({}), |n| n.join(link, drawn))
            .to_string()
    }

    /// #278: the player's own Start as the page draws it, `{state, players, text}`; `null` where
    /// it shows none.
    pub fn start_prompt(&self) -> String {
        self.net
            .as_ref()
            .map_or(Value::Null, crate::net::Match::start_prompt)
            .to_string()
    }

    /// #278: a person clicked Start: `drawn` is 16 bytes from the browser's secure random source.
    /// What to send the relay, empty when there is nothing.
    pub fn press_start(&mut self, drawn: Vec<u8>) -> String {
        let drawn: [u8; 16] = drawn.try_into().unwrap_or_default();
        self.net
            .as_mut()
            .map_or(String::new(), |n| n.press_start(drawn))
    }

    /// A control message from the relay: `{send}`, `{close}` or `{}`.
    pub fn net_control(&mut self, text: &str, now_ms: f64) -> String {
        if let Some(hosted) = self.hosted.as_mut() {
            return hosted.control(text, now_ms).to_string();
        }
        self.net
            .as_mut()
            .map_or(json!({}), |n| n.control(text, now_ms))
            .to_string()
    }

    /// A frame another copy of the match sent.
    pub fn net_receive(&mut self, frame: Vec<u8>, now_ms: f64) {
        if let Some(n) = self.net.as_mut() {
            n.receive(&frame, now_ms);
        }
        if let Some(hosted) = self.hosted.as_mut() {
            hosted.receive(&frame, now_ms);
        }
    }

    /// #551: a person's key while the match plays; whether it made an entry.
    pub fn net_key(&mut self, key: &str) -> bool {
        self.net.as_mut().is_some_and(|n| n.key(key))
            || self.hosted.as_mut().is_some_and(|h| h.key(key))
    }

    /// The page's tick: the frame to send, empty when there is none.
    pub fn net_tick(&mut self, now_ms: f64) -> Vec<u8> {
        self.net.as_mut().map_or(Vec::new(), |n| n.tick(now_ms))
    }

    pub fn host_hello(&mut self, now_ms: f64) -> String {
        self.hosted
            .as_mut()
            .map_or(String::new(), |h| h.hello(now_ms))
    }

    pub fn host_tick(&mut self, now_ms: f64) -> String {
        self.hosted
            .as_mut()
            .map_or(String::new(), |h| h.tick(now_ms))
    }

    /// #277: what the copy has to send beside its frames: `{controls: [text], frames: [hex]}`.
    pub fn net_sends(&mut self) -> String {
        self.net
            .as_mut()
            .map_or(
                json!({"controls": [], "frames": []}),
                crate::net::Match::sends,
            )
            .to_string()
    }

    /// #277: the page is about to be hidden, or shows again: the frame to send now, if any.
    pub fn net_visible(&mut self, hidden: bool, now_ms: f64) -> Vec<u8> {
        self.net
            .as_mut()
            .map_or(Vec::new(), |n| n.visible(hidden, now_ms))
    }

    /// #277: a planted web copy the page names, before its match starts.
    pub fn net_plant(&mut self, name: &str) {
        if let Some(n) = self.net.as_mut() {
            n.plant(name);
        }
    }

    /// The connection ended.
    pub fn net_disconnected(&mut self) {
        if let Some(n) = self.net.as_mut() {
            n.disconnected();
        }
        if let Some(hosted) = self.hosted.as_mut() {
            hosted.disconnected();
        }
    }

    pub fn net_overlay(&mut self, now_ms: f64) -> String {
        if let Some(hosted) = self.hosted.as_mut() {
            return hosted.overlay(now_ms).to_string();
        }
        let rows = self.net.as_ref().map_or(json!([]), |n| n.overlay(now_ms));
        rows.to_string()
    }

    pub fn net_moved(&self) -> bool {
        let shown = (self.net.as_ref().and_then(crate::net::Match::copy_frame)).or_else(|| {
            self.hosted
                .as_ref()
                .and_then(crate::net::Hosted::copy_frame)
        });
        shown.is_some() && shown != self.played.as_ref().and_then(Played::copy_shown)
    }

    /// The player this copy waits for, once it has waited 0.25 s; 0 when none.
    pub fn net_waiting(&self, now_ms: f64) -> u8 {
        self.net.as_ref().map_or(0, |n| n.waiting(now_ms))
    }

    /// Whether the match ended or its Join was refused, so the page closes its connection.
    pub fn net_ended(&self) -> bool {
        self.net.as_ref().is_some_and(crate::net::Match::ended)
            || self.hosted.as_ref().is_some_and(crate::net::Hosted::ended)
    }

    /// #280: net.budget's web part: the document and the track recorded before the match by
    /// their files' SHA-256, and `request` (`{track, steps, len, window, frame_ms, from_step}`);
    /// the match's stepping measured here, five runs after a warm-up, as the app measures its own.
    pub fn net_budget(&self, doc: &str, track: &str, request: &str) -> Result<String, JsValue> {
        let text = |sha: &str| {
            self.files
                .get(sha)
                .ok_or_else(|| fail(format!("the page gave no file {sha}")))
        };
        let doc: Value = serde_json::from_slice(text(doc)?).map_err(fail)?;
        let track: Value = serde_json::from_slice(text(track)?).map_err(fail)?;
        let track = track["entries"].as_array().cloned().unwrap_or_default();
        let request: Value = serde_json::from_str(request).map_err(fail)?;
        let files = &self.files;
        let read = |sha: &str| files.get(sha).cloned();
        Ok(crate::net::budget(self.sealed, &doc, &track, &read, &request).to_string())
    }
}

/// What this player is, as JSON: the core's version, its sealed module set's digest and runtime
/// digest, and the canvas modules it carries. The build records it beside the player's bytes.
#[wasm_bindgen]
pub fn about() -> Result<String, JsValue> {
    let sealed = crate::seal::sealed().map_err(fail)?;
    let modules: Vec<&str> = sealed.modules.iter().map(|m| m.name.as_str()).collect();
    Ok(json!({"core_version": deep_canvas::registry::CORE_VERSION, "set_digest": sealed.set_digest,
              "runtime_digest": sealed.runtime_digest, "modules": modules})
    .to_string())
}

impl Player {
    fn staged(&self, doc: &Value, track: &[Value]) -> Result<(Played, crate::draw::Draw), String> {
        let read = |sha: &str| self.files.get(sha).cloned();
        let played = Played::new(self.sealed, doc, track, &read, look_of(doc, &read))?;
        #[allow(unused_mut)]
        let mut draw = crate::draw::Draw::new(self.store.clone());
        #[cfg(feature = "full")]
        {
            draw.look = Some(look3_of(doc, &played.look, &read)?);
        }
        Ok((played, draw))
    }
}

/// The look the document names by asset, read from the bundle, else the shipped clean look:
/// resolved as the app resolves a document's look.
fn look_of(doc: &Value, read: &dyn Fn(&str) -> Option<Vec<u8>>) -> Look {
    let bundled = bundled();
    let own = || -> Option<Look> {
        let def: Value = serde_json::from_slice(&read(look_asset(doc)?)?).ok()?;
        let binds = doc
            .get("status_bindings")
            .and_then(Value::as_object)
            .is_some_and(|b| !b.is_empty());
        let at = if binds {
            look::Distance::Everywhere
        } else {
            look::Distance::WhereStatusShows
        };
        look::resolve_in(&def, &bundled, at).ok()
    };
    own().unwrap_or_else(|| {
        let def = look::shipped("clean").expect("the clean look ships");
        look::resolve(&def, &bundled).expect("the clean look resolves")
    })
}

fn bundled() -> Vec<&'static str> {
    deep_text::FACES.iter().map(|f| f.file).collect()
}

fn look_asset(doc: &Value) -> Option<&str> {
    let name = doc.pointer("/look/asset")?.as_str()?;
    let id = name.split('@').next()?;
    doc.pointer(&format!("/assets/{id}/sha256"))?.as_str()
}

#[cfg(feature = "full")]
fn look3_of(
    doc: &Value,
    flat: &Look,
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Look3, String> {
    let three = deep_canvas_scene3d::scene::has_3d(doc);
    if !three || doc.pointer("/look/asset").is_none() {
        return Ok(Look3::from_roles(flat.light.clone()));
    }
    let unfit = |code: &str| format!("{code}: look/asset");
    let bytes = look_asset(doc)
        .and_then(read)
        .ok_or_else(|| unfit("asset_missing"))?;
    let def = serde_json::from_slice(&bytes).map_err(|_| unfit("bad_look"))?;
    deep_canvas_scene3d::dress::dress(doc, def, &bundled(), read)
        .map(|d| d.look)
        .map_err(unfit)
}

/// The document's markers (of `kind` when given) in time order, each time read as the document's
/// times are.
fn markers(doc: &Value, kind: Option<&str>) -> Vec<(String, i64)> {
    let mut out: Vec<(String, i64)> = doc
        .get("markers")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, m)| kind.is_none_or(|k| m.get("kind").and_then(Value::as_str) == Some(k)))
        .filter_map(|(id, m)| Some((id.clone(), deep_canvas_media::doc::time(doc, m.get("t"))?)))
        .collect();
    out.sort_by_key(|(id, t)| (*t, id.clone()));
    out
}
