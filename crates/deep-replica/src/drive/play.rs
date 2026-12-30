//! Issue #184: the replica's play mode. `{"call": "play", ...}` plays a piece headless on its own virtual clock, a step
//! at a time, with a bot's entries on its input track as the writer `bot`, and answers the recorded track by hash, the
//! values at the paths asked for at each step, any trap, each step's time and fuel, the step ceilings, the piece's
//! full-state hash at every checkpoint and at the end, and the frames asked for (`deep_logic::play`). Each call is a
//! fresh copy of the piece; nothing carries from one call to the next, and it needs no launched window. While it
//! plays, the process runs at background priority, as the checks process does.
//!
//! A play with `probe` (#1048) plays the run's track once instead and, at each step asked for, tests each entry in a
//! throwaway copy of the state the run reached there (`deep_logic::probe`), for rules.legal and logic.edges.
//!
//! The piece is the logic module's piece (`piece`: seed, class, controls, items) or a canvas document (`document`),
//! each program from `assets` (`{sha256: base64}`) or the evidence store at `evidence`. A frame is the replica's
//! render of the piece's state at that step: each logic item's arrays as bands of grey squares, one byte a square,
//! kept at `<out>/frames/<sha256>.png` and named by its hash. A frame shows what happened; it never decides anything.

use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use deep_canvas::document::{elements_in, entries_in};
use deep_logic::play::{piece_of, play_bound, Bound, Plants};
use deep_logic::world::World;
use image::{GrayImage, ImageFormat, Luma};
use serde_json::{json, Value};

use super::{fail, sha256, Fail, Plant};

mod seen;

/// A frame's size in pixels.
const SIZE: (u32, u32) = (640, 360);
/// Each byte of the state is a square this many pixels wide, `ROW` to a band.
const CELL: u32 = 10;
const ROW: usize = (SIZE.0 / CELL) as usize;
const RECORDING_FPS: u16 = 2;

/// The call's piece, and its programs by hash: inline `assets`, the piece's own, or the evidence store.
pub(super) struct Stored {
    piece: Value,
    inline: Value,
    own: Value,
    pub(super) evidence: Option<PathBuf>,
}

impl Stored {
    fn of(call: &Value) -> Result<Stored, Fail> {
        let piece = match (call.get("piece"), call.get("document")) {
            (Some(p), None) => p.clone(),
            (None, Some(d)) => piece_of(d)
                .ok_or_else(|| fail("refused", "the document has no logic item to play"))?,
            _ => return Err(fail("bad_input", "play takes a document or a piece")),
        };
        Ok(Stored::new(call, piece))
    }

    pub(super) fn new(call: &Value, piece: Value) -> Stored {
        Stored {
            inline: call.get("assets").cloned().unwrap_or(json!({})),
            own: piece.get("assets").cloned().unwrap_or(json!({})),
            evidence: call
                .get("evidence")
                .and_then(Value::as_str)
                .map(PathBuf::from),
            piece,
        }
    }

    pub(super) fn get(&self, sha: &str) -> Option<Vec<u8>> {
        if let Some(b) = self
            .inline
            .get(sha)
            .or_else(|| self.own.get(sha))
            .and_then(Value::as_str)
        {
            return B64.decode(b).ok();
        }
        let root = self
            .evidence
            .as_ref()
            .filter(|_| sha.len() == 64 && sha.is_ascii())?;
        std::fs::read(root.join(&sha[..2]).join(&sha[2..])).ok()
    }
}

/// #552's planted lone piece's bits: 64 from the platform's secure random source.
fn secure_u64() -> u64 {
    use std::io::Read as _;
    let mut b = [0u8; 8];
    let _ = std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b));
    u64::from_le_bytes(b)
}

/// A refusal from the play mode as the drive's failure, with what it names: an undeclared
/// control, a play interface's missing name (#555) or an action it doesn't declare.
fn refusal(e: Value) -> Fail {
    let code = e
        .get("code")
        .and_then(Value::as_str)
        .unwrap_or("refused")
        .to_string();
    let what = e.get("what").map_or_else(
        || e.to_string(),
        |w| w.as_str().map_or_else(|| w.to_string(), str::to_string),
    );
    ["control", "name", "action"]
        .iter()
        .fold(fail(&code, what), |f, k| match e.get(*k) {
            Some(v) => f.with(k, v.clone()),
            None => f,
        })
}

fn shaped_sticks(call: &Value, piece: &Value, plant: Option<Plant>) -> Result<Value, Fail> {
    let mut call = call.clone();
    let bots = match call.pointer_mut("/bot/local") {
        Some(Value::Array(bots)) => bots.iter_mut().collect(),
        _ => Vec::from_iter(call.get_mut("bot")),
    };
    let keys = bots.into_iter().filter_map(|bot| {
        let keys = bot.pointer_mut("/policy/keys")?;
        keys.as_object_mut()
    });
    for (control, pairs) in keys.flat_map(|keys| keys.iter_mut()) {
        for v in pairs
            .as_array_mut()
            .into_iter()
            .flatten()
            .filter_map(|pair| pair.get_mut(1))
        {
            let Some(full) = v.get("full").and_then(Value::as_array) else {
                continue;
            };
            let named = v.get("stick").and_then(Value::as_str).unwrap_or("");
            let shaped = (|| {
                let of = ["left", "right"].iter().position(|s| *s == named)?;
                let full = [full.first()?.as_f64()?, full.get(1)?.as_f64()?];
                let declared = piece.pointer(&format!("/controls/{control}"))?;
                let spec = deep_canvas_input::actions::Spec::of(piece, control, declared)?;
                let stick = spec.sticks[of]?;
                let edge = stick.outer.unwrap_or(1.0);
                let shaper = match plant {
                    Some(Plant::ShaperIgnoresOuter) => deep_canvas_input::pads::Stick {
                        outer: stick.outer.map(|_| 1.0),
                        ..stick
                    },
                    _ => stick,
                };
                Some(shaper.shaped(full.map(|v| v.clamp(-1.0, 1.0) * edge)))
            })()
            .ok_or_else(|| {
                fail(
                    "bad_input",
                    format!(
                        "bot.policy: {v} on {control} holds a stick the control doesn't declare"
                    ),
                )
            })?;
            *v = json!({"stick": named, "x": shaped[0], "y": shaped[1]});
        }
    }
    Ok(call)
}

pub fn run(call: &Value, plant: Option<Plant>, out: &Path) -> Result<Value, Fail> {
    background();
    // #851: a play of a game shell document plays one of its journeys (Check input: shell journeys).
    if call.get("shell").is_some_and(|s| !s.is_null()) {
        return super::game_shell::run(call, plant, out).map_err(refusal);
    }
    let mut s = Stored::of(call)?;
    if let Some(p) = plant {
        super::race::planted(&mut s.piece, p);
        s.own = s.piece.get("assets").cloned().unwrap_or(json!({}));
    }
    let (piece, stored) = (&s.piece, |sha: &str| s.get(sha));
    let side = SideView::of(call, &s);
    let plants = Plants {
        drops_first_bot_entry: plant == Some(Plant::DropsFirstBotEntry),
        entry_on_change: plant == Some(Plant::EntryOnChange),
        ignores_links: plant == Some(Plant::IgnoresLinks),
        keeps_document_seed: plant == Some(Plant::KeepsDocumentSeed),
        alone_secure: (plant == Some(Plant::AloneBitsFromSecure))
            .then_some(secure_u64 as fn() -> u64),
        draw_hashes_step: plant == Some(Plant::DrawHashesStep),
        iface: deep_logic::grid_bot::Plants {
            side_pos_takes_vec3: plant == Some(Plant::SidePosTakesVec3),
            self_takes_any_number: plant == Some(Plant::SideSelfTakesAnyNumber),
        },
        party: deep_logic::party::Plants {
            plans_first_unit: matches!(
                plant,
                Some(Plant::JumperPlansUnit0 | Plant::WalkerPlansUnit0)
            ),
            writes_self: plant == Some(Plant::JumperWritesSelf),
        },
        writes_first_action: plant == Some(Plant::WritesFirstAction),
        actions_as_written: plant == Some(Plant::ActionsAsWritten),
        rereads_day: plant == Some(Plant::DailyRereadsDay),
        orders_on_primary: plant == Some(Plant::OrdersOnPrimary),
        jumper: deep_logic::jumper::Plants {
            counts_rise: plant == Some(Plant::JumperCountsRise),
            assumes_run_speed: plant == Some(Plant::JumperAssumesRunSpeed),
            jitter_by_step: plant == Some(Plant::JumperJitterByStep),
            ignores_hazards: plant == Some(Plant::JumperIgnoresHazards),
            starts_now: plant == Some(Plant::JumperStartsNow),
            keeps_copy: plant == Some(Plant::JumperKeepsCopy),
            ignores_budget: plant == Some(Plant::JumperIgnoresBudget),
            copies_unhazarded: plant == Some(Plant::JumperCopiesUnhazarded),
        },
        jumper_in_piece: plant == Some(Plant::JumperInPiece),
        walker: deep_logic::walker::Plants {
            world_axes: plant == Some(Plant::WalkerWorldStick),
            never_replans: plant == Some(Plant::WalkerNeverReplans),
            ignores_listing: plant == Some(Plant::WalkerIgnoresListing),
            presses_once: plant == Some(Plant::WalkerPressesOnce),
            jitter_by_step: plant == Some(Plant::WalkerJitterByStep),
            boards_closed: plant == Some(Plant::WalkerBoardsClosedRide),
            boards_from_afar: plant == Some(Plant::WalkerBoardsFromAfar),
        },
        walker_in_piece: plant == Some(Plant::WalkerInPiece),
        roamer_writes_position: plant == Some(Plant::RoamerWritesPosition),
        driver: deep_logic::driver::Plants {
            world_axes: plant == Some(Plant::DriverWorldSteer),
            ignores_curvature: plant == Some(Plant::DriverIgnoresCurvature),
            ignores_grip_use: plant == Some(Plant::DriverIgnoresGripUse),
        },
        pilot: deep_logic::pilot::Plants {
            world_axes: plant == Some(Plant::PilotWorldAxes),
            ignores_curvature: plant == Some(Plant::PilotIgnoresCurvature),
            ignores_turn_use: plant == Some(Plant::PilotIgnoresTurnUse),
            wings_level: plant == Some(Plant::PilotWingsLevel),
        },
        playmaker: deep_logic::playmaker::Plants {
            never_plays: plant == Some(Plant::PlaymakerNeverPlays),
        },
        fighter: deep_logic::fighter::Plants {
            skips_sight: plant == Some(Plant::FighterSkipsSight),
            reaction_in_steps: plant == Some(Plant::FighterReactionInSteps),
            error_by_step: plant == Some(Plant::FighterErrorByStep),
            ignores_listing: plant == Some(Plant::FighterIgnoresListing),
        },
        live_fallback_answers: plant == Some(Plant::LiveFallbackAnswers),
        live_endpoint_unchecked: plant == Some(Plant::LiveEndpointUnchecked),
        policy_plays_legal: plant == Some(Plant::PolicyPlaysLegal),
    };
    // #1048: a play with `probe` plays the run's track once and tests entries in throwaway copies
    // of its states (`deep_logic::probe`).
    if call.get("probe").is_some_and(|p| !p.is_null()) {
        return deep_logic::probe::probe(
            piece,
            &stored,
            call,
            &deep_canvas_input::kit::edge_values,
            plants,
        )
        .map_err(refusal);
    }
    let asked: Vec<i64> = elements_in(call.get("frames"))
        .filter_map(Value::as_i64)
        .collect();
    let dir = out.join("frames");
    let seeing = seen::Seeing::of(call, &stored, dir.clone())?;
    let mut seen = Vec::new();
    let mut error = None;
    let mut frame = |k: i64, world: &World| -> Option<Value> {
        seen.extend(seeing.as_ref().and_then(|s| s.at(k, world)));
        let keep = asked.contains(&k);
        if !keep && !cfg!(feature = "test-renders-unkept-frames") {
            return None;
        }
        let png = side
            .as_ref()
            .and_then(|view| view.render(world))
            .unwrap_or_else(|| render(world));
        if !keep {
            return None;
        }
        let sha = sha256(&png);
        if let Err(e) = std::fs::create_dir_all(&dir)
            .and_then(|_| std::fs::write(dir.join(format!("{sha}.png")), &png))
        {
            error.get_or_insert(e.to_string());
        }
        Some(json!({"step": k, "sha256": sha}))
    };
    let call = &shaped_sticks(call, piece, plant)?;
    let document = call.get("document").filter(|d| !d.is_null());
    let sourced = document.map(|d| deep_physics_rapier::source::sourced(d, &stored));
    let document = sourced.as_deref();
    let vehicle = call.pointer("/play/vehicle").filter(|v| !v.is_null());
    let ride = call.pointer("/play/space/ride").filter(|v| !v.is_null());
    let seatless = plant == Some(Plant::RideGateSkipsSeat);
    let mut physics = match document {
        Some(d) => {
            super::vehicle::Physics::of(d, &call["play"], piece, seatless).map_err(refusal)?
        }
        None => None,
    };
    let mut piece = piece.clone();
    if let (Some(p), Some(d)) = (&physics, document) {
        p.fields(d, &mut piece);
    }
    let alone = physics.as_ref().is_some_and(|p| !p.reads_scene());
    let mut beside = match document.filter(|_| !alone) {
        Some(d) => deep_play::beside::Beside::of(d, &mut piece).map_err(refusal)?,
        None => None,
    };
    if let Some(p) = &mut physics {
        p.step_in_scene(beside.take());
    }
    let local = call.pointer("/bot/local").and_then(Value::as_array);
    let bot = |kind: &str| match local {
        Some(bots) => bots.iter().find(|bot| bot.get(kind).is_some()),
        None => call.get("bot"),
    };
    let bound = Bound {
        course: match (document, vehicle) {
            (Some(d), Some(_)) => {
                super::vehicle::course(d, &call["play"], bot("driver")).map_err(refusal)?
            }
            _ => None,
        },
        path: match (
            document,
            call.pointer("/play/craft").filter(|c| !c.is_null()),
        ) {
            (Some(d), Some(_)) => super::vehicle::path(d, bot("pilot")).map_err(refusal)?,
            _ => None,
        },
        rides: match (document, ride) {
            (Some(d), Some(_)) => super::vehicle::rides(d, call, bot("walker")).map_err(refusal)?,
            _ => Default::default(),
        },
        worlds: match (physics.as_mut(), beside.as_mut()) {
            (Some(p), _) => Some(p as &mut dyn deep_logic::driver::Worlds),
            (None, Some(b)) => Some(b as &mut dyn deep_logic::driver::Worlds),
            (None, None) => None,
        },
    };
    let mut reply =
        play_bound(&piece, &stored, call, plants, &mut frame, bound).map_err(refusal)?;
    if let Some(p) = &physics {
        reply["tracks"] = p.tracks();
    }
    if let Some(raced) = physics.as_ref().and_then(super::vehicle::Physics::raced) {
        reply["race"] = raced;
    }
    let piece = &piece;
    if let Some(e) = error {
        return Err(fail("blocked", format!("{}: {e}", dir.display())));
    }
    if call.get("access").is_some_and(|a| !a.is_null()) {
        reply["access"] =
            super::access::report(call, piece, &stored, &reply, out).map_err(refusal)?;
    }
    if call.get("recording").and_then(Value::as_bool) == Some(true) {
        reply["recording"] = json!(recording(&reply, &dir)?);
    }
    if !seen.is_empty() {
        reply["seen"] = Value::Array(seen.into_iter().collect::<Result<_, Fail>>()?);
    }
    Ok(reply)
}

fn recording(reply: &Value, dir: &Path) -> Result<String, Fail> {
    let kept: Vec<PathBuf> = elements_in(reply.get("frames"))
        .filter_map(|f| Some(dir.join(format!("{}.png", f.get("sha256")?.as_str()?))))
        .collect();
    if kept.is_empty() {
        return Err(fail(
            "bad_input",
            "a recording is the play's kept frames, and the play asks for none",
        ));
    }
    let apng =
        super::animated_png::animated_png(&kept, RECORDING_FPS).map_err(|e| fail("blocked", e))?;
    let sha = sha256(&apng);
    std::fs::write(dir.join(format!("{sha}.png")), &apng)
        .map_err(|e| fail("blocked", format!("{}: {e}", dir.display())))?;
    Ok(sha)
}

/// The piece's state at a step as a PNG of the frame's size: each logic item's arrays, a band of `ROW` bytes a row,
/// one grey square a byte, from the top; what doesn't fit is left out.
fn render(world: &World) -> Vec<u8> {
    let mut img = GrayImage::from_pixel(SIZE.0, SIZE.1, Luma([0]));
    let mut row = 0;
    for (_, band) in world.arrays() {
        for (i, v) in band.iter().enumerate() {
            let (x, y) = ((i % ROW) as u32 * CELL, (row + i / ROW) as u32 * CELL);
            if y + CELL > SIZE.1 {
                break;
            }
            for dy in 0..CELL {
                for dx in 0..CELL {
                    img.put_pixel(x + dx, y + dy, Luma([*v]));
                }
            }
        }
        row += band.len().div_ceil(ROW).max(1);
    }
    encoded(&img)
}

fn encoded(img: &GrayImage) -> Vec<u8> {
    let mut png = Vec::new();
    img.write_to(&mut std::io::Cursor::new(&mut png), ImageFormat::Png)
        .expect("a PNG encodes in memory");
    png
}

struct SideView {
    rows: Vec<([f64; 4], u32)>,
    regions: Vec<[f64; 4]>,
    pos: (String, String),
    half: [f64; 2],
}

const SIDE_MARGIN: f64 = 12.0;
const SIDE_HEADROOM: f64 = 1.5;

impl SideView {
    fn of(call: &Value, stored: &Stored) -> Option<SideView> {
        let side = call.pointer("/play/side")?;
        let pos = side.pointer("/units/pos")?;
        let path = pos
            .as_str()
            .or_else(|| pos.get("name").and_then(Value::as_str))?;
        let (item, array) = path.split_once('.')?;
        let level = stored.get(side.get("level")?.as_str()?)?;
        let count = u32::from_le_bytes(level.get(4..8)?.try_into().ok()?) as usize;
        if level.get(..4)? != b"SLV1" || level.len() != 8 + 40 * count {
            return None;
        }
        let number = |at: usize| f64::from_le_bytes(level[at..at + 8].try_into().expect("8 bytes"));
        let rows = (0..count)
            .map(|i| {
                let r = 8 + 40 * i;
                let class = u32::from_le_bytes(level[r + 32..r + 36].try_into().expect("4 bytes"));
                (
                    [number(r), number(r + 8), number(r + 16), number(r + 24)],
                    class,
                )
            })
            .collect();
        let boxed = |b: &Value| {
            let n = |k: &str| b.get(k).and_then(Value::as_f64);
            Some([n("x0")?, n("y0")?, n("x1")?, n("y1")?])
        };
        let regions = entries_in(side.get("regions"))
            .filter_map(|(_, b)| boxed(b))
            .collect();
        let half = |k: &str| Some(side.pointer(k)?.as_f64()? / 2.0);
        Some(SideView {
            rows,
            regions,
            pos: (item.to_string(), array.to_string()),
            half: [half("/body/w")?, half("/body/h")?],
        })
    }

    fn render(&self, world: &World) -> Option<Vec<u8>> {
        let (mut lo, mut hi) = ([f64::MAX; 2], [f64::MIN; 2]);
        for b in self
            .rows
            .iter()
            .map(|r| r.0)
            .chain(self.regions.iter().copied())
        {
            lo = [lo[0].min(b[0]), lo[1].min(b[1])];
            hi = [hi[0].max(b[2]), hi[1].max(b[3] + SIDE_HEADROOM)];
        }
        let (wide, tall) = (hi[0] - lo[0], hi[1] - lo[1]);
        if !(wide > 0.0 && tall > 0.0 && wide.is_finite() && tall.is_finite()) {
            return None;
        }
        let (w, h) = (f64::from(SIZE.0), f64::from(SIZE.1));
        let scale = ((w - 2.0 * SIDE_MARGIN) / wide).min((h - 2.0 * SIDE_MARGIN) / tall);
        let (left, bottom) = ((w - wide * scale) / 2.0, (h + tall * scale) / 2.0);
        let mut img = GrayImage::from_pixel(SIZE.0, SIZE.1, Luma([0]));
        let mut fill = |b: [f64; 4], shade: &dyn Fn(u32, u32) -> u8| {
            let x = |v: f64| (left + (v - lo[0]) * scale).round().clamp(0.0, w) as u32;
            let y = |v: f64| (bottom - (v - lo[1]) * scale).round().clamp(0.0, h) as u32;
            let (x0, y0) = (x(b[0]), y(b[3]));
            let (x1, y1) = (x(b[2]).max(x0 + 1), y(b[1]).max(y0 + 1));
            for py in y0..y1.min(SIZE.1) {
                for px in x0..x1.min(SIZE.0) {
                    img.put_pixel(px, py, Luma([shade(px, py)]));
                }
            }
        };
        for (b, class) in &self.rows {
            match class {
                0 => fill(*b, &|_, _| 96),
                1 => fill(*b, &|_, _| 176),
                2 => fill(*b, &|x, y| if y % 6 == 0 || x % 12 < 2 { 128 } else { 40 }),
                _ => fill(*b, &|x, y| if (x + y) % 4 < 2 { 224 } else { 48 }),
            }
        }
        let line = 1.5 / scale;
        for r in &self.regions {
            for edge in [
                [r[0], r[1], r[2], r[1] + line],
                [r[0], r[3] - line, r[2], r[3]],
                [r[0], r[1], r[0] + line, r[3]],
                [r[2] - line, r[1], r[2], r[3]],
            ] {
                fill(edge, &|x, y| if (x + y) % 6 < 3 { 144 } else { 0 });
            }
        }
        let item = world.piece.items.iter().position(|i| i.id == self.pos.0)?;
        for unit in world.array(item, &self.pos.1)? {
            let (Some(x), Some(y)) = (
                unit.get(0).and_then(Value::as_f64),
                unit.get(1).and_then(Value::as_f64),
            ) else {
                continue;
            };
            fill(
                [
                    x - self.half[0],
                    y - self.half[1],
                    x + self.half[0],
                    y + self.half[1],
                ],
                &|_, _| 255,
            );
        }
        Some(encoded(&img))
    }
}

/// The process at background priority, as the checks process runs (#184 criterion 14).
fn background() {
    extern "C" {
        fn setpriority(which: i32, who: u32, prio: i32) -> i32;
    }
    // PRIO_PROCESS, this process, nice 10.
    unsafe { setpriority(0, 0, 10) };
}
