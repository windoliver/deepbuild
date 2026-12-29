//! `deep-show <run | screen | live>`: JSON lines in, one JSON line out per input line, in order, exit 0
//! (`live` answers its first line, holds its window, then exits);
//! a line that can't be read, lacks a required field or names an unknown `planted` value answers
//! `{"ok":false,"code":"bad_input"}`, before anything platform-specific. The surface is the #393
//! acceptance README's: `run` plays a scenario of deep_show and `deep show` calls against the
//! hub's canvas side and answers each call; `screen` also draws the window those calls leave, by
//! band with the question card last, through GPUI's offscreen Metal renderer (macOS only; off
//! macOS it answers `{"ok":false,"code":"unsupported_platform"}`).

macro_rules! with_module {
    ($out:ident, $feature:literal, $make:expr) => {
        #[cfg(feature = $feature)]
        $out.push($make);
    };
}

mod access;
mod ask;
mod audio;
mod backends;
mod bake;
mod call_fields;
mod caption_design;
mod capture;
mod chrome;
use call_fields::{eval_rows, listed, rect, strings, strings_in};
use shipped_panels::shipped_panels;
mod clip;
mod clock;
mod costs;
mod counting;
mod data_hash;
mod defaults;
mod determinism;
mod efficiency;
mod entries;
mod evidence;
mod export;
mod extended;
mod extruded;
mod familiar;
mod fields;
mod film;
mod film_audit;
mod film_layout;
mod film_operator;
mod film_viewer;
mod films;
mod forms;
mod formula;
mod frame_cost;
mod frames;
mod function;
mod gate;
mod generated;
mod generator;
mod geometry;
mod geometry_audit;
mod golden;
mod host;
mod hub;
mod input;
mod jobs;
mod joins;
mod kept;
mod kinds;
mod kinds_word;
mod kit;
mod lengths;
mod logic;
mod maps;
mod matched;
mod math_twins;
mod mech;
mod media;
mod mixdown;
mod modes;
#[cfg(target_os = "macos")]
mod momentum;
mod narration;
mod net;
mod net_web;
mod over3d;
mod overflow;
mod packs;
mod physics;
mod picks;
mod pixels;
mod placement;
#[cfg(feature = "test-accent")]
mod planted;
mod played;
mod points;
mod ports;
mod present;
mod preview;
mod print;
mod probe;
mod processes;
mod query;
mod query_call;
use query_call::query_call;
mod registries;
mod required_dependencies;
mod retired;
mod review;
mod ring;
mod runs;
mod sandbox;
mod scene3d;
mod seams;
#[cfg_attr(windows, path = "serve_unsupported.rs")]
mod serve;
mod shaper;
mod shared;
mod shipped_panels;
mod sizes;
mod snapshot;
mod spatial;
mod spawn;
mod start_args;
mod states;
mod stepped;
mod steps;
mod terminal;
mod terrain;
#[cfg(feature = "test-machines")]
mod test_machines;
mod test_registries;
#[cfg(feature = "test-sim")]
mod test_sim;
#[cfg(feature = "test-threads")]
mod test_threads;
mod time;
mod timings;
mod tour;
mod track_call;
#[cfg(any(
    feature = "test-json",
    feature = "test-debug-digest",
    feature = "test-accent",
    feature = "test-threads",
    feature = "test-scene3d-tie-by-order",
    feature = "test-scene3d-reads-vector",
    feature = "test-data-reads-logic-array",
    feature = "test-actions-reads-logic-array"
))]
mod twins;
mod verdict;
mod video;
// #553: a match copy's media module, its voices and its audio thread.
mod voiced;
mod warps;
mod workers;

use std::collections::BTreeMap;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::time::Instant;

use deep_canvas::cost::Coefficients;
use deep_canvas::registry::{BuildSet, Fault, Module, Registry, SealError};
use deep_canvas::schedule::HashVersion;
use serde_json::{json, Map, Value};

use backends::seam_backends;
use clock::{clock_ms, clock_ns};
pub use counting::count_allocations;
use hub::{
    flicks, record_objects, Body, Call, Card, Claim, Eval, Fault as HoldFault, Hold, Include,
    Panel, PatchCall, Planted, PressPhase, Process, RecordObject, Scenario, Session, Show, Slot,
    Startup, Via,
};
use overflow::tame_overflow;
pub use overflow::OVERFLOW;
use required_dependencies::{
    logic_needs_physics, loop_registers_effects_audit, sandbox_needs_logic,
};
use shared::{Clock, CommitFault, Quota};
use start_args::{start_args, StartPlanted};

fn bad_input() -> Value {
    json!({"ok": false, "code": "bad_input"})
}

fn refused(code: &str) -> Value {
    json!({"code": code})
}

pub(crate) fn with(mut base: Value, more: Value) -> Value {
    if let (Some(base), Value::Object(more)) = (base.as_object_mut(), more) {
        base.extend(more);
    }
    base
}

/// An optional field as `read` takes it: `Some(None)` when it's absent, `None` when `read` refuses it.
pub(crate) fn optional<T>(
    value: Option<&Value>,
    read: impl FnOnce(&Value) -> Option<T>,
) -> Option<Option<T>> {
    value.map_or(Some(None), |v| read(v).map(Some))
}

/// An optional object field as a map of `parse`d entries; absent is empty.
fn entries<T>(
    input: &Map<String, Value>,
    key: &str,
    parse: impl Fn(&Map<String, Value>) -> Option<T>,
) -> Option<BTreeMap<String, T>> {
    match input.get(key) {
        None => Some(BTreeMap::new()),
        Some(v) => v
            .as_object()?
            .iter()
            .map(|(k, e)| Some((k.clone(), parse(e.as_object()?)?)))
            .collect(),
    }
}

/// An optional `[w, h]` in whole px, each one `ok` keeps; absent is `Some(None)`.
fn px_size(value: Option<&Value>, ok: impl Fn(&u16) -> bool) -> Option<Option<[u16; 2]>> {
    let Some(v) = value else {
        return Some(None);
    };
    let s: Vec<u16> = v
        .as_array()?
        .iter()
        .map(|n| n.as_u64().and_then(|n| u16::try_from(n).ok()).filter(&ok))
        .collect::<Option<_>>()?;
    Some(Some(<[u16; 2]>::try_from(s.as_slice()).ok()?))
}

/// Who a call names: a `deep_show` call's session, or a `deep show` call's peer process.
fn via(name: &str, c: &Map<String, Value>) -> Option<Via> {
    match name {
        "deep_show" => match c.get("session")? {
            Value::Null => Some(Via::Mcp(None)),
            Value::String(s) => Some(Via::Mcp(Some(s.clone()))),
            _ => None,
        },
        "deep show" => {
            let peer = c.get("peer")?.as_object()?;
            Some(Via::Cli(
                peer.get("pid")?.as_u64()?,
                peer.get("start")?.as_i64()?,
            ))
        }
        _ => None,
    }
}

/// Who a call acts as: an agent's session or `deep show` from a process tree, or no one.
fn acting(c: &Map<String, Value>) -> Option<Option<Via>> {
    match (c.get("session"), c.get("peer")) {
        (None, None) => Some(None),
        (Some(_), None) => Some(Some(via("deep_show", c)?)),
        (None, Some(_)) => Some(Some(via("deep show", c)?)),
        _ => None,
    }
}

fn call(c: &Map<String, Value>) -> Option<Call> {
    let name = c.get("call")?.as_str()?;
    if let Some(g) = gate::parse_call(name, c) {
        return Some(Call::Gate(Box::new(g)));
    }
    if let Some(p) = present::parse_call(name, c) {
        return Some(Call::Present(p));
    }
    if let Some(p) = ports::parse_call(name, c) {
        return Some(Call::Ports(Box::new(p)));
    }
    if let Some(h) = input::hands::session::parse_call(name, c) {
        return Some(Call::Ring(Box::new(ring::RingCall::Hands(Box::new(h)))));
    }
    let doc = || Some(c.get("doc")?.as_str()?.to_string());
    let time = |key: &str, default: i64| -> Option<i64> {
        match c.get(key) {
            None => Some(default),
            Some(t) => flicks(t.as_str()?),
        }
    };
    let flag = |k: &str| match c.get(k) {
        None => Some(false),
        Some(b) => b.as_bool(),
    };
    match name {
        "revisions" => return Some(Call::Revisions(doc()?)),
        "track" => {
            return Some(Call::Track {
                doc: doc()?,
                load: optional(c.get("load"), |l| l.as_array().cloned())?,
            })
        }
        "session" => {
            return Some(Call::Session {
                doc: doc()?,
                set: c.get("set").cloned().filter(Value::is_object),
            })
        }
        "close" => return Some(Call::Close(doc()?)),
        "session_table" => return Some(Call::SessionTable),
        "review_kit" | "kit_run" => return review::parse_call(name, c).map(Call::Review),
        "encode_qualify" => return Some(Call::EncodeQualify(c.get("tool")?.as_str()?.to_string())),
        "frame_hash" | "frame_planes" => {
            let frames = c.get("frames")?.as_array()?.iter().map(|f| {
                let size = f.get("size")?.as_array().filter(|a| a.len() == 2)?;
                let w = u32::try_from(size[0].as_u64()?).ok()?;
                let h = u32::try_from(size[1].as_u64()?).ok()?;
                Some(([w, h], f.get("bytes")?.as_str()?.to_string()))
            });
            let frames = frames.collect::<Option<_>>()?;
            let software = match c.get("adapter") {
                None => false,
                Some(a) => a.as_str()? == "software",
            };
            return Some(match name {
                "frame_hash" => Call::FrameHash { frames, software },
                _ => Call::FramePlanes { frames, software },
            });
        }
        "pixel_hash" => {
            let frames = c.get("frames")?.as_array()?.iter().map(|f| {
                let size = f.get("size")?.as_array().filter(|a| a.len() == 2)?;
                let w = u32::try_from(size[0].as_u64()?).ok()?;
                let h = u32::try_from(size[1].as_u64()?).ok()?;
                let format = deep_gpu::pixel_hash::Format::named(f.get("format")?.as_str()?)?;
                Some(([w, h], format, f.get("bytes")?.as_str()?.to_string()))
            });
            return Some(Call::PixelHash(frames.collect::<Option<_>>()?));
        }
        "cross_machine" => {
            let a = c.get("audio")?.as_array().filter(|a| a.len() == 2)?;
            return Some(Call::CrossMachine([
                a[0].as_str()?.to_string(),
                a[1].as_str()?.to_string(),
            ]));
        }
        // #1250: ⌘⇧C, Save clip's default key, and the player controls as actions.
        "input" if clip::action_of(c.get("event")?).is_some() => {
            return Some(Call::Clip {
                panel: c.get("panel")?.as_str()?.to_string(),
                action: clip::action_of(c.get("event")?)??,
            })
        }
        "clips" => return Some(Call::Clips(c.get("panel")?.as_str()?.to_string())),
        "presented" if c.contains_key("indices") => {
            return Some(Call::PresentedIndices(
                c.get("panel")?.as_str()?.to_string(),
                c.get("indices")?.get("from")?.as_i64()?,
            ))
        }
        "input" => {
            return Some(Call::Input {
                panel: c.get("panel")?.as_str()?.to_string(),
                event: input::event(c.get("event")?)?,
                t: optional(c.get("event")?.get("t"), Value::as_i64)?,
                gesture: Box::new(points::gesture_of(c)?),
            })
        }
        "scope" => return input::front::scope_call(c),
        "presented" | "camera_paths" => return input::follow::presented_call(name, c),
        "pop_out" => {
            return Some(Call::PopOut {
                panel: c.get("panel")?.as_str()?.to_string(),
                display: c.get("display")?.as_str()?.to_string(),
                serial: optional(c.get("serial"), Value::as_u64)?,
                full_screen: optional(c.get("full_screen"), Value::as_bool)?.unwrap_or(false),
                agent: acting(c)?.is_some(),
            })
        }
        "move_window" => {
            return Some(Call::MoveWindow {
                window: c.get("window")?.as_str()?.to_string(),
                rect: rect(c.get("rect"))?,
                agent: acting(c)?.is_some(),
            })
        }
        "activate" | "thermal" | "hide_window" | "frontmost" | "tick" => {
            let report = placement::parse_report(name, c)?;
            return Some(Call::Report(report, acting(c)?.is_some()));
        }
        "test_window" => {
            c.get("id")?.as_str()?;
            match c.get("rect")? {
                Value::Null => {}
                r => {
                    rect(Some(r))?;
                }
            }
            return Some(Call::TestWindow);
        }
        "window_caps" => return Some(Call::WindowCaps),
        "windows" => return Some(Call::Windows),
        "layout" => return Some(Call::Layout),
        "card" | "pointer_lock" => return Some(Call::held(name)),
        "press" => {
            if c.get("source")?.as_str()? != "hid" {
                return None;
            }
            return Some(Call::Press {
                t: c.get("t")?.as_i64().filter(|t| *t >= 0)?,
                phase: match c.get("phase")?.as_str()? {
                    "down" => PressPhase::Down,
                    "up" => PressPhase::Up,
                    "repeat" => PressPhase::Repeat,
                    _ => return None,
                },
                option: c.get("option")?.as_str()?.to_string(),
            });
        }
        "rearm" => {
            let on = c.get("on")?.as_str()?;
            if ![
                "content",
                "move",
                "resize",
                "occluded",
                "display",
                "activation",
            ]
            .contains(&on)
            {
                return None;
            }
            return Some(Call::Rearm(on.to_string()));
        }
        "see" => return Some(Call::See(c.get("panel")?.as_str()?.to_string())),
        "view" => return Some(Call::View(c.get("panel")?.as_str()?.to_string())),
        "viewer" => return Some(Call::Viewer(c.get("panel")?.as_str()?.to_string())),
        "ask" => {
            let pointer = optional(c.get("pointer"), input::point)?;
            return Some(Call::Ask {
                panel: c.get("panel")?.as_str()?.to_string(),
                session: c.get("session")?.as_str()?.to_string(),
                words: c.get("words")?.as_str()?.to_string(),
                pointer,
            });
        }
        "messages" => return Some(Call::Messages(c.get("session")?.as_str()?.to_string())),
        "render_back" => {
            return Some(Call::RenderBack {
                session: c.get("session")?.as_str()?.to_string(),
                doc: doc()?,
                // #140: `t` in flicks, or the time grammar's text; at 0 when it is left out.
                t: match c.get("t") {
                    None => Some(0),
                    Some(Value::String(text)) => hub::flicks(text),
                    Some(t) => t.as_i64(),
                }
                .filter(|t| *t >= 0)?,
                rev: c.get("rev")?.as_u64()?,
                size: px_size(c.get("size"), |n| *n > 0)?,
                probes: probe::parse(c)?,
            });
        }
        "screen" => return Some(Call::Screen),
        "registry" => return Some(Call::Registry),
        "export_plan" => return Some(Call::ExportPlan),
        "geometry" | "projected" => return geometry::projected::call(name, c),
        "kinds" => return Some(Call::KindSchemas),
        "spatial" => return spatial::parse(c).map(|s| Call::Spatial(Box::new(s))),
        "logic" | "open_save" | "corpus_run" => return picks::call(c),
        "terrain_rays" => return terrain::parse(c).map(|r| Call::TerrainRays(Box::new(r))),
        "physics_bake" => return physics::parse(c).map(|b| Call::PhysicsBake(Box::new(b))),
        "steps" => return steps::parse(c).map(|s| Call::Steps(Box::new(s))),
        "world" => return points::parse_world(c).map(|(doc, world)| Call::World { doc, world }),
        "play_bake" => {
            return points::parse_world(c).map(|(doc, world)| Call::PlayBake { doc, world })
        }
        "match" | "play_match" | "lobby" | "sockets" | "replay" | "serve" | "server_replay"
        | "host_clients" | "visibility_leak" => return net::parse(name, c),
        "packs" => return Some(Call::Packs),
        "install_pack" => {
            return Some(Call::InstallPack {
                id: c.get("id")?.as_str()?.to_string(),
                dir: PathBuf::from(c.get("dir")?.as_str()?),
                session: optional(c.get("session"), |s| Some(s.as_str()?.to_string()))?,
            })
        }
        "uninstall_pack" => {
            return Some(Call::UninstallPack {
                id: c.get("id")?.as_str()?.to_string(),
                version: c.get("version")?.as_str()?.to_string(),
            })
        }
        "registries" => return Some(Call::Registries),
        // #490: the closed function list's point and interval forms, and their search.
        "fn" => return Some(Call::Fn(Box::new(c.clone()))),
        // #225: a vector field's integrated streams alone.
        "streams" => {
            return Some(Call::Streams {
                doc: doc()?,
                item: c.get("item")?.as_str()?.to_string(),
            })
        }
        // #225: a vector field's streams, arrows and flow windows at t.
        "vector_field" => {
            return Some(Call::VectorField {
                doc: doc()?,
                item: c.get("item")?.as_str()?.to_string(),
                t: optional(c.get("t"), |t| crate::time::eval_time(Some(t)))?,
            })
        }
        "path" => {
            return Some(Call::Path {
                doc: doc()?,
                item: c.get("item")?.as_str()?.to_string(),
                t: optional(c.get("t"), |t| crate::time::eval_time(Some(t)))?,
            })
        }
        // #412: deep_kinds checks its own fields, so each refusal is error@2 at its path. It arrives on
        // the clock at `arrives`, never one of its fields (#1718), so the check never sees it.
        "deep_kinds" => {
            let mut args = c.clone();
            args.remove("arrives");
            // #548: a number `at` is its arrival, as `arrives` is.
            if args.get("at").is_some_and(Value::is_number) {
                args.remove("at");
            }
            return Some(Call::Kinds(Value::Object(args)));
        }
        "sandbox" => return Some(Call::Sandbox),
        "piece_checks" | "compiles" | "heap_asked" | "motion_compiles" | "font_collections" => {
            return Some(Call::Count(name.into()))
        }
        "provided" => return Some(Call::Provided(c.get("doc")?.as_str()?.to_string())),
        "validate" => {
            return Some(Call::Validate {
                layout: c.get("layout")?.as_str()?.to_string(),
                path: PathBuf::from(c.get("path")?.as_str()?),
            })
        }
        "resolve" if c.get("registry").is_some() => {
            return Some(Call::Lookup {
                doc: doc()?,
                registry: c.get("registry")?.as_str()?.to_string(),
                name: c.get("name")?.as_str()?.to_string(),
                runs: optional(c.get("runs"), |n| {
                    n.as_u64().filter(|n| (1..=100_000).contains(n))
                })?
                .unwrap_or(0) as usize,
            })
        }
        "costs" => return Some(Call::Costs),
        "migrate" => return Some(Call::Migrate(hash_named(c.get("to")?.as_str()?)?)),
        // #1901: the fingerprint kept output is keyed by, a kept draw, and the padded key input.
        "fingerprint" => return Some(Call::Fingerprint),
        "ship" => {
            return Some(Call::Ship {
                bundle: c.get("bundle")?.as_str()?.to_string(),
                chrome: c.get("chrome")?.as_str()?.to_string(),
            })
        }
        "footprint" => return Some(Call::Footprint),
        "draw" => {
            let output = c.get("output")?.as_str()?;
            return Some(Call::Draw {
                doc: doc()?,
                t: crate::time::eval_time(c.get("t"))?,
                output: kept::OUTPUTS.into_iter().find(|o| *o == output)?,
            });
        }
        "padded_key" => {
            let seeds = c.get("seeds")?.as_array().filter(|s| s.len() == 2)?;
            return Some(Call::PaddedKey {
                fields: c.get("fields")?.as_u64()?,
                seeds: [seeds[0].as_u64()?, seeds[1].as_u64()?],
            });
        }
        "keys" => {
            return Some(Call::Keys {
                doc: doc()?,
                runs: c.get("runs")?.as_u64().filter(|n| (1..=1000).contains(n))? as usize,
            })
        }
        "fixtures" => return Some(Call::Fixtures),
        "seam_suite" => return seams::parse(c),
        "relay_client" => return seams::parse_client(c),
        "schedule" => return Some(Call::Schedule),
        "golden_record" | "golden_verify" => {
            return golden::parse(name, c).map(Call::RuntimeGolden)
        }
        "rate" | "time" | "export" | "receipt" | "play" | "determinism" => {
            return crate::time::parse_call(name, c)
        }
        "eval" => {
            return Some(Call::Eval(Box::new(Eval {
                debug_text: flag("debug_text")?,
                doc: doc()?,
                t: crate::time::eval_time(c.get("t"))?,
                view: frames::view_of(c)?,
                clean: flag("clean")?,
                perturb: optional(c.get("perturb"), |p| Some(p.as_str()?.to_string()))?,
                pixels: flag("pixels")?,
                film: flag("film")?,
                size: px_size(c.get("size"), |_| true)?,
                arrays: optional(c.get("arrays"), query::names)?.unwrap_or_default(),
                paths: optional(c.get("paths"), query::names)?.unwrap_or_default(),
                track: optional(c.get("track"), |t| t.as_array().cloned())?,
                data_hash: flag("data_hash")?,
                texts: flag("texts")?,
                shown: flag("shown")?,
                carried: flag("carried")?,
                full_hash: flag("full_hash")?,
                tour_pointer: flag("tour_pointer")?,
                rows: optional(c.get("rows"), eval_rows)?.unwrap_or_default(),
            })));
        }
        "play_frames" => return joins::parse(c).map(|p| Call::PlayFrames(Box::new(p))),
        "frames" => {
            let view = frames::view_of(c)?;
            let revise = optional(c.get("revise"), |r| {
                Some((
                    r.get("frame")?.as_u64()? as usize,
                    r.get("document")?.clone(),
                ))
            })?;
            return Some(Call::Frames(Box::new(crate::hub::Frames {
                doc: doc()?,
                count: c.get("count")?.as_u64()?.min(100_000) as usize,
                from: time("from", 0)?,
                step: time("step", flicks("1/60s").unwrap_or(11_760_000))?,
                paced: flag("paced")?,
                revise,
                pixels: flag("pixels")?,
                timings: flag("timings")?,
                view,
            })));
        }
        "settle" => {
            let via = match c.get("session")? {
                Value::String(s) => Via::Mcp(Some(s.clone())),
                _ => return None,
            };
            return Some(Call::Settle(Box::new(efficiency::Settle {
                via,
                doc: doc()?,
                patches: c.get("patches")?.as_array()?.clone(),
                calibrate: c.get("calibrate").and_then(Value::as_bool).unwrap_or(false),
            })));
        }
        // #854's perf lane reads the core directly, bound to no session or plug-in: the summary or a
        // paged read. Every other deep_query is #411's, the agent's or a check plug-in's.
        "deep_query" if c.get("session").is_some() || c.get("plugin").is_some() => {
            return query::pixels(c).or_else(|| query_call(c).map(Box::new).map(Call::SceneQuery));
        }
        "deep_query" => {
            let page = optional(c.get("page"), |p| {
                Some((
                    p.get("limit")?.as_u64()? as usize,
                    match p.get("after") {
                        None | Some(Value::Null) => None,
                        Some(a) => Some(a.as_str()?.to_string()),
                    },
                ))
            })?;
            return Some(Call::Query(efficiency::Query { doc: doc()?, page }));
        }
        "shaped_runs" => {
            return Some(Call::ShapedRuns(c.get("text")?.as_str()?.to_string()));
        }
        "panel" => {
            return Some(Call::Panel {
                panel: c.get("panel")?.as_str()?.to_string(),
                visible: c.get("visible")?.as_bool()?,
            })
        }
        "intern" => {
            return Some(Call::Intern {
                doc: doc()?,
                id: c.get("id")?.as_str()?.to_string(),
            })
        }
        "resolve" => {
            return Some(Call::Resolve {
                doc: doc()?,
                handle: c.get("handle")?.clone(),
            })
        }
        "batch" => {
            let source = c.get("source")?.as_str()?.to_string();
            let mut columns = BTreeMap::new();
            for (name, col) in c.get("columns")?.as_object()? {
                if col.get("dtype")?.as_str()? != "f64" {
                    return None;
                }
                let bytes = deep_canvas::base64::decode(col.get("data")?.as_str()?)?;
                let len = col.get("len")?.as_u64()? as usize;
                if len.checked_mul(8) != Some(bytes.len()) {
                    return None;
                }
                columns.insert(format!("{source}.{name}"), bytes);
            }
            return Some(Call::Batch {
                doc: doc()?,
                source,
                columns,
            });
        }
        "kit" => return Some(Call::Kit(Box::new(kit::KitCall::parse(c)?))),
        "manifest" => return Some(Call::Manifest),
        "catalog" => return Some(Call::Catalog),
        "formula" | "imported" => return formula::call(c),
        "verdict" => {
            // #1938: `against`, a verdict another run made on the claim, is an object or absent.
            let against = optional(c.get("against"), |v| v.as_object().map(|_| v.clone()))?;
            return Some(Call::Verdict(
                c.get("claim")?.as_str()?.to_string(),
                against,
            ));
        }
        "verdicts" => return Some(Call::Verdicts(c.get("claim")?.as_str()?.to_string())),
        "answer" => {
            return Some(Call::Answer {
                via: acting(c)?,
                claim: c.get("claim")?.as_str()?.to_string(),
                requirement: c.get("requirement")?.as_str()?.to_string(),
                yes: match c.get("answer")?.as_str()? {
                    "yes" => true,
                    "no" => false,
                    _ => return None,
                },
            })
        }
        "golden" => {
            return Some(Call::Golden {
                fixture: c.get("fixture")?.as_str()?.to_string(),
                backend: kit::backend(c)?,
            })
        }
        "record" => {
            return Some(Call::Record {
                via: acting(c)?,
                fixture: c.get("fixture")?.as_str()?.to_string(),
                backend: kit::backend(c)?,
            })
        }
        "goldens" => {
            return Some(Call::Goldens {
                fixture: c.get("fixture")?.as_str()?.to_string(),
            })
        }
        "decide" => {
            return Some(Call::Decide {
                via: acting(c)?,
                decision: c.get("decision")?.clone(),
            })
        }
        "corpus_record" => {
            return Some(Call::CorpusRecord {
                corpus: PathBuf::from(c.get("corpus")?.as_str()?),
                name: c.get("name")?.as_str()?.to_string(),
                document: c.get("document")?.clone(),
                times: c
                    .get("times")?
                    .as_array()?
                    .iter()
                    .map(|t| flicks(t.as_str()?))
                    .collect::<Option<_>>()?,
            })
        }
        "compare_images" => {
            return Some(Call::CompareImages {
                expected: PathBuf::from(c.get("expected")?.as_str()?),
                actual: PathBuf::from(c.get("actual")?.as_str()?),
                tolerance: c.get("tolerance")?.clone(),
            })
        }
        "by_writer" => return Some(Call::ByWriter(doc()?)),
        "history" => {
            return Some(Call::History {
                doc: doc()?,
                item: c.get("item")?.as_str()?.to_string(),
            })
        }
        "read" => {
            let as_writer = match (c.get("session"), c.get("peer")) {
                (None, None) => None,
                (Some(_), None) => Some(via("deep_show", c)?),
                (None, Some(_)) => Some(via("deep show", c)?),
                _ => return None,
            };
            return Some(Call::Read {
                doc: doc()?,
                via: as_writer,
            });
        }
        _ => {}
    }
    if let Some(t) = kit::trial::parse_call(name, c) {
        return Some(Call::Trial(Box::new(t)));
    }
    if let Some(r) = ring::parse_call(name, c) {
        return Some(Call::Ring(Box::new(r)));
    }
    if let Some(t) = terminal::parse_call(name, c) {
        return Some(Call::Term(Box::new(t)));
    }
    if let Some(t) = capture::parse_call(name, c) {
        return Some(Call::Capture(Box::new(t)));
    }
    if let Some(m) = media::parse_call(name, c) {
        return Some(Call::Media(Box::new(m)));
    }
    if let Some(m) = mixdown::parse_call(name, c) {
        return Some(Call::Mix(Box::new(m)));
    }
    if let Some(a) = audio::parse_call(name, c) {
        return Some(Call::Audio(Box::new(a)));
    }
    let via = via(name, c)?;
    let body = match (c.get("document"), c.get("patch"), c.get("undo")) {
        (Some(_), None, None) => None,
        // #427: a diagnostic mode of the current revision carries no document.
        (None, None, None) if c.contains_key("mode") => None,
        (None, Some(p), None) => Some(Body::Patch(p.clone())),
        (None, None, Some(u)) => Some(Body::Undo {
            patch: u.get("patch")?.as_str()?.to_string(),
            of: u.get("of")?.as_str()?.to_string(),
        }),
        _ => return None,
    };
    if let Some(body) = body {
        return Some(Call::Patch(Box::new(PatchCall::new(via, doc()?, body, c))));
    }
    let include = match c.get("include") {
        None => vec![Include::Issues],
        Some(v) => v
            .as_array()?
            .iter()
            .map(|i| match i.as_str()? {
                "issues" => Some(Include::Issues),
                "audit" => Some(Include::Audit),
                "timing" => Some(Include::Timing),
                "pixels" => Some(Include::Pixels),
                _ => None,
            })
            .collect::<Option<_>>()?,
    };
    let show = Box::new(Show {
        via,
        doc: c.get("doc")?.as_str()?.to_string(),
        // #427: a mode call without a document draws the current revision and mints none.
        document: match (c.get("document"), c.get("mode")) {
            (Some(d), _) => d.clone(),
            (None, Some(_)) => Value::Null,
            (None, None) => return None,
        },
        removes: strings(c.get("removes"))?,
        t: optional(c.get("t"), |t| flicks(t.as_str()?))?.unwrap_or(0),
        size: px_size(c.get("size"), |n| (1..=8192).contains(n))?,
        include,
        check: optional(c.get("check"), Value::as_bool)?.unwrap_or(false),
        dry_run: optional(c.get("dry_run"), Value::as_bool)?.unwrap_or(false),
        claim: optional(c.get("claim"), |h| Some(h.as_str()?.to_string()))?,
    });
    // #411: a diagnostic mode, one of the closed list.
    match c.get("mode") {
        None => Some(Call::Show(show)),
        Some(m) => {
            let mode = m.as_str().filter(|m| modes::owner(m).is_some())?;
            Some(Call::Mode(show, Box::new(modes::ModeArgs::read(mode, c)?)))
        }
    }
}

/// The record's objects by handle, as an input's `record` object gives them.
fn scenario(input: &Map<String, Value>) -> Option<Scenario> {
    let sessions = entries(input, "sessions", |s| {
        let p = s.get("process")?.as_object()?;
        // #402: a session's terminal, hosted by the hub or running elsewhere.
        let (runs_in, capture) = match s.get("terminal") {
            None => (None, None),
            Some(t) if t.get("hosted")?.as_bool()? => (None, None),
            Some(t) => (
                Some(t.get("runs_in")?.as_str()?.to_string()),
                optional(t.get("capture"), |c| strings(c.get("lines")))?,
            ),
        };
        Some(Session {
            thread: s.get("thread")?.as_str()?.to_string(),
            name: s.get("name")?.as_str()?.to_string(),
            process: (p.get("pid")?.as_u64()?, p.get("start")?.as_i64()?),
            runs_in,
            capture,
        })
    })?;
    let processes = listed(input.get("processes"), |p| {
        Some(Process {
            pid: p.get("pid")?.as_u64()?,
            ppid: p.get("ppid")?.as_u64()?,
            start: p.get("start")?.as_i64()?,
        })
    })?;
    let panels = entries(input, "panels", |p| {
        Some(Panel {
            rect: rect(p.get("rect"))?,
            visible: optional(p.get("visible"), Value::as_bool)?.unwrap_or(true),
            html: optional(p.get("html"), |h| Some(PathBuf::from(h.as_str()?)))?,
            // #498: a shipped panel, by its ID in the app's inventory; any other is bad input.
            shipped: optional(p.get("shipped"), |s| {
                let id = s.as_str()?;
                shipped_panels().contains(&id).then(|| id.to_string())
            })?,
        })
    })?;
    let docs = entries(input, "docs", |d| {
        Some(d.get("panel")?.as_str()?.to_string())
    })?;
    let docs_for = entries(input, "docs", |d| match d.get("for") {
        None => Some(None),
        Some(f) => Some(Some(f.as_str()?.to_string())),
    })?
    .into_iter()
    .filter_map(|(d, f)| Some((d, f?)))
    .collect();
    let quotas = entries(input, "quotas", |q| {
        let cap = |k: &str| match q.get(k) {
            None => Some(None),
            Some(v) => v.as_u64().and_then(|n| u32::try_from(n).ok()).map(Some),
        };
        let known = ["patches_per_s", "items", "msg_bytes", "docs"];
        if q.keys().any(|k| !known.contains(&k.as_str())) {
            return None;
        }
        Some(Quota {
            patches_per_s: cap("patches_per_s")?,
            items: cap("items")?,
            msg_bytes: cap("msg_bytes")?,
            docs: cap("docs")?,
        })
    })?;
    // #400: the displays connected, the first the main one; with them the clock carries no
    // refresh of its own, and the #383 `display` is theirs.
    let displays = match input.get("displays") {
        None => Vec::new(),
        Some(d) => {
            let list = d
                .as_array()?
                .iter()
                .map(|d| {
                    d.get("scale")?.as_f64().filter(|s| *s > 0.0)?;
                    d.get("color_space")?.as_str()?;
                    Some(placement::Display {
                        uuid: d.get("uuid")?.as_str()?.to_string(),
                        bounds: rect(d.get("bounds"))?,
                        refresh_hz: d
                            .get("refresh_hz")?
                            .as_i64()
                            .filter(|n| (1..=shared::FLICKS).contains(n))?,
                        next_vsync: d.get("next_vsync")?.as_i64().filter(|n| *n >= 0)?,
                        feed: optional(d.get("feed"), |f| Some(f.as_str()?.to_string()))?,
                    })
                })
                .collect::<Option<Vec<_>>>()?;
            let mut uuids = std::collections::BTreeSet::new();
            if list.is_empty()
                || input.get("display").is_some()
                || !list.iter().all(|d| uuids.insert(d.uuid.as_str()))
            {
                return None;
            }
            list
        }
    };
    let placed = input.get("layout").filter(|l| !l.is_string());
    let layout = optional(placed, |l| {
        placement::Layout::parse(l).filter(|_| !displays.is_empty())
    })?;
    let clock = match input.get("clock") {
        None => None,
        Some(c) => {
            let n = |k: &str| c.get(k)?.as_i64().filter(|n| *n >= 0);
            let refresh_hz = match (c.get("refresh_hz"), displays.is_empty()) {
                (None, false) => None,
                (Some(_), true) => Some(n("refresh_hz").filter(|n| *n > 0)?),
                _ => return None,
            };
            Some(Clock {
                refresh_hz,
                lead: n("lead")?,
                check: n("check")?,
            })
        }
    };
    // #629: a list is a replay's run record entries; an object, the record's objects by handle.
    let (record, runs) = match input.get("record") {
        Some(Value::Array(list)) => (
            BTreeMap::new(),
            list.iter()
                .map(|e| runs::entry(e).map(|_| e.clone()))
                .collect::<Option<Vec<_>>>()?,
        ),
        _ => (record_objects(input)?, Vec::new()),
    };
    let claims = entries(input, "claims", Claim::parse)?;
    let size_field = |k: &str| match input.get(k) {
        None => Some(None),
        Some(w) => {
            let r = rect(Some(&json!([0, 0, w.get(0)?, w.get(1)?])))?;
            Some(Some([r[2], r[3]]))
        }
    };
    let window = size_field("window")?;
    let display = size_field("display")?;
    let card = match input.get("card") {
        None => None,
        Some(c) => {
            // #393's reserved slot, or #400's ask, measured size and ask time, which the shell
            // places.
            let slot = match (c.get("rect"), c.get("size"), c.get("at")) {
                (Some(r), None, None) => Slot::Reserved(rect(Some(r))?),
                (None, Some(s), Some(at)) if !displays.is_empty() => {
                    let s = s.as_array().filter(|s| s.len() == 2)?;
                    let r = rect(Some(&json!([0, 0, s[0], s[1]])))?;
                    Slot::Placed {
                        ask: c.get("ask")?.as_str()?.to_string(),
                        size: [r[2], r[3]],
                        at: at.as_i64().filter(|t| *t >= 0)?,
                    }
                }
                _ => return None,
            };
            let options = c.get("options")?.as_array()?;
            Some(Card {
                question: c.get("question")?.as_str()?.to_string(),
                options: options
                    .iter()
                    .map(|o| o.get("label")?.as_str().map(str::to_string))
                    .collect::<Option<_>>()?,
                slot,
                deadline: c.get("deadline").and_then(Value::as_i64),
            })
        }
    };
    let commit_fault = match input.get("fault") {
        Some(f) if f.get("kill_after_layer_file").is_some() => Some(
            CommitFault::KillAfterLayerFile(f.get("kill_after_layer_file")?.as_str()?.to_string()),
        ),
        Some(f) if f.get("layer_file_fails").is_some() => Some(CommitFault::LayerFileFails(
            f.get("layer_file_fails")?.as_str()?.to_string(),
        )),
        _ => None,
    };
    // #105: the hub ends at this time as SIGKILL would.
    let kill_at = optional(input.get("fault").and_then(|f| f.get("kill_at")), |t| {
        t.as_i64().filter(|t| *t >= 0)
    })?;
    let fault = match input.get("fault") {
        None => None,
        Some(f) if commit_fault.is_some() || kill_at.is_some() || export::tools::faults(f) => None,
        Some(f) => Some(HoldFault {
            holds: match f.get("holds")?.as_str()? {
                "fallback_pipeline" => Hold::FallbackPipeline,
                "rebuild_queue" => Hold::RebuildQueue,
                "asset_decode" => Hold::AssetDecode,
                _ => return None,
            },
            ms: f.get("ms")?.as_u64()?,
        }),
    };
    let mut placement_planted = placement::Planted::default();
    // #420's, #453's and #535's wrong programs live in the modules' operators and deep-show.
    let module_planted = input
        .get("planted")
        .and_then(Value::as_str)
        .filter(|p| {
            deep_canvas_scene3d::PLANTED.contains(p)
                || deep_canvas_geo::furniture::Wrong::named(p).is_some() || deep_canvas_loop::PLANTED.contains(p)
                || deep_canvas_media::PLANTED.contains(p)
                // #1732's wrong programs live in the motion module's arrangement solve.
                || deep_canvas_motion::arrange::PLANTED.contains(p) || deep_canvas_motion::relations::PLANTED.contains(p) || deep_canvas_motion::motion_readings::PLANTED.contains(p)
                || *p == deep_canvas_motion::module::UNDECLARED_KIND_ACCEPTED
                || deep_canvas_motion::module::PLANTED.contains(p)
                || deep_canvas_motion::cues::planted(p)
                || *p == deep_canvas_motion::lengths::ONE_VALUE
                || deep_canvas_marks::arrays::PLANTED.contains(p) || deep_canvas_marks::atlas::PLANTED.contains(p) || *p == spatial::HIT_READS_QUADS || *p == spatial::ROWS_WITHOUT_DRAW_PLACE || *p == spatial::ROWS_STACKED_BY_KEY || deep_canvas_marks::grid_image::PLANTED.contains(p)
                // #1967's wrong programs live in the cells module's playback and conversion, #194's in the catalog job.
                || deep_canvas_cells::recording::PLANTED.contains(p) || deep_codecs::catalog::PLANTED.contains(p)
                || deep_canvas_export::lottie::PLANTED.contains(p)
                || deep_canvas_input::rows::PLANTED.contains(p) || deep_canvas_marks::data::holds::PLANTED.contains(p) || deep_canvas_input::actions::PLANTED.contains(p) || deep_canvas_input::local::PLANTED.contains(p) || input::actions::PLANTED.contains(p) || *p == input::VIEW_SKIPS_INSTANCES
                // #540's in the input module's point control and scene3d's pointer math.
                || deep_canvas_input::point::PLANTED.contains(p) || *p == query::FRAME_SKIPS_NEEDED_OP
                // #542's in the text field and the scroll control's router.
                || deep_canvas_input::text::PLANTED.contains(p) || fields::pad::PLANTED.contains(p)
                || deep_canvas_input::scroll::PLANTED.contains(p) || deep_canvas_input::ui::PLANTED.contains(p)
                || deep_canvas_scene3d::pointer::PLANTED.contains(p) || deep_canvas_scene3d::shade::PLANTED.contains(p) || deep_canvas_physics::PLANTED.contains(p) || deep_scene3d_render::skins::PLANTED.contains(p)
                // #538's in the cells, text and motion modules.
                || *p == deep_canvas_cells::module::GRID_WRAPS_INDEX
                || deep_canvas_marks::copy::PLANTED.contains(p) || deep_canvas_marks::find::PLANTED.contains(p) || deep_canvas_marks::scene::number_marks::PLANTED.contains(p)
                || *p == deep_canvas_motion::held::FLIP_HOLDS_LAST || *p == deep_canvas_marks::in_place::SKIPS_TIMED
                // #223's in the marks2d module's warp.
                || deep_canvas_marks::warp::PLANTED.contains(p) || deep_canvas_marks::trim_twin::PLANTED.contains(p)
                || deep_net::Planted::named(p).is_some()
                // #297's in the text module's entry texts and the text control's range.
                || deep_canvas_marks::entries::planted(Some(p)) != Default::default()
                || *p == deep_canvas_marks::entries::FIT_SKIPS_ENTRIES
                || entries::PLANTED.contains(p) || frames::disclosure::PLANTED.contains(p)
                || deep_net::PLANTED.contains(p)
                || *p == deep_canvas_effects::particles::bursts::IGNORES_FOG
                // #265's trail that keeps the points a copy read from predicted steps.
                || *p == net::TRAIL_KEEPS_PREDICTED
                || net::outside::PLANTED.contains(p)
                // #225's in the data module's integrator; #2450's in its reading of axis titles.
                || *p == deep_canvas_marks::vector_field::PLANTED_EULER
                || *p == deep_canvas_marks::axes3d::TAKES_ANY_KIND
                // #548's deep_query region map that lays the reads out by name.
                || *p == logic::MAP_READS_BY_NAME
                // #466's boil and blur in deep-show's frames.
                || films::PLANTED.contains(p) || hub::dry_run::PLANTED.contains(p) || sandbox::PLANTED.contains(p) || *p == frames::VALIDATED_PER_FRAME || *p == frames::slowed::DROPS_CHILD_TIME || *p == print::PRINTS_HIDDEN_COVERAGE
                || caption_design::PLANTED.contains(p) || screen::PLANTED.contains(p) || scene3d::PLANTED.contains(p) || scene3d::finite::PLANTED.contains(p) || kit::lease::PLANTED.contains(p) || kit::waits::PLANTED.contains(p) || kit::history::PLANTED.contains(p) || packs::PLANTED.contains(p) || scene3d::degradations::PLANTED.contains(p)
                || packs::checked::PLANTED.iter().any(|(name, _)| name == p) || evidence::PLANTED.contains(p) || review::PLANTED.contains(p) || modes::atlas_cells::PLANTED.contains(p) || query::pixel_rows::PLANTED.contains(p) || export::WEB_PLANTED.contains(p) || export::shells::PLANTED.contains(p) || maps::imports::PLANTED.contains(p)
        })
        .map(str::to_string);
    // #433's wrong programs are twins of the familiar@1 pack.
    let pack_planted = input
        .get("planted")
        .and_then(Value::as_str)
        .filter(|p| familiar::PLANTED.contains(p) || math_twins::PLANTED.contains(p))
        .map(str::to_string);
    let logic_planted = crate::logic::planted(input.get("planted"))?;
    // #551: the planted rate rule is the net kind's own, read at every check this run makes.
    deep_net::kind::plant_rate_rule(module_planted.as_deref() == Some("net_rate_faster_only"));
    let planted = match input.get("planted").map(Value::as_str) {
        None => None,
        Some(_) if logic_planted.is_some() => None,
        Some(None) => return None,
        Some(Some(_)) if module_planted.is_some() || pack_planted.is_some() => None,
        Some(Some(p)) => match placement_planted.flag(p) {
            // #400's wrong programs live in the placement.
            Some(flag) => {
                *flag = true;
                None
            }
            None if export_planted(p).is_some() => export_planted(p),
            None if geometry_audit::planted(p).is_some() => geometry_audit::planted(p),
            None if physics::planted(p).is_some() => physics::planted(p),
            None if stepped::planted(p).is_some() => stepped::planted(p),
            None if clip::planted(p).is_some() => clip::planted(p),
            None if frame_cost::planted(p).is_some() => frame_cost::planted(p),
            None => Some(Planted::named(p)?),
        },
    };
    media::plant_images(planted);
    let u32_field = |k: &str| match input.get(k) {
        None => Some(None),
        Some(n) => n.as_u64().and_then(|n| u32::try_from(n).ok()).map(Some),
    };
    let epoch_start = u32_field("epoch_start")?;
    let shuffle = u32_field("shuffle")?;
    let threads = match u32_field("threads")? {
        Some(n @ 1..=64) => Some(n as usize),
        Some(_) => return None,
        None => None,
    };
    let background = listed(input.get("background"), |j| {
        let (kind, replicas) = match j.get("job")?.as_str()? {
            "playtest" => (
                "playtest",
                usize::try_from(j.get("replicas")?.as_u64()?)
                    .ok()
                    .filter(|n| *n >= 1)?,
            ),
            "bake" => ("bake", 1),
            _ => return None,
        };
        let document = j.get("document")?.clone();
        document.is_object().then_some(hub::Job {
            kind,
            replicas,
            document,
        })
    })?;
    // #855: a process keys with `hash@2` unless the scenario keys as before its migration.
    let hash = optional(input.get("hash"), |h| hash_named(h.as_str()?))?.unwrap_or(HashVersion::V2);
    let environment = match input.get("environment") {
        None => Map::new(),
        Some(e) => {
            let e = e.as_object()?;
            if e.iter()
                .any(|(k, v)| !matches!(k.as_str(), "os" | "driver") || !v.is_string())
            {
                return None;
            }
            e.clone()
        }
    };
    let list = input.get("calls")?.as_array()?;
    let calls = list
        .iter()
        .map(|c| call(c.as_object()?))
        .collect::<Option<_>>()?;
    // On the clock every call says when it arrives.
    let at = list
        .iter()
        .map(|c| {
            // deep_query's `at` is the times it reads (#411), geometry's the curve fractions it
            // reads (#441) and fn's the points (#490): on the clock each arrives at `arrives`, as
            // deep_kinds does, which takes no `at` (#1718).
            let arrives = if c.get("call") == Some(&json!("deep_query"))
                || c.get("call") == Some(&json!("geometry"))
                || c.get("call") == Some(&json!("fn"))
                || c.get("call") == Some(&json!("deep_kinds"))
            {
                "arrives"
            } else {
                "at"
            };
            // #548: a call that names no `arrives` may give its arrival as a number `at`.
            let when = c.get(arrives).or_else(|| {
                c.get("at")
                    .filter(|t| t.is_number() && arrives == "arrives")
            });
            (when, &clock)
        })
        .map(|(at, clock)| match (at, clock) {
            (Some(t), Some(_)) => t.as_i64().filter(|t| *t >= 0),
            // With no clock every call arrives at 0, so an arrival of 0 says nothing more.
            (None, None) => Some(0),
            (Some(t), None) => t.as_i64().filter(|t| *t == 0),
            _ => None,
        })
        .collect::<Option<_>>()?;
    // #306: the packs installed in the store before the first call, each `{id, dir}`.
    let packs = listed(input.get("packs"), |p| {
        Some((
            p.get("id")?.as_str()?.to_string(),
            PathBuf::from(p.get("dir")?.as_str()?),
        ))
    })?;
    let notes = packs::notes(input.get("notes"))?;
    // #200: the hub's installed slot fills, each `{slot, fill, kit}`.
    let installed = listed(input.get("installed"), |i| {
        i.get("slot")?.as_str()?;
        i.get("fill")?.as_str()?;
        i.get("kit")?.as_object()?;
        Some(i.clone())
    })?;
    // #412: the entries plug-ins fill, each with the kit result the hub recorded on this core; the
    // folder of guides and examples used in place of the installed ones; the corpus runs.
    let plugin_entries = listed(input.get("plugin_entries"), |p| {
        p.get("plugin")?.as_str()?;
        p.get("registry")?.as_str()?;
        p.get("entry")?.get("name")?.as_str()?;
        p.get("kit")?.as_object()?;
        Some(p.clone())
    })?;
    let corpus_runs = listed(input.get("corpus_runs"), |r| {
        r.get("example")?.as_str()?;
        r.get("module_set")?.as_str()?;
        r.get("played")?.as_u64()?;
        Some(r.clone())
    })?;
    // #210: the hours the shell holds quiet, each `{from, to}` in flicks.
    let quiet_hours = listed(input.get("quiet_hours"), |h| {
        Some((h.get("from")?.as_i64()?, h.get("to")?.as_i64()?))
    })?;
    Some(Scenario {
        quiet_hours,
        evidence: query::evidence(input.get("evidence")?.as_str()?),
        packs,
        pack_checks: packs::checked::given(input)?,
        job_tools: export::tools::parse(input)?,
        notes,
        installed,
        plugin_entries,
        gallery: optional(input.get("gallery"), |g| Some(PathBuf::from(g.as_str()?)))?,
        review_model: review::model(input.get("review_model"))?,
        corpus_runs,
        sessions,
        processes,
        panels,
        docs,
        docs_for,
        net: net::given(input)?,
        record: std::sync::Arc::new(record),
        runs,
        claims,
        window,
        display,
        verdicts: match input.get("verdicts") {
            None => Map::new(),
            Some(v) => v.as_object()?.clone(),
        },
        card,
        displays,
        layout,
        keys: input::actions::given(input)?,
        placement_planted,
        fault,
        planted,
        module_planted,
        jobs: match input.get("jobs") {
            None => Vec::new(),
            Some(v) => v.as_array()?.clone(),
        },
        pack_planted,
        logic_planted,
        calls,
        at,
        seeds: shared::seeds(input)?,
        recorded: Default::default(),
        state: optional(input.get("state"), |s| Some(PathBuf::from(s.as_str()?)))?,
        quotas,
        clock,
        commit_fault,
        kill_at,
        epoch_start: epoch_start.unwrap_or(0),
        shuffle,
        threads,
        background,
        hash,
        goldens: optional(input.get("goldens"), |g| Some(PathBuf::from(g.as_str()?)))?,
        environment,
        commit: optional(input.get("commit"), |c| Some(c.as_str()?.to_string()))?,
        machine: optional(input.get("machine"), |m| Some(m.as_object()?.clone()))?,
        devices: capture::Devices::parse(input)?,
        decode_caps: media::caps(input)?,
        audio: audio::parse(input.get("audio"))?,
        delays: stepped::delays(input.get("delays"))?,
    })
}

/// A line's input object and the scenario it holds; `None` for a line that isn't one.
fn read_line(line: &str) -> Option<(Map<String, Value>, Scenario)> {
    // A number past f64's range is the document's fault, refused at its path by the check
    // (#387: "a NaN or an infinity in a param is refused with out_of_range"), not the line's.
    let parsed = serde_json::from_str::<Value>(line).or_else(|e| match tame_overflow(line) {
        Some(tamed) => serde_json::from_str::<Value>(&tamed),
        None => Err(e),
    });
    let Ok(Value::Object(input)) = parsed else {
        return None;
    };
    let scenario = scenario(&input)?;
    Some((input, scenario))
}

mod answer;
use answer::*;
mod screen;
use screen::screen;
mod canvas_side;

/// `live` (#376): the screen-reader smoke run's window, on macOS; with a `live` object (#140),
/// the window paced, watched, read back and played to as it asks. The run keeps its scenario
/// for the life of the process, which ends with the window.
#[cfg(target_os = "macos")]
fn live(startup: &'static Startup, line: &str) -> Value {
    let Some((input, scenario)) = read_line(line) else {
        return bad_input();
    };
    match input.get("live") {
        None => {
            let mut hub = hub::Hub::new(&scenario, startup);
            hub.run_calls();
            live::show(&mut hub)
        }
        Some(options) => match watch::parse(options, call) {
            // fixed: the live run's scenario, from the one line it reads
            Some(options) => watch::run(Box::leak(Box::new(scenario)), startup, options),
            None => bad_input(),
        },
    }
}

#[cfg(not(target_os = "macos"))]
fn live(_: &Startup, _: &str) -> Value {
    json!({"ok": false, "code": "unsupported_platform"})
}

// The build set this binary holds, one of its Cargo features (#305: Registry and seal:
// `build_set`); `full` is the default, so a plain build is the full set.
#[cfg(not(any(feature = "core", feature = "r1", feature = "r2", feature = "full")))]
compile_error!("deep-show needs one build-set feature: core, r1, r2 or full");
#[cfg(any(
    all(feature = "core", feature = "r1"),
    all(feature = "core", feature = "r2"),
    all(feature = "core", feature = "full"),
    all(feature = "r1", feature = "r2"),
    all(feature = "r1", feature = "full"),
    all(feature = "r2", feature = "full"),
))]
compile_error!("deep-show takes one build-set feature, not two: core, r1, r2 or full");

fn shipped(name: &str) -> Module {
    deep_module_catalog::module(name).expect("the module catalog builds its own module")
}

fn shown(m: Module) -> Option<Module> {
    Some(match m.manifest.name.as_str() {
        "look" if cfg!(feature = "test-look-finish-off") => {
            deep_canvas_marks::modules::look_finish_off()
        }
        "data" if cfg!(feature = "test-data-m4-drops-last") => {
            deep_canvas_marks::modules::data_m4_drops_last()
        }
        #[cfg(feature = "test-data-reads-logic-array")]
        "data" => twins::data_reads_logic_array(),
        "graph" if cfg!(feature = "test-graph-tie-by-registration") => {
            deep_canvas_graph::module::tie_by_registration()
        }
        "graph" if cfg!(feature = "test-graph-layout-no-cost") => {
            deep_canvas_graph::module::layout_no_cost()
        }
        "motion" => physics::motion(m),
        #[cfg(feature = "test-scene3d-tie-by-order")]
        "scene3d" => twins::scene3d_tie_by_order(),
        #[cfg(feature = "test-scene3d-reads-vector")]
        "scene3d" => twins::scene3d_reads_vector(),
        #[cfg(feature = "test-attrs")]
        "scene3d" => Module {
            register: |r| {
                let tie = deep_canvas_scene3d::light::Tie::Id;
                deep_canvas_scene3d::module::register_with(r, tie);
                deep_canvas_scene3d::attrs::register_fixture(r);
            },
            ..m
        },
        "effects" if cfg!(feature = "test-steps-in-effects") => {
            test_registries::effects_with_base_steps()
        }
        "vector" if cfg!(feature = "test-vector-currentcolor-ink") => {
            deep_canvas_vector::module::currentcolor_ink()
        }
        "loop" if cfg!(feature = "test-effects-audit-in-loop") => loop_registers_effects_audit(),
        "media" if cfg!(feature = "test-media-checkpoint-without-tail") => {
            deep_canvas_media::module::checkpoint_without_tail()
        }
        #[cfg(feature = "test-actions-reads-logic-array")]
        "input" => twins::actions_reads_logic_array(),
        "physics" => physics::module(m)?,
        "net" => net::module(m)?,
        "sandbox" if cfg!(feature = "test-sandbox-alt") => {
            deep_canvas_sandbox::module::implementation("sandbox.alt", "=50.0.1")
        }
        "sandbox" if cfg!(feature = "test-sandbox-needs-logic") => sandbox_needs_logic(),
        "sandbox" if cfg!(feature = "plant-engine-differs") => {
            let mut m = m;
            m.manifest.implementation.equivalence = deep_canvas::registry::Equivalence::Measured;
            m
        }
        "sandbox" => sandbox::shipped(m),
        "logic" => logic(m),
        _ => m,
    })
}

fn logic(m: Module) -> Module {
    let logic = if cfg!(feature = "test-logic-patch") {
        deep_logic::module::implementation(
            deep_canvas::registry::Semver::parse("1.0.1").expect("a version"),
        )
    } else if cfg!(feature = "test-logic-needs-physics") {
        logic_needs_physics()
    } else {
        sandbox::shipped(m)
    };
    if cfg!(feature = "test-leave-out-physics") {
        deep_logic::module::without_physics(logic)
    } else {
        deep_logic::module::bind_services(physics::cast::bound);
        logic
    }
}

fn build_set() -> BuildSet {
    if cfg!(feature = "full") {
        BuildSet::Full
    } else if cfg!(feature = "r2") {
        BuildSet::R2
    } else if cfg!(feature = "r1") {
        BuildSet::R1
    } else {
        BuildSet::Core
    }
}

/// Whether this build holds a test canvas module: a test build logs every operator's read (#387).
const TEST_BUILD: bool = cfg!(any(
    feature = "test-a",
    feature = "test-preview",
    feature = "test-preview-removed",
    feature = "test-preview-removed-bare",
    feature = "test-cue",
    feature = "test-cue-span",
    feature = "test-ring-a",
    feature = "test-ring-b",
    feature = "test-sheet-wordy",
    feature = "test-sim-a",
    feature = "test-sim-b",
    feature = "test-sim-b-f64",
    feature = "test-sim-b-private-renamed",
    feature = "test-sim-b-public-renamed",
    feature = "test-sim-b-false-bit",
    feature = "test-sim-b-off",
    feature = "test-sim-b-plus-one",
    feature = "test-sim-c",
    feature = "test-sim-a-1-0-1",
    feature = "test-sim-b-1-0-1",
    feature = "test-sim-b-pin-feature",
    feature = "test-gpu-second-backend",
    feature = "test-scene3d-tie-by-order",
    feature = "test-scene3d-reads-vector",
    feature = "test-b",
    feature = "test-b-requires-a",
    feature = "test-two-writers",
    feature = "test-later-phase",
    feature = "test-cycle",
    feature = "test-missing-dep",
    feature = "test-accent",
    feature = "test-peek",
    feature = "test-up-1-0",
    feature = "test-up-1-1",
    feature = "test-nudge",
    feature = "test-step",
    feature = "test-step-renamed",
    feature = "test-step-cycle",
    feature = "test-scatter",
    feature = "test-tick",
    feature = "test-web-lacks",
    feature = "test-paths",
    feature = "test-held",
    feature = "test-page-latch",
    feature = "test-frame-cache",
    feature = "test-kit",
    feature = "test-leave-out-look",
    feature = "test-leave-out-text",
    feature = "test-check-kind",
    feature = "test-glyph-label",
    feature = "test-leave-out-logic",
    feature = "test-data-reads-logic-array",
    feature = "test-leave-out-data",
    feature = "test-follow-stream-in-motion",
    feature = "test-leave-out-sandbox",
    feature = "test-mesh-item",
    feature = "test-prog-registry",
    feature = "test-sandbox-needs-logic",
    feature = "test-sandbox-alt",
    feature = "test-logic-patch",
    feature = "test-leave-out-physics",
    feature = "test-logic-needs-physics",
    feature = "test-threads",
    feature = "test-json",
    feature = "test-debug-digest",
    feature = "test-boom",
));

/// The canvas modules a build of `set` holds (Registry and seal: `build_set`): the module
/// catalog's set of that name, each planted twin a `test-*` feature names in its module's place,
/// and, under `test-*` features, the READMEs' test modules and #388's builds without one.
fn modules(set: BuildSet) -> Vec<Module> {
    let name = match set {
        BuildSet::Core => "core",
        BuildSet::R1 => "r1",
        BuildSet::R2 => "r2",
        BuildSet::Full => "full",
    };
    #[allow(unused_mut)]
    let mut out: Vec<Module> = deep_module_catalog::modules(name)
        .expect("deep-show's build sets are in the module catalog")
        .into_iter()
        .filter_map(shown)
        .collect();
    // The logic module runs on sandbox, so a build without sandbox holds no logic either (#533).
    #[cfg(feature = "test-leave-out-sandbox")]
    out.retain(|m| m.manifest.name != "sandbox" && m.manifest.name != "logic");
    with_module! { out, "test-mesh-item", deep_canvas_test_modules::sandbox::mesh() }
    with_module! { out, "test-prog-registry", deep_canvas_test_modules::sandbox::prog() }
    #[cfg(feature = "test-leave-out-effects")]
    out.retain(|m| m.manifest.name != "effects");
    // #485: a build without scene3d, and without each module that can't seal without it.
    #[cfg(feature = "test-leave-out-scene3d")]
    {
        let mut gone = vec!["scene3d".to_string()];
        loop {
            let more: Vec<String> = out
                .iter()
                .filter(|m| !gone.contains(&m.manifest.name))
                .filter(|m| {
                    m.manifest
                        .depends_on
                        .iter()
                        .any(|(n, d)| !d.optional && gone.contains(n))
                })
                .map(|m| m.manifest.name.clone())
                .collect();
            if more.is_empty() {
                break;
            }
            gone.extend(more);
        }
        out.retain(|m| !gone.contains(&m.manifest.name));
    }
    #[cfg(feature = "test-export-needs-scene3d")]
    for m in &mut out {
        if m.manifest.name == "export" {
            m.manifest.depends_on.insert(
                "scene3d".into(),
                deep_canvas::registry::Dependency {
                    range: deep_canvas::registry::Range::parse("*").expect("a range"),
                    optional: false,
                },
            );
        }
    }
    // #485's planted layout: effects declares gpu.output@1, which the core then leaves to it.
    #[cfg(feature = "test-gpu-output-in-effects")]
    stand_in(
        &mut out,
        "effects",
        test_registries::effects_declaring_outputs,
    );
    // #501's planted layout: media declares export.target@1, which the core then leaves to it.
    #[cfg(feature = "test-export-target-in-media")]
    stand_in(
        &mut out,
        "media",
        deep_canvas_media::module::declaring_export_targets,
    );
    // #499: a build without the media module, and the test module that probes an asset through
    // the decode worker (or, planted, through media).
    #[cfg(feature = "test-leave-out-media")]
    out.retain(|m| m.manifest.name != "media");
    #[cfg(feature = "test-core-motion-media")]
    out.extend([physics::motion(shipped("motion")), shipped("media")]);
    with_module! { out, "test-probe", deep_canvas_test_modules::probe::module(false) }
    with_module! { out, "test-probe-via-media", deep_canvas_test_modules::probe::module(true) }
    // #308: a build without the input module, which refuses a document with a control kind.
    #[cfg(feature = "test-leave-out-input")]
    out.retain(|m| m.manifest.name != "input");
    // #308: the input module with the test control kind test.dial among its kinds.
    #[cfg(feature = "test-control-kind")]
    stand_in(&mut out, "input", || {
        deep_canvas_input::module::with_test_kind("")
    });
    test_registries::extend(&mut out);
    #[cfg(feature = "test-leave-out-look")]
    out.retain(|m| m.manifest.name != "look");
    #[cfg(feature = "test-leave-out-text")]
    out.retain(|m| m.manifest.name != "text");
    with_module! { out, "test-accent", planted::accent() }
    #[cfg(feature = "test-threads")]
    out.extend(test_threads::modules());
    with_module! { out, "test-machines", test_machines::module() }
    with_module! { out, "test-json", twins::json_writer() }
    with_module! { out, "test-debug-digest", twins::debug_digest() }
    with_module! { out, "test-peek", deep_canvas_test_modules::peek() }
    with_module! { out, "test-up-1-0", deep_canvas_test_modules::up_1_0() }
    with_module! { out, "test-up-1-1", deep_canvas_test_modules::up_1_1() }
    with_module! { out, "test-nudge", deep_canvas_test_modules::nudge() }
    #[cfg(feature = "test-step")]
    out.extend(deep_canvas_test_modules::steps());
    #[cfg(feature = "test-step-renamed")]
    out.extend(deep_canvas_test_modules::steps_renamed());
    #[cfg(feature = "test-step-cycle")]
    out.extend(deep_canvas_test_modules::steps_cycle());
    with_module! { out, "test-scatter", deep_canvas_test_modules::scatter() }
    with_module! { out, "test-tick", deep_canvas_test_modules::tick() }
    with_module! { out, "test-web-lacks", deep_canvas_test_modules::native() }
    #[cfg(feature = "test-paths")]
    out.push(deep_canvas_test_modules::paths(cfg!(
        feature = "test-paths-no-final"
    )));
    with_module! { out, "test-held", deep_canvas_test_modules::held() }
    with_module! { out, "test-page-latch", deep_canvas_test_modules::latch() }
    with_module! { out, "test-frame-cache", deep_canvas_test_modules::cache() }
    with_module! { out, "test-a", deep_canvas_test_modules::a() }
    with_module! { out, "test-b", deep_canvas_test_modules::b() }
    with_module! { out, "test-b-requires-a", deep_canvas_test_modules::b_requires_a() }
    #[cfg(feature = "test-two-writers")]
    out.extend(deep_canvas_test_modules::two_writers());
    with_module! { out, "test-later-phase", deep_canvas_test_modules::later_phase() }
    #[cfg(feature = "test-cycle")]
    out.extend(deep_canvas_test_modules::cycle());
    with_module! { out, "test-missing-dep", deep_canvas_test_modules::missing_dep() }
    with_module! { out, "test-title-cap", deep_canvas_test_modules::title_cap() }
    with_module! { out, "test-deprecated", deep_canvas_test_modules::deprecated() }
    with_module! { out, "test-check-kind", deep_canvas_test_modules::checks() }
    with_module! { out, "test-glyph-label", deep_canvas_test_modules::label() }
    with_module! { out, "test-export-guards", deep_canvas_test_modules::guards() }
    with_module! { out, "test-boom", deep_canvas_test_modules::boom() }
    // Issues #185 and #1920: test.sim@1's implementations and their variants, and test module c.
    #[cfg(feature = "test-sim")]
    out.extend(test_sim::modules());
    out.extend(kit::modules::built());
    // #403: a build without the logic module.
    #[cfg(feature = "test-leave-out-logic")]
    out.retain(|m| m.manifest.name != "logic");
    // #443: a build without the vector module, whose scene3d@1 and marks2d@1 digests equal the
    // full set's.
    #[cfg(feature = "test-leave-out-vector")]
    out.retain(|m| m.manifest.name != "vector");
    // #489: a build without the data module, whose motion@1 digest equals the full set's.
    #[cfg(feature = "test-leave-out-data")]
    out.retain(|m| m.manifest.name != "data");
    // #490: a build without the motion module, which still resolves ease@1, the core's; and the
    // planted layout that declares ease@1 in the motion module instead.
    #[cfg(feature = "test-leave-out-motion")]
    {
        // With motion go the modules that require it (building), so the set still seals.
        out.retain(|m| m.manifest.name != "motion");
        while let Some(i) = out.iter().position(|m| {
            m.manifest
                .depends_on
                .iter()
                .any(|(dep, d)| !d.optional && !out.iter().any(|o| o.manifest.name == *dep))
        }) {
            out.remove(i);
        }
    }
    #[cfg(feature = "test-ease-in-motion")]
    stand_in(
        &mut out,
        "motion",
        deep_canvas_motion::module::declaring_eases,
    );
    #[cfg(feature = "test-follow-stream-in-motion")]
    stand_in(
        &mut out,
        "motion",
        test_registries::motion_filling_follow_stream,
    );
    #[cfg(feature = "test-ease-renumbered")]
    stand_in(&mut out, "motion", deep_canvas_motion::module::renumbered);
    out
}

fn stand_in(held: &mut [Module], name: &str, make: impl Fn() -> Module) {
    for m in held.iter_mut().filter(|m| m.manifest.name == name) {
        *m = make();
    }
}

mod interfaces;
use interfaces::*;

/// The interfaces a build of `held` seals against: every one `interfaces()` declares, and each
/// held test module's own, with that module its reference.
fn declared(held: &[Module]) -> Vec<deep_canvas::registry::Interface> {
    let mut out = interfaces();
    for m in held {
        if !out.iter().any(|i| i.name == m.manifest.implements) {
            out.push(deep_canvas::registry::Interface {
                name: m.manifest.implements.clone(),
                reference: m.clone(),
                kit: kit::interface_parts(),
                behavior: None,
            });
        }
    }
    out
}

/// The registry of a `set` build holding `held`: every interface it seals against, the seams'
/// backends and its canvas modules.
fn assemble(set: BuildSet, held: Vec<Module>) -> Registry {
    // #2777: the lists of words the fields the listing holds past kinds' params offer.
    let lists = forms::lists(|m| held.iter().any(|h| h.manifest.name == m));
    let mut registry = Registry::new(set).word_lists(lists);
    for interface in declared(&held) {
        registry = registry.declare(interface);
    }
    for backend in seam_backends() {
        registry = registry.backend(backend);
    }
    for module in held {
        registry = registry.with(module);
    }
    registry
}

/// Every shipped canvas module's manifest, for the `module` call's dependencies (#402).
pub fn shipped_manifests() -> Vec<deep_canvas::registry::Manifest> {
    modules(BuildSet::Full)
        .into_iter()
        .map(|m| m.manifest)
        .collect()
}

/// Registers the build's canvas modules in sorted name order and seals, timing both; the
/// planted seal (`--planted treats_every_dependency_required`) is the criterion's wrong program.
fn seal(planted: Option<StartPlanted>, costs: Coefficients) -> Result<Startup, Box<SealError>> {
    let started = Instant::now();
    hub::SEAL_RUNS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let mut held = physics::ordered(modules(build_set()));
    // #221: marks2d with a planted relation solve, whose entries the constraint kit refuses.
    if let Some(StartPlanted::Relations(p)) = planted {
        stand_in(&mut held, "marks2d", || {
            deep_canvas_marks::modules::marks2d_planted(p)
        });
    }
    // #489: motion with a planted constraint solve, whose entry the constraint kit refuses.
    if let Some(StartPlanted::Constraints(p)) = planted {
        stand_in(&mut held, "motion", || {
            deep_canvas_motion::module::planted(p)
        });
    }
    // #308: the input module, or the test control kind, with a planted program.
    if let Some(StartPlanted::Input(p)) = planted {
        if let Some(planted) = deep_canvas_input::module::planted(p) {
            stand_in(&mut held, "input", || planted.clone());
        }
    }
    if planted == Some(StartPlanted::MediaRequiresScene3d) {
        for m in held.iter_mut().filter(|m| m.manifest.name == "media") {
            if let Some(d) = m.manifest.depends_on.get_mut("scene3d") {
                d.optional = false;
            }
        }
    }
    if planted == Some(StartPlanted::Run(Planted::TargetReaderIsWriter)) {
        stand_in(
            &mut held,
            "media",
            deep_canvas_media::module::png_reads_itself,
        );
    }
    if planted == Some(StartPlanted::Run(Planted::TrustsWriteIndex)) {
        stand_in(
            &mut held,
            "effects",
            deep_canvas_effects::module::trusts_write_index,
        );
    }
    if let Some(StartPlanted::ControlKind(p)) = planted {
        stand_in(&mut held, "input", || {
            deep_canvas_input::module::with_test_kind(p)
        });
    }
    // Every build set holds text and look, since a status mark needs text's shaper and look's
    // status map; the planted seal lets a build without look start (#388).
    for name in deep_canvas::registry::CORE_MODULES {
        let exempt = name == "look" && planted == Some(StartPlanted::StartsWithoutLook);
        if !exempt && !held.iter().any(|m| m.manifest.name == name) {
            return Err(Box::new(SealError {
                code: "missing_core_module",
                modules: vec![name.to_string()],
                what: format!("every build set holds `{name}`, and this build leaves it out"),
                ..SealError::default()
            }));
        }
    }
    let mut registry = assemble(build_set(), held)
        .with_costs(kit::modules::priced(costs))
        .timed(clock_ns);
    if let Some(StartPlanted::Seal(fault)) = planted {
        registry = registry.plant(fault);
    }
    // #200: the registries the core declares in a test build, the planted layout whose base
    // steps a canvas module fills, and the kit that admits every entry.
    for def in test_registries::core() {
        registry = registry.declares(def);
    }
    for (built, fault) in [
        (
            cfg!(feature = "test-steps-in-effects"),
            Fault::BaseStepsElsewhere,
        ),
        (
            cfg!(feature = "test-ease-renumbered"),
            Fault::EaseRenumbered,
        ),
        (cfg!(feature = "test-ease-in-motion"), Fault::EaseInMotion),
        (
            cfg!(feature = "test-camera-in-scene3d"),
            Fault::CameraInScene3d,
        ),
        (
            cfg!(feature = "test-asset-import-in-canvas"),
            Fault::AssetImportInCanvas,
        ),
        (
            cfg!(feature = "test-export-target-in-media"),
            Fault::ExportTargetInMedia,
        ),
        (
            cfg!(feature = "test-gpu-output-in-effects"),
            Fault::GpuOutputInEffects,
        ),
    ] {
        if built {
            registry = registry.plant(fault);
        }
    }
    // #412: the fixture ring keeps the bare name the issue gives it (`ring@1`, `ring@2`).
    if cfg!(any(feature = "test-ring-a", feature = "test-ring-b")) {
        registry = registry.allows_bare("test.ring", "ring");
    }
    if let Some(StartPlanted::KitAdmitsAll(name)) = planted {
        registry = registry.plant_admits_all(name);
    }
    let sealed = registry.seal();
    hub::INTERFACE_RUNS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let sealed = sealed?.lend(deep_effects_source::front_end());
    kit::ledger::admit(&sealed)?;
    // #412: a build whose sheet passes 32 KB is refused, naming the entries whose lines put it
    // past and the bytes over.
    if let Some((entries, over)) = kinds::sheet_overrun(&sealed) {
        return Err(Box::new(SealError {
            code: "sheet_overrun",
            what: format!(
                "the sheet is {over} bytes past its {} bytes; ship {} as a recipe or a gallery example",
                kinds::SHEET_CAP,
                entries.join(", ")
            ),
            registry: Some(Box::new(deep_canvas::registry::RegistryRefusal {
                name: "kind@1".into(),
                entries: entries.into_iter().map(Value::from).collect(),
                rules: vec!["sheet_cap".into()],
                ..Default::default()
            })),
            overrun_bytes: Some(over),
            ..SealError::default()
        }));
    }
    Ok(Startup {
        sealed,
        seal_ms: started.elapsed().as_secs_f64() * 1000.0,
        steps_by_name: planted == Some(StartPlanted::StepsByName),
        admits_frame_json: planted == Some(StartPlanted::Seal(Fault::AdmitsFrameJson)),
        test_build: TEST_BUILD,
        shapes_on_ui_thread: planted == Some(StartPlanted::ShapesOnUiThread),
        run_per_document: planted == Some(StartPlanted::RunPerDocument),
        network: match planted {
            Some(StartPlanted::Network(fault)) => Some(fault),
            _ => None,
        },
        ignores_unknown_occlusion: planted == Some(StartPlanted::IgnoresUnknownOcclusion),
        listing: match planted {
            Some(StartPlanted::Listing(l)) => Some(l),
            _ => None,
        },
        kinds: match planted {
            Some(StartPlanted::Kinds(k)) => Some(k),
            _ => None,
        },
        layouts: match planted {
            Some(StartPlanted::Layouts(l)) => l,
            _ => Default::default(),
        },
        run_planted: match planted {
            Some(StartPlanted::Run(p)) => Some(p),
            _ => None,
        },
        cache: None,
    })
}

#[cfg(test)]
mod tests;

use export::planted as export_planted;

/// A hash version by its name: `hash@1` or `hash@2`.
fn hash_named(name: &str) -> Option<HashVersion> {
    [HashVersion::V1, HashVersion::V2]
        .into_iter()
        .find(|v| v.name() == name)
}

fn main() {
    // #225: the check times each vector field's integration by this host's clock.
    deep_canvas_marks::vector_field::time_with(Some(clock_ms));
    let args: Vec<String> = logic::started(std::env::args().skip(1).collect());
    let command = args.first().cloned().unwrap_or_default();
    // #402: the terminal side on the wall clock, and a terminal's panel host; neither seals.
    match command.as_str() {
        "serve" => std::process::exit(serve::run()),
        "host" => std::process::exit(host::run(&args)),
        // #990: a hosted terminal's tab in the real app window, read by accessibility.
        #[cfg(target_os = "macos")]
        "term-ax" => {
            let spec = args
                .get(1)
                .and_then(|p| std::fs::read_to_string(p).ok())
                .and_then(|t| serde_json::from_str(&t).ok())
                .unwrap_or(serde_json::Value::Null);
            std::process::exit(deep_replica::terminal::ax(spec))
        }
        // #498: this binary's copies as the decode worker and the encode tool.
        "decode-worker" => {
            std::process::exit(deep_codecs::serve(deep_codecs::DECODE_WORKER, &args[1..]))
        }
        "encode-tool" => {
            std::process::exit(deep_codecs::serve(deep_codecs::ENCODE_TOOL, &args[1..]))
        }
        // #518: this binary's copy as a native test encode tool.
        #[cfg(feature = "test-encode-tools")]
        "test-encode-tool" => std::process::exit(export::test_tools::run(&args[1..])),
        // #162: this binary's copy as the Lottie export's reference reader.
        "lottie-reader" => std::process::exit(deep_lottie_reader::serve(&args[1..])),
        "hands" => std::process::exit(input::hands::command(&args[1..])),
        _ => {}
    }
    let stdout = io::stdout();
    let mut out = stdout.lock();
    // #412: `deep-show kinds --dump <dir>` and `--diff <a> <b>`, what `deep kinds` runs; #1974:
    // `--defaults`, the run that builds each printed default against the field left out.
    if command == "kinds" {
        let (line, code) = kinds::command(&args, |planted| {
            let start = planted.map(StartPlanted::Kinds);
            seal(start, Coefficients::reference())
                .map(|s| s.sealed)
                .map_err(|e| e.what)
        });
        let _ = writeln!(out, "{line}");
        let _ = out.flush();
        std::process::exit(code);
    }
    let Ok((fault, costs, cache)) = start_args(&physics::register_first(&args)) else {
        let _ = writeln!(out, "{}", bad_input());
        std::process::exit(2);
    };
    // The cost model reads its coefficients before any scenario: a file a debug build measured
    // answers none.
    let coefficients = costs::coefficients_or_exit(costs.as_deref(), &mut out);
    // The seal runs before the first line is read: a refused set answers no scenario.
    let startup: &'static Startup = match seal(fault, coefficients) {
        // fixed: the process's startup, sealed once before the first line
        Ok(startup) => Box::leak(Box::new(Startup { cache, ..startup })),
        Err(err) => {
            let mut line = json!({
                "ok": false,
                "code": "seal_refused",
                "reason": err.code,
                "modules": err.modules,
                "operators": err.operators,
                "arrays": err.arrays,
                "what": err.what,
            });
            // #185: the interface and the implementations a refusal involves.
            if let Some(interface) = &err.interface {
                line["interface"] = json!(interface);
            }
            if !err.implementations.is_empty() {
                line["implementations"] = json!(err.implementations);
            }
            // #200: the registry, its entries, the kit rules and the passes a refusal involves.
            if let Some(r) = &err.registry {
                line["registry"] = json!(r.name);
                line["entries"] = json!(r.entries);
                line["rules"] = json!(r.rules);
                for (k, v) in &r.report {
                    line[k.as_str()] = v.clone();
                }
                if !r.passes.is_empty() {
                    line["passes"] = json!(r.passes);
                }
            }
            // #412: the bytes a sheet runs past its cap.
            if let Some(over) = err.overrun_bytes {
                line["overrun_bytes"] = json!(over);
            }
            if !err.kinds.is_empty() {
                line["kinds"] = json!(err.kinds);
            }
            let _ = writeln!(out, "{line}");
            let _ = out.flush();
            // #3356: stderr names the refusal too, so a caller that shows only stderr reads why.
            eprintln!(
                "deep-show: seal_refused ({}): modules [{}]: {}",
                err.code,
                err.modules.join(", "),
                err.what
            );
            std::process::exit(2);
        }
    };
    let mut lines = io::stdin().lock().lines();
    if command == "canvas" {
        // A line that is not UTF-8 was read to its end: it is one that can't be read.
        let next = || match lines.next()? {
            Ok(line) => Some(Some(line)),
            Err(e) if e.kind() == io::ErrorKind::InvalidData => Some(None),
            Err(_) => None,
        };
        drop(out);
        canvas_side::serve(startup, next);
        return;
    }
    for line in lines {
        let reply = match line {
            Ok(line) => match command.as_str() {
                "live" => live(startup, &line),
                _ => answer(&command, startup, &line),
            },
            // A line that is not UTF-8 was read to its end: it is one that can't be read.
            Err(e) if e.kind() == io::ErrorKind::InvalidData => bad_input(),
            Err(_) => break,
        };
        let _ = writeln!(out, "{reply}");
        let _ = out.flush();
        if command == "live" {
            break;
        }
    }
}

#[cfg(target_os = "macos")]
mod idle;
#[cfg(target_os = "macos")]
mod live;
#[cfg(target_os = "macos")]
mod watch;
#[cfg(target_os = "macos")]
mod window;
// #501: the device gate's live output on the default device, for `soak`.
mod device;
