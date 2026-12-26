//! #549: the net module in the app (canvas primitives: Shared play over a relay). The app's own
//! Join prompt, which only a person's click answers; `match`, every copy of a document's match in
//! this process over the test relay, with the net check kinds; `play_match`, this copy's live
//! match through the relay the piece declares, opened by the Join and going straight to the other
//! copy where the network allows; and `sockets`, every connection a match opened in this run.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::rc::Rc;
use std::time::{Duration, Instant};

use deep_canvas::canon::sha256_hex;
use deep_canvas::scope::Event;
use deep_logic::piece::Piece;
use deep_logic::world::rollback::Plant;
use deep_net::card::Card;
use deep_net::play::{
    Ask, Deliver, Fate, Faults, Held, Hold, Join as Joins, Next, Play, Played, Start, Withhold,
    Wrong,
};
use deep_net::prompt::{self, State};
use deep_net::{checks, Change, Config, Defect, Planted, Stepper, FLICKS};
use deep_play::net::Logic;
use deep_relay::wire;
use serde_json::{json, Map, Value};

use crate::hub::{Call, Hub};

mod host;
mod link;
mod live;
pub(crate) mod outside;
mod server;

/// A panel's Join, held with its scope: where its prompt stands, the press of a person's click
/// on its button, and every connection and request its match opened, each a capability call
/// whose grant is the one host it names.
#[derive(Default)]
pub struct Join {
    state: Option<State>,
    pressed: bool,
    log: Vec<Value>,
    /// #552: the copy `match`'s `on_panel` put on the panel: its drawn form, through its own
    /// `match.me`, and the time it stood at after the match's last step.
    pub(crate) shown: Option<(Value, i64)>,
    /// #278: the room this copy sits in, its one connection kept from the Join through every
    /// match the room plays.
    room: Option<live::Room>,
    pub(crate) overlay: Vec<(u8, f64)>,
    host_lag: Option<f64>,
}

/// What a scenario gives a match: the link each document was opened through (`docs.<id>.link`),
/// and the PEM authority the app's network backend trusts for this run beside the platform's
/// own (`relay_ca`).
pub struct Given {
    links: BTreeMap<String, String>,
    relay_ca: Option<PathBuf>,
    /// #280: Google Chrome, where net.budget's web part plays the piece in the web player.
    pub chrome: Option<PathBuf>,
    /// #1042: the PEM authority a web export trusts, beside the platform's own, when it asks a
    /// public source the export declares (`source_ca`).
    pub source_ca: Option<PathBuf>,
}

pub fn given(input: &Map<String, Value>) -> Option<Given> {
    let mut links = BTreeMap::new();
    let docs = input.get("docs").and_then(Value::as_object);
    for (doc, d) in docs.into_iter().flatten() {
        if let Some(link) = d.get("link") {
            links.insert(doc.clone(), link.as_str()?.to_string());
        }
    }
    let relay_ca = match input.get("relay_ca") {
        None => None,
        Some(c) => Some(PathBuf::from(c.as_str()?)),
    };
    let chrome = match input.get("chrome") {
        None => None,
        Some(c) => Some(PathBuf::from(c.as_str()?)),
    };
    let source_ca = match input.get("source_ca") {
        None => None,
        Some(c) => Some(PathBuf::from(c.as_str()?)),
    };
    Some(Given {
        links,
        relay_ca,
        chrome,
        source_ca,
    })
}

/// The net module, on logic: a build that leaves logic out leaves it out too.
pub fn module(m: deep_canvas::registry::Module) -> Option<deep_canvas::registry::Module> {
    cfg!(not(any(
        feature = "test-leave-out-logic",
        feature = "test-leave-out-sandbox"
    )))
    .then(|| {
        // #550: its check kinds run copies of a document's logic items.
        deep_net::kind::bind(deep_play::net::RUNS);
        m
    })
}

/// The net module's calls: `match`, `play_match`, `lobby`, `sockets` and `replay`.
pub enum NetCall {
    Match(Box<MatchCall>),
    Play(PlayCall),
    Lobby(live::LobbyCall),
    Sockets,
    Replay(ReplayCall),
    Serve(Box<server::ServeCall>),
    ServerReplay(server::ServerReplayCall),
    HostClients(host::HostClientsCall),
    VisibilityLeak(host::LeakCall),
}

pub fn parse(name: &str, c: &Map<String, Value>) -> Option<Call> {
    let call = match name {
        "match" => NetCall::Match(Box::new(parse_match(c)?)),
        "play_match" => NetCall::Play(parse_play(c)?),
        "lobby" => NetCall::Lobby(live::parse_lobby(c)?),
        "serve" => NetCall::Serve(Box::new(server::parse_serve(c)?)),
        "server_replay" => NetCall::ServerReplay(server::parse_replay(c)?),
        "host_clients" => NetCall::HostClients(host::parse_host_clients(c)?),
        "visibility_leak" => NetCall::VisibilityLeak(host::parse_leak(c)?),
        "replay" => NetCall::Replay(ReplayCall {
            doc: c.get("doc")?.as_str()?.to_string(),
            track: c.get("track")?.as_array()?.clone(),
            steps: c
                .get("steps")?
                .as_i64()
                .filter(|n| (1..=100_000).contains(n))?,
            hash_every: c
                .get("hash_every")
                .map_or(Some(1), Value::as_i64)
                .filter(|n| *n >= 1)?,
        }),
        _ => NetCall::Sockets,
    };
    Some(Call::Net(Box::new(call)))
}

/// #551: `{"call": "replay", "doc", "track", "steps", "hash_every"}`: the document played alone
/// from its start on `track`, a record's merged track, with no relay and no peer, every canvas
/// module stepped as a match's copy steps it; its full-state hash every `hash_every` steps.
pub struct ReplayCall {
    doc: String,
    track: Vec<Value>,
    steps: i64,
    hash_every: i64,
}

/// `{"call": "match", "doc", "steps", "plays"?, "relay"?, "check"?, "render_back"?}`.
pub struct MatchCall {
    doc: String,
    steps: i64,
    plays: BTreeMap<u8, Vec<Play>>,
    faults: Faults,
    log: bool,
    check: Option<String>,
    /// net.desync's seed: where its planted change lands (#550).
    seed: u64,
    /// #550: a planted change one copy makes, `{player, step, field, add? | flip?, at?}`.
    plant: Option<(u8, Defect)>,
    /// `(player, seconds)` on the relay's clock.
    renders: Vec<(u8, f64)>,
    /// #551: net.budget's hosts (`on`), the seeks after the match (`seek: [{player, step}]`) and
    /// whether logic's rollback ring keeps whole copies (`ring: "full"`).
    on: Vec<String>,
    seeks: Vec<(u8, i64)>,
    full: bool,
    /// #552: the seed of each copy's test source in place of its secure one, the copies' views
    /// asked for, and the copy the document's panel shows after the match.
    secure: Option<u64>,
    views: Vec<crate::matched::ViewAsk>,
    on_panel: Option<u8>,
    /// #553: where each copy keeps its saves, `<saves_dir>/<player>/`.
    saves_dir: Option<PathBuf>,
    /// #280: net.feel's check input but `steps`, which is the match's own.
    feel: Option<Box<deep_net::feel::Feel>>,
    /// #276: each copy's own saves folder, its viewer's store (`saves_dirs: {"<player>": path}`).
    saves_dirs: BTreeMap<u8, PathBuf>,
    /// #278: how a room's match starts (`start: {joined, click?}`), the copies whose person
    /// clicks Join after it (`join: [{player, step}]`) and the room's next match (`next: {steps,
    /// plays}`).
    start: Option<Start>,
    joins: Vec<Joins>,
    next: Option<Next>,
    outside: outside::Ask,
}

fn plays_of(v: &Value) -> Option<Vec<Play>> {
    v.as_array()?
        .iter()
        .map(|p| {
            Some(Play {
                step: p.get("step")?.as_i64().filter(|s| *s >= 0)?,
                control: p.get("control")?.as_str()?.to_string(),
                value: p.get("value")?.clone(),
                // #550: the players whose copies it goes to, over a direct path.
                to: match p.get("to") {
                    None => None,
                    Some(to) => Some(
                        to.as_array()?
                            .iter()
                            .map(|q| q.as_u64().filter(|q| (1..=8).contains(q)).map(|q| q as u8))
                            .collect::<Option<_>>()?,
                    ),
                },
            })
        })
        .collect()
}

fn flicks(seconds: f64) -> i64 {
    (seconds * FLICKS as f64).round() as i64
}

/// Each player's plays, `{player: [{step, control, value}]}`.
fn plays_by(p: &Value) -> Option<BTreeMap<u8, Vec<Play>>> {
    p.as_object()?
        .iter()
        .map(|(who, list)| {
            Some((
                who.parse().ok().filter(|p| (1..=8).contains(p))?,
                plays_of(list)?,
            ))
        })
        .collect()
}

fn parse_match(c: &Map<String, Value>) -> Option<MatchCall> {
    let player = |v: &Value| v.as_u64().filter(|p| (1..=8).contains(p)).map(|p| p as u8);
    let plays = match c.get("plays") {
        None => BTreeMap::new(),
        Some(p) => plays_by(p)?,
    };
    let steps_of = |v: &Value| v.as_i64().filter(|n| (1..=100_000).contains(n));
    let start = match c.get("start") {
        None => None,
        Some(s) => Some(Start {
            joined: (1..=player(s.get("joined")?)?).collect(),
            click: s.get("click").map_or(Some(true), Value::as_bool)?,
        }),
    };
    let joins = match c.get("join") {
        None => Vec::new(),
        Some(j) => j
            .as_array()?
            .iter()
            .map(|j| {
                Some(Joins {
                    player: player(j.get("player")?)?,
                    step: j.get("step")?.as_i64().filter(|s| *s >= 0)?,
                })
            })
            .collect::<Option<_>>()?,
    };
    let next = match c.get("next") {
        None => None,
        Some(n) => Some(Next {
            steps: steps_of(n.get("steps")?)?,
            plays: n.get("plays").map_or(Some(BTreeMap::new()), plays_by)?,
        }),
    };
    let relay = c.get("relay");
    let holds = match relay.and_then(|r| r.get("hold")) {
        None => Vec::new(),
        Some(h) => h
            .as_array()?
            .iter()
            .map(|h| {
                Some(Hold {
                    player: player(h.get("player")?)?,
                    at: flicks(h.get("at")?.as_f64().filter(|t| *t >= 0.0)?),
                    len: flicks(h.get("for")?.as_f64().filter(|t| *t >= 0.0)?),
                })
            })
            .collect::<Option<_>>()?,
    };
    // #277: `kill`, `freeze` (`[{player, step}]`) and `hide` (`[{player, step, for}]`, seconds).
    let mut fates = Vec::new();
    for (name, list) in ["kill", "freeze", "hide"]
        .iter()
        .filter_map(|n| Some((*n, c.get(*n)?)))
    {
        for f in list.as_array()? {
            let (player, step) = (
                player(f.get("player")?)?,
                f.get("step")?.as_i64().filter(|s| *s >= 0)?,
            );
            fates.push(match name {
                "kill" => Fate::Kill { player, step },
                "freeze" => Fate::Freeze { player, step },
                _ => Fate::Hide {
                    player,
                    step,
                    len: flicks(f.get("for")?.as_f64().filter(|t| *t >= 0.0)?),
                },
            });
        }
    }
    let withhold = match relay.and_then(|r| r.get("withhold")) {
        None => Vec::new(),
        Some(w) => w
            .as_array()?
            .iter()
            .map(|w| {
                Some(Withhold {
                    player: player(w.get("player")?)?,
                    to: player(w.get("to")?)?,
                    last: w.get("last")?.as_i64().filter(|n| *n >= 0)?,
                })
            })
            .collect::<Option<_>>()?,
    };
    let renders = match c.get("render_back") {
        None => Vec::new(),
        Some(r) => r
            .as_array()?
            .iter()
            .map(|r| {
                Some((
                    player(r.get("player")?)?,
                    r.get("t")?.as_f64().filter(|t| *t >= 0.0)?,
                ))
            })
            .collect::<Option<_>>()?,
    };
    Some(MatchCall {
        doc: c.get("doc")?.as_str()?.to_string(),
        steps: c
            .get("steps")?
            .as_i64()
            .filter(|n| (1..=100_000).contains(n))?,
        plays,
        faults: Faults {
            seed: relay
                .and_then(|r| r.get("seed"))
                .map_or(Some(0), Value::as_u64)?,
            drop: relay
                .and_then(|r| r.get("drop"))
                .map_or(Some(0.0), |d| d.as_f64().filter(|d| (0.0..1.0).contains(d)))?,
            holds,
            back: 0,
            // #551: `{up_to: n}` or `{exactly: n}` match steps.
            held: match relay.and_then(|r| r.get("back")) {
                None => None,
                Some(b) => Some(match (b.get("up_to"), b.get("exactly")) {
                    (Some(n), None) => Held::UpTo(n.as_i64().filter(|n| *n >= 0)?),
                    (None, Some(n)) => Held::Exactly(n.as_i64().filter(|n| *n >= 0)?),
                    _ => return None,
                }),
            },
            deliver: match relay.and_then(|r| r.get("deliver")) {
                None => Vec::new(),
                Some(d) => d
                    .as_array()?
                    .iter()
                    .map(|d| {
                        Some(Deliver {
                            player: player(d.get("player")?)?,
                            step: d.get("step")?.as_i64()?,
                            to: player(d.get("to")?)?,
                            at: d.get("at")?.as_i64()?,
                        })
                    })
                    .collect::<Option<_>>()?,
            },
            // #551: each player's one-way latency to the relay, in ms.
            latency: match relay.and_then(|r| r.get("latency")) {
                None => Vec::new(),
                Some(l) => l
                    .as_array()?
                    .iter()
                    .map(|ms| Some(flicks(ms.as_f64().filter(|m| *m >= 0.0)? / 1000.0)))
                    .collect::<Option<_>>()?,
            },
            direct: relay.and_then(|r| r.get("direct")).and_then(Value::as_bool) == Some(true),
            profile: None,
            // #280: `[{player, to, steps}]`.
            late: match relay.and_then(|r| r.get("late")) {
                None => Vec::new(),
                Some(l) => l
                    .as_array()?
                    .iter()
                    .map(|l| {
                        Some(deep_net::play::Late {
                            player: player(l.get("player")?)?,
                            to: player(l.get("to")?)?,
                            steps: l.get("steps")?.as_i64().filter(|n| *n >= 0)?,
                        })
                    })
                    .collect::<Option<_>>()?,
            },
            fates,
            withhold,
            limits: match relay.and_then(|r| r.get("limits")) {
                None => None,
                Some(l) => {
                    let limit = |name: &str, shipped: u64| match l.get(name) {
                        None => Some(shipped),
                        Some(n) => n.as_u64().filter(|n| *n > 0),
                    };
                    Some(wire::Limits {
                        frames_per_s: limit("frames_per_s", wire::FRAMES_PER_S)?,
                        frame_bytes: limit("frame_bytes", wire::FRAME_BYTES)?,
                    })
                }
            },
        },
        log: relay.and_then(|r| r.get("log")).and_then(Value::as_bool) == Some(true),
        check: match c.get("check") {
            None => None,
            Some(k) => Some(k.as_str()?.to_string()),
        },
        seed: c.get("seed").map_or(Some(0), Value::as_u64)?,
        plant: match c.get("plant") {
            None => None,
            Some(p) => Some((
                player(p.get("player")?)?,
                Defect {
                    step: p.get("step")?.as_i64().filter(|s| *s >= 0)?,
                    field: p.get("field")?.as_str()?.to_string(),
                    at: match p.get("at") {
                        None => None,
                        Some(a) => Some(u32::try_from(a.as_u64()?).ok()?),
                    },
                    change: match (p.get("flip"), p.get("add")) {
                        (Some(b), None) => Change::Flip(b.as_u64().filter(|b| *b < 64)? as u32),
                        (None, add) => Change::Add(add.map_or(Some(1.0), Value::as_f64)?),
                        _ => return None,
                    },
                },
            )),
        },
        renders,
        on: match c.get("on") {
            None => vec!["app".to_string()],
            Some(on) => on
                .as_array()?
                .iter()
                .map(|h| {
                    h.as_str()
                        .filter(|h| ["app", "web"].contains(h))
                        .map(str::to_string)
                })
                .collect::<Option<_>>()?,
        },
        seeks: match c.get("seek") {
            None => Vec::new(),
            Some(s) => s
                .as_array()?
                .iter()
                .map(|s| {
                    Some((
                        player(s.get("player")?)?,
                        s.get("step")?.as_i64().filter(|k| *k >= 0)?,
                    ))
                })
                .collect::<Option<_>>()?,
        },
        saves_dirs: match c.get("saves_dirs") {
            None => BTreeMap::new(),
            Some(d) => d
                .as_object()?
                .iter()
                .map(|(p, dir)| {
                    Some((
                        player(&json!(p.parse::<u64>().ok()?))?,
                        dir.as_str()?.into(),
                    ))
                })
                .collect::<Option<_>>()?,
        },
        full: match c.get("ring") {
            None => false,
            Some(r) => r
                .as_str()
                .filter(|r| *r == "full")
                .is_some()
                .then_some(true)?,
        },
        secure: match c.get("secure") {
            None => None,
            Some(s) => Some(s.get("seed")?.as_u64()?),
        },
        views: match c.get("views") {
            None => Vec::new(),
            Some(v) => crate::matched::views_of(v)?,
        },
        on_panel: match c.get("on_panel") {
            None => None,
            Some(p) => Some(player(p)?),
        },
        saves_dir: match c.get("saves_dir") {
            None => None,
            Some(d) => Some(PathBuf::from(d.as_str()?)),
        },
        feel: match c.get("feel") {
            None => None,
            Some(f) => {
                let mut f = f.clone();
                f["steps"] = c.get("steps")?.clone();
                Some(Box::new(deep_net::feel::Feel::of(&f).ok()?))
            }
        },
        start,
        joins,
        next,
        outside: outside::parse(c)?,
    })
}

/// #278: the reply of a room's next match: each copy's report with its logic items' steps, the
/// relay's report, and the match after it the same way when the room played one.
fn match_reply(
    played: &Played<crate::voiced::Voiced<Logic>>,
    track: &[Value],
    log: bool,
    saves_dirs: &BTreeMap<u8, PathBuf>,
) -> Value {
    let copies: Vec<Value> = played
        .copies
        .iter()
        .map(|c| {
            let mut report = c.report();
            // #276: the profile records its confirmed steps wrote, into its own folder.
            if let Some(dir) = saves_dirs.get(&c.me) {
                let upto = c.record()["confirmed"].as_i64().unwrap_or(-1);
                let written: Vec<Value> = c.sim().inner.profiles(upto).into_iter().map(|r| {
                    match deep_logic::profile::write(dir, &r["record"]) {
                        Ok((hash, file)) => json!({"item": r["item"], "step": r["step"], "hash": hash, "file": file}),
                        Err(e) => json!({"ok": false, "code": "profile_failed", "step": r["step"], "what": e}),
                    }
                }).collect();
                report.insert("profiles".into(), json!(written));
            }
            report.insert("steps".into(), json!(c.sim().inner.rows));
            report.insert("track".into(), json!(track));
            // #297: a refusal of an entry text's range names its reason and grapheme.
            if let Some(Value::Array(rows)) = report.get_mut("refused") {
                for row in rows.iter_mut() {
                    let why = row["why"].clone();
                    for k in ["reason", "grapheme", "code_points"] {
                        if let Some(v) = why.get(k) {
                            row[k] = v.clone();
                        }
                    }
                }
            }
            Value::Object(report)
        })
        .collect();
    let mut reply = json!({"copies": copies, "relay": played.relay(log)});
    if let Some(next) = &played.next {
        reply["next"] = match_reply(next, track, log, saves_dirs);
    }
    reply
}

/// `{"call": "play_match", "panel", "steps", "plays"?, "link_to"?}`.
pub struct PlayCall {
    panel: String,
    steps: i64,
    plays: Vec<Play>,
    link_to: Option<PathBuf>,
    watch: Option<String>,
}

fn parse_play(c: &Map<String, Value>) -> Option<PlayCall> {
    Some(PlayCall {
        panel: c.get("panel")?.as_str()?.to_string(),
        steps: c
            .get("steps")?
            .as_i64()
            .filter(|n| (1..=1_000_000).contains(n))?,
        plays: match c.get("plays") {
            None => Vec::new(),
            Some(p) => plays_of(p)?,
        },
        link_to: match c.get("link_to") {
            None => None,
            Some(p) => Some(PathBuf::from(p.as_str()?)),
        },
        watch: match c.get("watch") {
            None => None,
            Some(w) => Some(w.as_str()?.to_string()),
        },
    })
}

/// A document's match as this copy would play it.
struct Setup {
    cfg: Config,
    card: Card,
    piece: Rc<Piece>,
    track: Vec<Value>,
    /// #551: the document as presented, whose worlds a copy steps beside its logic items.
    doc: Value,
}

/// How long a copy waits for the other's half of a direct path before it plays through the relay.
const DIRECT: Duration = Duration::from_secs(15);
/// How long a copy waits for its seat, and for the match's other copies.
const SEATING: Duration = Duration::from_secs(3600);

/// #280: net.feel's profile, items and bounds are the brief's or the definition's, never the
/// working agent's: the refusal of a writer's change to one among `stored`'s own checks, naming
/// the field.
fn feel_refusal(path: String, value: Value) -> deep_canvas::document::Issue {
    let what = format!("{path} is net.feel's: its profile, items and bounds come from the brief or the definition, never from the working agent");
    deep_canvas::document::Issue::envelope("not_your_layer", path, value, &what)
}

/// #280: a writer's patch whose op reaches a net.feel's profile, items or bounds, refused.
pub(crate) fn feel_patched(stored: &Value, patch: &Value) -> Option<deep_canvas::document::Issue> {
    patch.get("ops")?.as_array()?.iter().find_map(|op| {
        let value = op.get("value").cloned().unwrap_or(Value::Null);
        let path = deep_net::feel::locked(stored, op.get("path")?.as_str()?, &value)?;
        Some(feel_refusal(path, value))
    })
}

/// #280: a writer's whole document that changes a net.feel's profile, items or bounds, refused.
pub(crate) fn feel_shown(stored: &Value, shown: &Value) -> Option<deep_canvas::document::Issue> {
    let path = deep_net::feel::changed(stored, shown)?;
    let value = shown.pointer(&format!("/{path}")).cloned();
    Some(feel_refusal(path, value.unwrap_or(Value::Null)))
}

/// #280: the host's wall clock in ns, which only net.feel's planted wall-clock meter reads.
fn wall_ns() -> i64 {
    static START: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_nanos() as i64
}

/// The host's time since `start`, in flicks.
fn since(start: Instant) -> i64 {
    (start.elapsed().as_nanos() * FLICKS as u128 / 1_000_000_000) as i64
}

impl Hub<'_> {
    /// `doc`'s match: its net item, the start card of this build's copy, its logic items and the
    /// input track recorded before the match.
    fn match_setup(&mut self, doc: &str) -> Result<Setup, Value> {
        let (true, Some(rev)) = (self.forms.contains_key(doc), self.presented_doc(doc)) else {
            return Err(json!({"code": "no_revision"}));
        };
        let Some(cfg) = Config::of(&rev) else {
            return Err(json!({"code": "no_match", "what": "the document has no net@1 item"}));
        };
        let (card, piece, track, doc) = self.played_piece(doc)?;
        Ok(Setup {
            cfg,
            card,
            piece,
            track,
            doc,
        })
    }

    fn played_piece(&mut self, doc: &str) -> Result<(Card, Rc<Piece>, Vec<Value>, Value), Value> {
        let (Some(form), Some(rev)) = (self.forms.get(doc).cloned(), self.presented_doc(doc))
        else {
            return Err(json!({"code": "no_revision"}));
        };
        let track = self.track_read(doc);
        // #860: a rewind would desync the other players, so a match refuses one, naming it.
        if track.iter().any(|e| e.get("rewind").is_some()) {
            let net = deep_net::kind::item(&rev).map(|(_, item)| item);
            return Err(json!({"code": "rewind.in_match", "match": net.and_then(|n| n.get("id"))}));
        }
        // #551: the ring that misses a page `memory.fill` alone wrote is a page tracker that
        // leaves those pages unmarked.
        let fill = self.scenario.module_planted.as_deref() == Some("net_ring_misses_fill");
        let planted = match fill {
            true => deep_logic::Planted::default()
                .and("tracker_skips_memory_fill")
                .unwrap_or_default(),
            false => deep_logic::Planted::default(),
        };
        let piece = match self.logic_piece_with(&form, &track, &planted) {
            Ok(Some(p)) => Rc::new(p),
            Ok(None) => return Err(json!({"code": "no_logic"})),
            Err(i) => return Err(json!({"code": i.code, "issues": [i.to_json()]})),
        };
        // The document as an export writes it, and the track, each by the hash of its bytes.
        let written = self
            .current(doc)
            .map(|r| Value::clone(&r.doc))
            .unwrap_or(rev.clone());
        let (drawn, _) = self.drawing_form(&written);
        let hash = |v: &Value| sha256_hex(&serde_json::to_vec(v).unwrap_or_default());
        let card = Card::of(
            &self.startup.sealed,
            &drawn,
            hash(&drawn),
            // The track's bytes as a web export writes them, so a web player's copy agrees (#551).
            crate::track_call::held_bytes(&track)
                .map_or_else(|| hash(&json!(track)), |b| sha256_hex(&b)),
        );
        Ok((card, piece, track, self.sourced(&rev).into_owned()))
    }

    /// The net module's wrong copy, when the scenario's `planted` names one.
    fn net_planted(&self) -> deep_net::Planted {
        let name = self.scenario.module_planted.as_deref().unwrap_or_default();
        deep_net::Planted::named(name).unwrap_or_default()
    }

    /// The net module's calls.
    pub(crate) fn net_call(&mut self, call: &NetCall) -> Value {
        match call {
            NetCall::Match(m) => self.match_call(m),
            NetCall::Play(p) => self.play_match(p),
            NetCall::Lobby(l) => self.lobby(l),
            NetCall::Replay(r) => self.match_replay(r),
            NetCall::Serve(c) => self.serve(c),
            NetCall::ServerReplay(c) => self.server_replay(c),
            NetCall::HostClients(c) => self.host_clients(c),
            NetCall::VisibilityLeak(c) => self.visibility_leak(c),
            // `sockets`: every connection and request a match opened in this run.
            NetCall::Sockets => {
                let log = self
                    .scopes
                    .values()
                    .flat_map(|s| s.join.log.iter().cloned());
                json!({"log": log.collect::<Vec<_>>()})
            }
        }
    }

    /// Your input on a panel: the Join prompt's when it lands on its open button, else the
    /// piece's own (#210).
    pub(crate) fn join_or_press(
        &mut self,
        panel: &str,
        event: &Event,
        gesture: &crate::points::Gesture,
    ) -> Option<Value> {
        self.join_input(panel, event, gesture)
            .or_else(|| self.start_input(panel, event, gesture))
            .or_else(|| self.piece_press(panel, event))
    }

    /// #553: whether `doc`'s current revision holds a net item, read once a revision.
    pub(crate) fn has_net(&self, doc: &str) -> bool {
        self.presented_doc(doc)
            .is_some_and(|rev| deep_net::kind::item(&rev).is_some())
    }

    /// #553: the net module's work in one frame of `doc`'s panel: the state of its match, which
    /// the app's notice and overlay draw from.
    pub(crate) fn net_frame(&mut self, doc: &str) -> bool {
        self.join_mut(doc).is_some_and(|j| j.state.is_some())
    }

    fn join_mut(&mut self, panel: &str) -> Option<&mut Join> {
        self.panel_scope(panel).ok().map(|s| &mut s.join)
    }

    fn opened(&mut self, panel: &str, kind: &str, host: &str, game: &wire::MatchId) {
        let entry = json!({"kind": kind, "host": host, "grant": host, "match": wire::hex(game), "opened_by": "join"});
        if let Some(join) = self.join_mut(panel) {
            join.log.push(entry);
        }
    }

    /// `match`: the document's match, as its `net@1` item declares it, every copy run in this
    /// process over the test relay on the relay's own clock, with no network: each copy's
    /// report and its logic items' steps, the relay's report, a net check's, and what each
    /// asked copy showed at each asked time.
    fn match_call(&mut self, m: &MatchCall) -> Value {
        let s = match self.match_setup(&m.doc) {
            Ok(s) => s,
            Err(e) => return e,
        };
        let outer = match self.outside(&m.doc, &s.cfg, &m.outside) {
            Ok(o) => o,
            Err(e) => return e,
        };
        let mut plays = m.plays.clone();
        for (p, extra) in &outer.plays {
            let list = plays.entry(*p).or_default();
            list.extend(extra.iter().cloned());
            list.sort_by_key(|x| x.step);
        }
        let planted = self.net_planted();
        let name = self.scenario.module_planted.as_deref();
        let outs = |len| outer.outs(len, name == Some(outside::SENDS_PREDICTED));
        let ask = Ask {
            steps: m.steps,
            plays,
            faults: m.faults.clone(),
            planted,
            // #550: the planted copy that stamps a peer's entries with its own player is copy 1, as
            // is #276's that reads its profile from its own store; #552's guesser, and its copy
            // whose bits are wrong or never come, copy 2.
            planted_on: match planted {
                Planted::StampsOwnPlayer
                | Planted::ProfileFromOwnStore
                | Planted::SendsEntriesTogether => Some(1),
                Planted::GuessesFromSeed
                | Planted::RevealsOtherBits
                | Planted::WithholdsBits
                | Planted::BridgeAtNextStep => Some(2),
                _ => None,
            },
            shows: m.renders.iter().map(|(p, t)| (*p, flicks(*t))).collect(),
            log: m.log,
            defect: m.plant.clone(),
            draw_seed: m.secure.unwrap_or(m.faults.seed),
            // #280: only net.feel's planted wall-clock meter reads the host's clock.
            clock: Some(wall_ns),
            start: m.start.clone(),
            joins: m.joins.clone(),
            next: m.next.clone(),
            relay: name.and_then(Wrong::named).unwrap_or_default(),
            nth: 0,
        };
        let (piece, track, doc) = (s.piece.clone(), s.track.clone(), s.doc.clone());
        let rounds = planted == Planted::HashRoundsFloats;
        let first_bits = planted == Planted::DrawsFromFirstBits;
        let (full, physics) = (m.full, deep_physics_rapier::RingPlant::named(name));
        let ring = match m.full {
            true => Plant::Full,
            false => name.and_then(Plant::named).unwrap_or_default(),
        };
        // #297: every copy checks each entry to a text control an entry text shows alike.
        let form = self.forms.get(&m.doc).cloned().unwrap_or_default();
        let (ty, lax) = (self.entry_type(&form), self.entry_lax());
        // #280: the items net.feel names, whose positions its correction distance reads.
        let items = m.feel.as_ref().map(|f| f.items.clone()).unwrap_or_default();
        // #277: the catch-up that applies missed messages in arrival order: its logic module takes
        // a step's entries in the order the copy entered them.
        let arrival = name == Some("net_catch_up_in_arrival_order");
        let logic = match arrival {
            true => deep_logic::Planted::default()
                .and("read_region_orders_by_arrival")
                .unwrap_or_default(),
            false => deep_logic::Planted::default(),
        };
        // #553: each copy's media module plays the drawn form's spawns.
        let media = self.match_media(&m.doc);
        let saves = m.saves_dir.clone();
        let dirs = m.saves_dirs.clone();
        let make =
            &mut |p: u8| {
                let mut l = Logic::planted(piece.clone(), &track, true, logic)?;
                // #276: the newest whole profile record in the copy's own folder, brought to step 0.
                l.brings = dirs
                    .get(&p)
                    .and_then(|d| deep_logic::profile::brought(&piece, d));
                l.rounds = rounds;
                if first_bits {
                    l.draws_wrong(deep_logic::draws::Wrong::FirstBits);
                }
                l.plant_ring(ring);
                l.worlds(&doc)?;
                l.worlds_ring(full, physics);
                l.name_items(&doc, &items);
                l.range = deep_play::net::Range::of(&form, ty.clone(), lax);
                if let Some(dir) = &saves {
                    l.saves_in(dir.join(p.to_string()), planted == Planted::SavesPredicted);
                }
                if planted == Planted::KeepsReplacedRows {
                    l.keeps_replaced_rows();
                }
                Ok(crate::voiced::Voiced::new(l, media.clone(), planted)
                    .with_ports(outs(s.cfg.step())))
            };
        let run = match m.check.as_deref() {
            None => deep_net::play::play(&s.cfg, &s.card, &ask, make).map(|p| (p, None)),
            Some("net.rollback") => {
                checks::rollback(&s.cfg, &s.card, &ask, make).map(|(p, c)| (p, Some(c)))
            }
            Some("net.budget") => {
                let rev = self.presented_doc(&m.doc).unwrap_or_default();
                let frame_ms = deep_canvas::budget::of(&rev)
                    .and_then(|(_, limits)| limits.cpu_ms)
                    .unwrap_or(deep_logic::budget::FRAME_NS / 1e6);
                // #280: the web part plays in the web player in headless Chrome, where the
                // scenario names Chrome; else it stays BLOCKED.
                let chrome = self.scenario.net.chrome.clone();
                let files = match chrome.is_some() && m.on.iter().any(|h| h == "web") {
                    true => self.web_files(&m.doc, &s.track),
                    false => Err(json!("net.budget measures no web part here")),
                };
                let mut web = |ask: &Value| match (&chrome, &files) {
                    (Some(c), Ok(files)) => crate::net_web::measure(c, files, ask),
                    (_, Err(e)) => Err(e.clone()),
                    (None, _) => Err(json!("the scenario names no Chrome")),
                };
                let web: Option<deep_net::window::Web<'_>> = chrome.is_some().then_some(&mut web);
                checks::budget(&s.cfg, &s.card, &ask, make, frame_ms, &m.on, web)
                    .map(|(p, c)| (p, Some(c)))
            }
            Some("net.feel") => match m.feel.as_deref() {
                Some(feel) => deep_net::feel::feel(&s.cfg, &s.card, &ask, make, feel)
                    .map(|(p, c)| (p, Some(c))),
                None => return json!({"code": "bad_input", "path": "feel"}),
            },
            Some("net.desync") => {
                checks::desync(&s.cfg, &s.card, &ask, make, m.seed).map(|(p, c)| (p, Some(c)))
            }
            Some(_) => return json!({"code": "bad_input", "path": "check"}),
        };
        let (mut played, check) = match run {
            Ok(r) => r,
            Err(e) => return e,
        };
        // #551: each seek after the match, in its copy as the match left it.
        let seeks: Vec<Value> = m
            .seeks
            .iter()
            .filter_map(|(p, step)| {
                let c = played.copies.get_mut(*p as usize - 1)?;
                let mut s = c.seek(*step);
                s["player"] = json!(p);
                Some(s)
            })
            .collect();
        // #552: each copy's merged track, which its views and its readers draw from.
        let tracks: BTreeMap<u8, Vec<Value>> = (played.copies.iter())
            .map(|c| {
                (
                    c.me,
                    c.record()["track"].as_array().cloned().unwrap_or_default(),
                )
            })
            .collect();
        let reads = (s.piece.items.iter()).any(|i| !i.emits.is_empty());
        let mut copies = Vec::new();
        for c in &played.copies {
            let mut report = c.report();
            // #276: the profile records its confirmed steps wrote, into its own folder.
            if let Some(dir) = m.saves_dirs.get(&c.me) {
                let upto = c.record()["confirmed"].as_i64().unwrap_or(-1);
                let written: Vec<Value> = c.sim().inner.profiles(upto).into_iter().map(|r| {
                    match deep_logic::profile::write(dir, &r["record"]) {
                        Ok((hash, file)) => json!({"item": r["item"], "step": r["step"], "hash": hash, "file": file}),
                        Err(e) => json!({"ok": false, "code": "profile_failed", "step": r["step"], "what": e}),
                    }
                }).collect();
                report.insert("profiles".into(), json!(written));
            }
            report.insert("steps".into(), json!(c.sim().inner.rows));
            report.insert("track".into(), json!(s.track));
            // #553: the voices its media module started, its audio thread, and its saves.
            if let Some(v) = c.sim().voices() {
                report.insert("voices".into(), v);
            }
            if let Some((rate, blocks, out)) = c.sim().audio() {
                let wav = crate::mixdown::float_wav(out, 2, rate);
                let sha = crate::evidence::put(&self.scenario.evidence, &wav).ok();
                report.insert(
                    "audio".into(),
                    json!({"sample_rate": rate, "blocks": blocks, "wav": sha}),
                );
            }
            if m.saves_dir.is_some() {
                report.insert("saves".into(), json!(c.sim().inner.saved()));
            }
            if let Some(ports) = outer.report(c.me, &c.sim().ports) {
                report.insert("ports".into(), ports);
            }
            // #297: a refusal of an entry text's range names its reason and grapheme.
            if let Some(Value::Array(rows)) = report.get_mut("refused") {
                for row in rows.iter_mut() {
                    let why = row["why"].clone();
                    for k in ["reason", "grapheme", "code_points"] {
                        if let Some(v) = why.get(k) {
                            row[k] = v.clone();
                        }
                    }
                }
            }
            // Every burst and voice this copy's readers made, through its own fog.
            if reads {
                let form = self.copy_form(&m.doc, &tracks[&c.me], &json!(c.me));
                let effects = form.map(|f| self.copy_effects(&m.doc, &f));
                report.insert("effects".into(), effects.map_or_else(|e| e, |e| json!(e)));
            }
            copies.push(Value::Object(report));
        }
        let mut reply = json!({"copies": copies, "relay": played.relay(m.log)});
        if let Some(calls) = &outer.calls {
            reply["hub_calls"] = json!(calls);
        }
        let len = s.cfg.step();
        if !m.views.is_empty() {
            match self.copy_views(&m.doc, &m.views, &tracks, len) {
                Ok(v) => reply["views"] = json!(v),
                Err(e) => return e,
            }
        }
        if let Some(me) = m.on_panel {
            let last = played
                .copies
                .iter()
                .find(|c| c.me == me)
                .map_or(0, |c| c.ran() - 1);
            let form = match self.copy_form(
                &m.doc,
                &tracks.get(&me).cloned().unwrap_or_default(),
                &json!(me),
            ) {
                Ok(f) => f,
                Err(e) => return e,
            };
            let panel = self.scenario.docs.get(&m.doc).cloned().unwrap_or_default();
            let lags = played.copies.iter().find(|c| c.me == me);
            let lags = lags.map(|c| c.last_lags_ms()).unwrap_or_default();
            // That copy joined its match: the panel shows it playing, not the Join prompt.
            if let Some(join) = self.join_mut(&panel) {
                join.shown = Some((form, last.max(0) * len));
                join.state = Some(State::Joined);
                join.overlay = lags;
            }
        }
        // #278: the room's next match, when this one finished and the ask named one.
        if let Some(next) = &played.next {
            reply["next"] = match_reply(next, &s.track, m.log, &m.saves_dirs);
        }
        if !m.seeks.is_empty() {
            reply["seeks"] = json!(seeks);
        }
        if let Some(check) = check {
            reply["check"] = check;
        }
        if !m.renders.is_empty() {
            let mut renders = Vec::new();
            let keeps = self.scenario.module_planted.as_deref() == Some(TRAIL_KEEPS_PREDICTED);
            let mut kept = BTreeMap::new();
            for shown in &played.shown {
                // The piece's own layer at the step the copy shows, drawn by render-back: the
                // app's notice is the app's own and never in it.
                let at = shown.step.max(0) * s.cfg.step();
                // #297: a piece whose texts show entries draws each copy's frame from its own
                // merged track.
                let copy = played
                    .copies
                    .get(usize::from(shown.player).saturating_sub(1));
                let mut entries = None;
                let drawn = match copy.filter(|_| crate::entries::shows_entries(&form)) {
                    Some(c) => {
                        let track = c.record()["track"].clone();
                        self.copy_frame(&form, track, shown.player, at)
                            .map(|(sha, shown)| {
                                entries = Some(shown);
                                sha
                            })
                    }
                    // #265: a copy's frame drawn from its own logic arrays as it held them then,
                    // a prediction before a rollback and the steps run again after one.
                    None => match &shown.arrays {
                        Some(arrays) if keeps => {
                            let arrays = kept_points(&mut kept, shown, arrays);
                            self.copy_layer(&m.doc, arrays, at)
                        }
                        Some(arrays) => self.copy_layer(&m.doc, arrays.clone(), at),
                        None => self.piece_layer(&m.doc, at),
                    },
                };
                let sha = match drawn {
                    Ok(sha) => sha,
                    Err(e) => return e,
                };
                let notice = shown.notice.map(|(player, waited)| {
                    json!({"player": player, "since": waited as f64 / FLICKS as f64})
                });
                let overlay = match shown
                    .overlay
                    .as_array()
                    .is_some_and(|rows| !rows.is_empty())
                {
                    true => shown.overlay.clone(),
                    false => Value::Null,
                };
                let mut row = json!({"player": shown.player, "t": shown.t as f64 / FLICKS as f64,
                                     "step": shown.step, "sha256": sha, "notice": notice,
                                     "overlay": overlay});
                if let Some(e) = entries {
                    row["shown"] = e;
                }
                renders.push(row);
            }
            reply["renders"] = json!(renders);
        }
        reply
    }

    /// `replay`: the piece alone on a record's track, as a copy steps it, with no network.
    fn match_replay(&mut self, r: &ReplayCall) -> Value {
        let s = match self.match_setup(&r.doc) {
            Ok(s) => s,
            Err(e) => return e,
        };
        let mut sim = match Logic::new(s.piece.clone(), &s.track, false)
            .and_then(|mut l| l.worlds(&s.doc).map(|()| l))
        {
            Ok(sim) => sim,
            Err(e) => return e,
        };
        let len = s.cfg.step();
        let key = |e: &Value| {
            (
                e["t"].as_i64().unwrap_or(0),
                e["player"].as_u64().unwrap_or(0),
                e["seq"].as_u64().unwrap_or(0),
            )
        };
        let mut entries = r.track.clone();
        entries.sort_by_key(key);
        let (mut at, mut hashes) = (0, Vec::new());
        for k in 0..r.steps {
            while let Some(e) = entries.get(at).filter(|e| key(e).0 < (k + 1) * len) {
                if let Err(why) = sim.enter(e) {
                    return json!({"code": "bad_input", "path": "track", "entry": e, "why": why});
                }
                at += 1;
            }
            if let Err(trap) = sim.run(k, (k + 1) * len) {
                return json!({"hashes": hashes, "trap": trap, "step": k});
            }
            if k % r.hash_every == 0 {
                hashes.push(json!({"step": k, "hash": format!("{:016x}", sim.hash())}));
            }
        }
        json!({"hashes": hashes})
    }

    /// The SHA-256 of `doc`'s own layer as render-back draws its current revision at `t`.
    fn piece_layer(&mut self, doc: &str, t: i64) -> Result<String, Value> {
        let unavailable = |why: Value| json!({"code": "render_unavailable", "why": why});
        let Some(session) = self.scenario.sessions.keys().next().cloned() else {
            return Err(unavailable(json!("no session to draw a render-back for")));
        };
        let Some(rev) = self.rev_at(doc, i64::MAX) else {
            return Err(json!({"code": "no_revision"}));
        };
        let drawn = self.render_back(&session, doc, t, rev, None, &Default::default());
        match drawn.pointer("/snapshots/0/sha256").and_then(Value::as_str) {
            Some(sha) => Ok(sha.to_string()),
            None => Err(unavailable(drawn)),
        }
    }

    /// #265: the SHA-256 of `doc`'s own layer drawn at `t` from a copy's logic `arrays`, as
    /// render-back draws its current revision; a piece with no 3D layer draws as render-back
    /// draws it.
    fn copy_layer(&mut self, doc: &str, arrays: Value, t: i64) -> Result<String, Value> {
        let (Some(session), Some(rev)) = (
            self.scenario.sessions.keys().next().cloned(),
            self.rev_at(doc, i64::MAX),
        ) else {
            return self.piece_layer(doc, t);
        };
        let Some(mut document) = self.revision(doc, rev).filter(crate::probe::draws_3d) else {
            return self.piece_layer(doc, t);
        };
        let Value::Object(arrays) = arrays else {
            return self.piece_layer(doc, t);
        };
        let held = document["arrays"].as_object().cloned().unwrap_or_default();
        document["arrays"] = Value::Object(held.into_iter().chain(arrays).collect());
        let drawn = self.render_back_3d(&session, rev, &document, t, None, &Default::default());
        match drawn.pointer("/snapshots/0/sha256").and_then(Value::as_str) {
            Some(sha) => Ok(sha.to_string()),
            None => Err(json!({"code": "render_unavailable", "why": drawn})),
        }
    }

    /// The panel's document and its match, where its net item declares a relay.
    fn join_of(&self, panel: &str) -> Option<(String, Config)> {
        let doc = self.panel_doc(panel)?;
        let cfg = Config::of(&self.presented_doc(&doc)?).filter(|c| !c.host.is_empty())?;
        Some((doc, cfg))
    }

    /// The Join button, in panel px: centred, near the panel's foot.
    fn join_button(&self, panel: &str) -> [f64; 4] {
        let [_, _, w, h] = self.slot(panel).unwrap_or([0.0, 0.0, 640.0, 360.0]);
        [(w / 2.0 - 60.0).max(0.0), (h - 56.0).max(0.0), 120.0, 36.0]
    }

    /// The app's own Join prompt for the panel's piece (Net: relay and Join), drawn by the app
    /// and never the piece: null where the piece declares no relay.
    pub(crate) fn join_prompt(&self, panel: &str) -> Value {
        if let Some(cfg) = self.host_of_panel(panel) {
            return self.host_prompt(panel, &cfg);
        }
        let Some((_, cfg)) = self.join_of(panel) else {
            return Value::Null;
        };
        let state = self.scopes.get(panel).and_then(|s| s.join.state.clone());
        let mut p = prompt::prompt(
            &cfg.host,
            cfg.min,
            cfg.players,
            cfg.courtesy,
            cfg.controls.get(deep_net::kind::PROFILE).is_some(),
            cfg.readings_from,
            &state.unwrap_or(State::Open),
        );
        p["button"] = json!(self.join_button(panel));
        p
    }

    /// An input over the open prompt's button is the prompt's, never the piece's. Only a
    /// person's click joins: a press and a release from hardware, which the input router gives
    /// a gesture serial. One a process posts holds none and leaves the prompt as it was.
    fn join_input(
        &mut self,
        panel: &str,
        event: &Event,
        gesture: &crate::points::Gesture,
    ) -> Option<Value> {
        let (pos, down) = match event {
            Event::Down { pos, .. } => (*pos, true),
            Event::Up(pos) => (*pos, false),
            _ => return None,
        };
        if self.join_of(panel).is_none() {
            self.host_of_panel(panel)?;
        }
        let open = self.join_mut(panel)?.state.is_none();
        let [x, y, w, h] = self.join_button(panel);
        let over = (x..=x + w).contains(&pos[0]) && (y..=y + h).contains(&pos[1]);
        if !open || !over {
            if !down {
                self.join_mut(panel)?.pressed = false;
            }
            return None;
        }
        if gesture.synthetic {
            return Some(
                json!({"serial": null, "reached": ["join"], "join": self.join_prompt(panel)}),
            );
        }
        let (serial, _) = self.route(panel, event);
        let join = self.join_mut(panel)?;
        if down {
            join.pressed = true;
        } else if std::mem::take(&mut join.pressed) {
            join.state = Some(State::Joined);
        }
        Some(json!({"serial": serial, "reached": ["join"], "join": self.join_prompt(panel)}))
    }

    fn refuse(&mut self, panel: &str, refused: Value, why: String) -> Value {
        let reply = json!({"code": "refused", "refused": refused, "why": why});
        if let Some(join) = self.join_mut(panel) {
            join.state = Some(State::Refused(refused, why));
        }
        reply
    }
}

/// #265's planted `trail_keeps_predicted_points`: a copy's frame draws each array's steps
/// through its last frame's step as that frame held them, kept, so a trail draws the places it
/// read from predicted steps after a rollback replaced them.
pub(crate) const TRAIL_KEEPS_PREDICTED: &str = "trail_keeps_predicted_points";

/// `arrays` with each array's steps through the copy's last drawn frame's step taken from
/// that frame (the planted program); this frame's kept in turn.
fn kept_points(
    kept: &mut BTreeMap<u8, (i64, Value)>,
    shown: &deep_net::play::Shown,
    arrays: &Value,
) -> Value {
    let mut out = arrays.clone();
    if let Some((last, before)) = kept.get(&shown.player) {
        let through = |s: &Value| s["step"].as_i64().is_some_and(|k| k <= *last);
        for (name, column) in out.as_object_mut().into_iter().flatten() {
            let old = before[name]["steps"]
                .as_array()
                .cloned()
                .unwrap_or_default();
            if let Some(steps) = column["steps"].as_array_mut() {
                let mut merged: Vec<Value> = old.into_iter().filter(through).collect();
                merged.extend(steps.drain(..).filter(|s| !through(s)));
                *steps = merged;
            }
        }
    }
    kept.insert(shown.player, (shown.step, out.clone()));
    out
}
