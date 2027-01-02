//! #549: a piece's match in the web player (canvas primitives: Net: relay and Join). The page
//! draws the Join prompt and owns the one connection, the viewer's browser's WebSocket to the
//! declared relay, opened only by a person's click; everything it says and reads comes from here:
//! the prompt's words, the relay's hello checked before anything is sent, the join, and the copy
//! of the lockstep match, stepped on this player's own logic. The web has no direct path, so its
//! frames go through the relay.

use std::rc::Rc;

use deep_canvas::registry::Sealed;
use deep_logic::piece::Piece;
use deep_net::card::{self, Card, Cards};
use deep_net::prompt::{self, State};
use deep_net::server::live::Live;
use deep_net::server::Server;
use deep_net::{Config, Copy, End, Planted, FLICKS};
use deep_physics_rapier::source::{sourced, Assets};
use deep_play::net::Logic;
use deep_relay::wire::{self, MatchId};
use serde_json::{json, Map, Value};

use crate::play::CopyFrame;

pub struct Match {
    cfg: Config,
    /// #551: the played form, whose worlds the copy steps beside its logic items.
    source: Value,
    card: Card,
    piece: Option<Rc<Piece>>,
    track: Vec<Value>,
    state: State,
    game: Option<MatchId>,
    /// This copy drew the match ID: its join opens the match and its link is the first player's.
    open: bool,
    me: Option<u8>,
    copy: Option<Copy<Logic>>,
    /// When the copy's next frame may go: one a match step.
    next_frame: i64,
    /// #277: the frame CPU of the piece's class, which a catch-up's slices keep within, in ms, and
    /// the planted copy the page asked for.
    frame_ms: f64,
    planted: Planted,
    /// #278: the room this copy sits in: the seats taken, from 0, as the relay last said; a
    /// person's press on the player's own Start; the ID drawn for the match it starts; the
    /// matches played here; and what is still to send the relay.
    seated: Vec<u8>,
    pressed: bool,
    next: Option<MatchId>,
    played: u32,
    out: Vec<String>,
    /// It told the relay its match finished.
    over: bool,
    limits: wire::Limits,
    draws_track: bool,
    finding: bool,
    no_find: bool,
    heard: bool,
    found: Option<Cards>,
}

const DRAWS_TRACK: &str = "web_live_draws_track";
const FIND_LABEL: &str = "Find a room";

/// #280: net.budget's web part (canvas primitives: Check input: net kinds): the match's stepping
/// on `ask`'s track, measured in this player on the page's clock as `deep_net::window::part`
/// measures it in the app, each copy the document's logic items and worlds at their start on
/// `track`, the input track recorded before the match.
pub fn budget(
    sealed: &Sealed,
    doc: &Value,
    track: &[Value],
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
    ask: &Value,
) -> Value {
    let piece = match deep_play::logic::logic_piece(sealed, doc, track, read, false) {
        Ok(Some(p)) => Rc::new(p),
        Ok(None) => return json!({"error": "the piece has no logic item"}),
        Err(i) => return json!({"error": i.to_json()}),
    };
    let doc = &*sourced(doc, read);
    let entries = ask["track"].as_array().cloned().unwrap_or_default();
    let n = |k: &str| ask[k].as_i64().unwrap_or(0);
    let make = &mut || {
        let mut l = Logic::new(piece.clone(), track, false)?;
        l.worlds(doc)?;
        Ok(l)
    };
    let frame_ms = ask["frame_ms"].as_f64().unwrap_or(4.0);
    let from_step = ask["from_step"].as_bool().unwrap_or(false);
    deep_net::window::part(
        &entries,
        n("steps"),
        n("len"),
        n("window"),
        frame_ms,
        from_step,
        make,
    )
    .unwrap_or_else(|e| json!({"error": e}))
}

/// #277: the share of the class's frame CPU a catch-up's slice takes, leaving the frame its draw.
const SLICE_SHARE: f64 = 0.6;

/// #552: 64 bits from the browser's secure random source, `crypto.getRandomValues`. Only the page
/// has one; a host build of the player (its tests) keeps the copy's own source.
#[cfg(target_arch = "wasm32")]
fn secure_u64() -> u64 {
    use wasm_bindgen::JsCast as _;
    let buf = js_sys::Uint8Array::new_with_length(8);
    let crypto = js_sys::Reflect::get(&js_sys::global(), &"crypto".into()).ok();
    let fill = crypto
        .as_ref()
        .and_then(|c| js_sys::Reflect::get(c, &"getRandomValues".into()).ok())
        .and_then(|f| f.dyn_into::<js_sys::Function>().ok());
    if let (Some(c), Some(f)) = (crypto, fill) {
        let _ = f.call1(&c, &buf);
    }
    let mut b = [0u8; 8];
    buf.copy_to(&mut b);
    u64::from_le_bytes(b)
}

/// The page's clock, in ms, as flicks.
fn flicks(ms: f64) -> i64 {
    (ms * (FLICKS / 1000) as f64).round() as i64
}

fn keyed(source: &Value, key: &str) -> Vec<(String, Value)> {
    let key = if key == " " { "Space" } else { key };
    deep_canvas::document::entries_in(source.get("controls"))
        .filter_map(|(id, c)| Some((id.clone(), c.get("keys")?.get(key)?.clone())))
        .collect()
}

fn token_of(link: &str) -> Option<String> {
    let (_, fragment) = link.split_once('#')?;
    (fragment.split('&'))
        .find_map(|p| p.strip_prefix("token="))
        .map(str::to_string)
}

pub struct Hosted {
    cfg: Server,
    source: Value,
    piece: Option<Rc<Piece>>,
    track: Vec<Value>,
    runtime: String,
    state: State,
    live: Option<Live<Logic>>,
    ran: bool,
}

impl Hosted {
    pub fn of(
        sealed: &Sealed,
        (source, form, read): (&Value, &Value, Assets<'_>),
        piece: Option<Piece>,
        track: &[Value],
        document: &str,
        recorded: &str,
    ) -> Option<Hosted> {
        let cfg = Server::of(source).filter(|c| !c.host.is_empty())?;
        let card = Card::of(sealed, source, document.to_string(), recorded.to_string());
        Some(Hosted {
            cfg,
            source: sourced(form, read).into_owned(),
            piece: piece.map(Rc::new),
            track: track.to_vec(),
            runtime: card.runtime,
            state: State::Open,
            live: None,
            ran: false,
        })
    }

    pub fn prompt(&self) -> Value {
        prompt::server_prompt(&self.cfg.host, self.cfg.max_players, &self.state)
    }

    pub fn join(&mut self, link: &str) -> Value {
        if self.state != State::Open {
            return json!({});
        }
        let Some(piece) = self.piece.clone() else {
            let why = "This piece holds no logic item for the host to step.".to_string();
            self.state = State::Refused(json!("unsupported"), why);
            return json!({});
        };
        let sim = Logic::new(piece, &self.track, false)
            .and_then(|mut l| l.worlds(&self.source).map(|()| l));
        let sim = match sim {
            Ok(sim) => sim,
            Err(e) => {
                let why = format!("The piece's logic doesn't start: {e}");
                self.state = State::Refused(json!("unsupported"), why);
                return json!({});
            }
        };
        let live = Live::new(self.cfg.clone(), sim, self.runtime.clone(), token_of(link));
        self.live = Some(live);
        self.state = State::Joined;
        json!({"url": format!("wss://{}/", self.cfg.host), "hosted": true})
    }

    pub fn hello(&mut self, now_ms: f64) -> String {
        let live = self.live.as_mut();
        live.map_or(String::new(), |l| l.hello(flicks(now_ms)).to_string())
    }

    pub fn control(&mut self, text: &str, now_ms: f64) -> Value {
        let (Ok(m), Some(live)) = (serde_json::from_str::<Value>(text), self.live.as_mut()) else {
            return json!({});
        };
        live.control(&m, flicks(now_ms));
        match &live.refused {
            Some(why) => {
                self.state = prompt::refused_by_host(&self.cfg.host, why);
                json!({"close": true})
            }
            None => json!({}),
        }
    }

    pub fn receive(&mut self, frame: &[u8], now_ms: f64) {
        if let Some(live) = self.live.as_mut() {
            live.frame(frame, flicks(now_ms));
        }
    }

    pub fn tick(&mut self, now_ms: f64) -> String {
        let Some(live) = self.live.as_mut() else {
            return String::new();
        };
        let Some(said) = live.tick(flicks(now_ms), |_, _| {}) else {
            return String::new();
        };
        self.ran = true;
        said.to_string()
    }

    pub fn key(&mut self, key: &str) -> bool {
        let Some(live) = self.live.as_mut().filter(|l| l.client.is_some()) else {
            return false;
        };
        let pressed = keyed(&self.source, key);
        for (id, value) in &pressed {
            live.press(id, value.clone());
        }
        !pressed.is_empty()
    }

    pub fn overlay(&mut self, now_ms: f64) -> Value {
        let lag = self.live.as_mut().and_then(|l| l.lag_ms(flicks(now_ms)));
        lag.map_or(
            json!([]),
            |lag| json!([{"host": self.cfg.host, "lag": lag}]),
        )
    }

    pub fn copy_frame(&self) -> Option<CopyFrame> {
        let client = self.live.as_ref()?.client.as_ref().filter(|_| self.ran)?;
        Some(CopyFrame {
            game: [0; 16],
            t: (client.next - 1) * self.cfg.step(),
            rollbacks: client.decoder.applied.map_or(0, |a| a as usize + 1),
        })
    }

    pub fn copy_arrays(&mut self) -> Option<Map<String, Value>> {
        let client = self.live.as_mut()?.client.as_mut()?;
        let k = client.next - 1;
        match client.sim().drawn_at(k) {
            Value::Object(arrays) => Some(arrays),
            _ => None,
        }
    }

    pub fn disconnected(&mut self) {
        if self.state == State::Joined {
            self.state = State::Ended("left".into());
        }
    }

    pub fn ended(&self) -> bool {
        matches!(self.state, State::Ended(_) | State::Refused(..))
    }

    pub fn probe(&self) -> Value {
        if let State::Refused(code, _) = &self.state {
            return json!({ "refused": code });
        }
        let live = self.live.as_ref();
        let snapshot = live.and_then(|l| l.snapshot());
        json!({"player": live.and_then(|l| l.player),
               "snapshot": snapshot.map(|(step, hash)| json!({"step": step, "hash": hash}))})
    }
}

impl Match {
    /// The match `source` declares, if its net item names a relay: `form` is the played form,
    /// `piece` its logic items, and the document and the recorded track are named by the SHA-256
    /// of their files in the bundle.
    pub fn of(
        sealed: &Sealed,
        (source, form, read): (&Value, &Value, Assets<'_>),
        piece: Option<Piece>,
        track: &[Value],
        document: &str,
        recorded: &str,
    ) -> Option<Match> {
        let cfg = Config::of(source).filter(|c| !c.host.is_empty())?;
        Some(Match {
            source: sourced(form, read).into_owned(),
            card: Card::of(sealed, source, document.to_string(), recorded.to_string()),
            cfg,
            piece: piece.map(Rc::new),
            track: track.to_vec(),
            state: State::Open,
            game: None,
            open: false,
            me: None,
            copy: None,
            next_frame: 0,
            frame_ms: deep_canvas::budget::of(source)
                .and_then(|(_, limits)| limits.cpu_ms)
                .unwrap_or(4.0),
            planted: Planted::None,
            seated: Vec::new(),
            pressed: false,
            next: None,
            played: 0,
            out: Vec::new(),
            over: false,
            limits: wire::SHIPPED,
            draws_track: false,
            finding: false,
            no_find: false,
            heard: false,
            found: None,
        })
    }

    /// #277: the relay protocol this copy asks for: relay@2 when the piece's rules play a seat
    /// that changes, or its match is a room's (#278).
    fn protocol(&self) -> &'static str {
        match (self.finding, self.cfg.seats || self.cfg.room()) {
            (true, _) => wire::PROTOCOL3,
            (false, true) => wire::PROTOCOL2,
            (false, false) => wire::PROTOCOL,
        }
    }

    /// The prompt as the page draws it.
    pub fn prompt(&self) -> Value {
        let mut p = prompt::prompt(
            &self.cfg.host,
            self.cfg.min,
            self.cfg.players,
            self.cfg.courtesy,
            self.cfg.controls.get(deep_net::kind::PROFILE).is_some(),
            self.cfg.readings_from,
            &self.state,
        );
        let offered = self.cfg.find && self.state == State::Open && !self.no_find;
        p["find"] = match offered {
            true => json!({"label": FIND_LABEL}),
            false => Value::Null,
        };
        p
    }

    fn refuse(&mut self, refused: Value, why: String) -> Value {
        self.state = State::Refused(refused, why);
        json!({})
    }

    /// A person clicked Join. `link` is the page's own link, whose fragment carries the first
    /// player's match when this copy joins one; `drawn` is 16 bytes from the browser's secure
    /// random source, the ID of a match this copy opens. It answers the URL to open, or nothing
    /// when the Join is refused before anything is opened.
    pub fn join(&mut self, link: &str, drawn: MatchId, find: bool) -> Value {
        if self.state != State::Open {
            return json!({});
        }
        if self.piece.is_none() {
            let why = "This piece holds no logic item for a match to step.".to_string();
            return self.refuse(json!("unsupported"), why);
        }
        match card::parse(link) {
            Some((game, theirs)) => {
                if let Some(m) = self.card.differs(&theirs) {
                    return self.refuse(m.to_json(), m.text());
                }
                self.game = Some(game);
            }
            None if find && self.cfg.find && !self.no_find => self.finding = true,
            None => {
                self.game = Some(drawn);
                self.open = true;
            }
        }
        self.state = State::Joined;
        // #277: a piece whose rules play a changed seat asks for relay@2 by the subprotocol.
        let protocols: Vec<&str> = wire::subprotocol_of(self.protocol()).into_iter().collect();
        json!({"url": format!("wss://{}/", self.cfg.host), "step_ms": 1000.0 / self.cfg.step_rate as f64,
               "protocols": protocols})
    }

    /// A control message from the relay, at the page's time `now_ms`: what to send back, or
    /// that the connection is to close.
    pub fn control(&mut self, text: &str, now_ms: f64) -> Value {
        let Ok(m) = serde_json::from_str::<Value>(text) else {
            return json!({});
        };
        let host = self.cfg.host.clone();
        if let Some(hello) = m.get("hello") {
            self.heard = true;
            if self.finding && hello["protocol"] != wire::PROTOCOL3 {
                self.finding = false;
                self.no_find = true;
                self.state = State::Open;
                return json!({"close": true});
            }
            // A relay that answers another protocol or digest is refused before anything is sent.
            match prompt::carried_by(&self.cfg, hello, self.protocol()) {
                Ok(limits) => self.limits = limits,
                Err(why) => {
                    self.refuse(json!("relay"), why);
                    return json!({"close": true});
                }
            }
            if self.finding {
                let find = json!({"find": {"card": card::found_by(&self.card)}});
                return json!({"send": find.to_string()});
            }
            return self.join_sent();
        }
        let found = (m.pointer("/found/match").and_then(Value::as_str))
            .and_then(wire::match_id)
            .zip(m.pointer("/found/seat").and_then(Value::as_u64));
        if let (true, Some((game, seat))) = (self.finding, found) {
            self.game = Some(game);
            self.open = seat == 0;
            self.found = Some(Cards::new(&self.card));
            return self.join_sent();
        }
        if let Some(player) = m.pointer("/joined/player").and_then(Value::as_u64) {
            self.me = Some(player as u8 + 1);
            return self.card_sent();
        } else if let Some(handed) = m.get("card") {
            let seat = self.me.map_or(u8::MAX, |m| m - 1);
            let again = (self.found.as_mut()).is_some_and(|f| f.handed(handed, seat, &self.seated));
            let checked = self.card_checked();
            if again && checked.get("close").is_none() {
                return self.card_sent();
            }
            return checked;
        } else if m.pointer("/closed/reason") == Some(&json!("finds")) && self.me.is_none() {
            self.state = State::Refused(json!("finds"), prompt::closed_for_finds(&host));
            return json!({"close": true});
        } else if let Some(reason) = m.get("refused").and_then(Value::as_str) {
            self.state = prompt::refused_by_relay(&host, reason);
            return json!({"close": true});
        } else if let Some(seats) = m.pointer("/seated/seats").and_then(Value::as_array) {
            // #278: who sits in the room, which the player's own Start reads.
            let seated: Vec<u8> = seats
                .iter()
                .filter_map(|s| s.as_u64().map(|s| s as u8))
                .collect();
            if let Some(f) = &mut self.found {
                f.seated(&self.seated, &seated);
            }
            self.seated = seated;
            return self.card_checked();
        } else if let Some(start) = m.get("start") {
            self.start(start, flicks(now_ms));
        } else if ["closed", "holds", "seat", "catch_up", "knock"]
            .iter()
            .any(|k| m.get(*k).is_some())
        {
            // #277: relay@1's `closed` and relay@2's messages go to the copy.
            match self.copy.as_mut() {
                Some(copy) => copy.relay(&m, flicks(now_ms)),
                None if m.get("closed").is_some() => self.state = State::Ended("left".into()),
                None => {}
            }
        }
        json!({})
    }

    fn join_sent(&self) -> Value {
        let Some(game) = self.game else {
            return json!({"close": true});
        };
        let mut join =
            json!({"match": wire::hex(&game), "players": self.cfg.players, "open": self.open});
        // #278: a room's join names the copies its match needs before it starts.
        if self.cfg.room() {
            join["min"] = json!(self.cfg.min);
        }
        json!({"send": json!({ "join": join }).to_string()})
    }

    fn card_sent(&mut self) -> Value {
        let (Some(f), Some(game)) = (self.found.as_mut(), self.game) else {
            return json!({});
        };
        json!({"send": f.message(&game, &self.seated).to_string()})
    }

    fn card_checked(&mut self) -> Value {
        let seat = self.me.map(|m| m - 1);
        let differs = (self.found.as_ref())
            .zip(seat)
            .and_then(|(f, seat)| f.mismatch(seat, &self.seated));
        match differs {
            Some(m) => {
                self.refuse(m.to_json(), m.text());
                json!({"close": true})
            }
            None => json!({}),
        }
    }

    /// Every seat is taken, or a room's first player pressed Start (#278): this copy's match
    /// starts, on the page's clock from `now`, with the seats and under the match ID the relay's
    /// start names. A copy the relay seated in a running match joins it from its first step.
    fn start(&mut self, start: &Value, now: i64) {
        let running = self.copy.as_ref().is_some_and(|c| c.end().is_none());
        let (Some(me), Some(game), Some(piece), false) =
            (self.me, self.game, self.piece.clone(), running)
        else {
            return;
        };
        let game = (start["match"].as_str())
            .and_then(wire::match_id)
            .unwrap_or(game);
        let seats: Option<Vec<u8>> =
            start["seats"]
                .as_array()
                .filter(|_| self.cfg.ranged)
                .map(|a| {
                    a.iter()
                        .filter_map(|p| p.as_u64().map(|p| p as u8 + 1))
                        .collect()
                });
        (self.pressed, self.next, self.over) = (false, None, false);
        match Logic::new(piece, &self.track, false)
            .and_then(|mut l| l.worlds(&self.source).map(|()| l))
        {
            Ok(sim) => {
                let mut copy = Copy::new(
                    self.cfg.clone(),
                    self.card.clone(),
                    me,
                    self.cfg.players,
                    game,
                    sim,
                    self.planted,
                    now,
                );
                // #552: a draw's bits come from the browser's secure random source.
                #[cfg(target_arch = "wasm32")]
                copy.draw_source(Box::new(secure_u64), Default::default());
                copy.keep_to(self.limits);
                if let Some(seats) = &seats {
                    copy.seat(seats);
                }
                if start["late"] == Value::Bool(true) {
                    copy.join(now, start["at"].as_i64().unwrap_or(0));
                }
                self.copy = Some(copy);
                self.next_frame = now;
            }
            Err(e) => {
                self.refuse(
                    json!("unsupported"),
                    format!("The piece's logic doesn't start: {e}"),
                );
            }
        }
    }

    /// A frame another copy sent arrived.
    pub fn receive(&mut self, frame: &[u8], now_ms: f64) {
        if let Some(copy) = self.copy.as_mut() {
            // #277: catching up, it runs steps only in the tick's slices, never on an arrival.
            let catching = copy.catching();
            if catching {
                copy.slice(Some(0));
            }
            copy.receive(frame, flicks(now_ms));
            if catching {
                copy.slice(None);
            }
        }
    }

    /// #551: a person's key on the page while the match plays: an entry of this copy's player on
    /// each control whose `keys` name it (Control: `keys: {key → value}`), as a person's input in
    /// the app is. Whether it made one.
    pub fn key(&mut self, key: &str) -> bool {
        let Some(copy) = self.copy.as_mut().filter(|c| c.end().is_none()) else {
            return false;
        };
        let made = keyed(&self.source, key);
        for (id, value) in &made {
            copy.make(id, value.clone());
        }
        !made.is_empty()
    }

    /// The page's tick: runs what is due and gives the frame to send, one a match step at most;
    /// empty when there is none.
    pub fn tick(&mut self, now_ms: f64) -> Vec<u8> {
        let now = flicks(now_ms);
        let Some(copy) = self.copy.as_mut() else {
            return Vec::new();
        };
        if now < self.next_frame {
            return Vec::new();
        }
        let step = self.cfg.step();
        self.next_frame = (self.next_frame + step).max(now - step);
        // #277: back from an absence, it runs the steps it owes headless, a slice a frame within
        // the class's frame CPU, and counts each frame's steps and CPU ms.
        if copy.catching() {
            let (from, started) = (copy.ran(), deep_logic::budget::cpu_ns());
            let budget = self.frame_ms * SLICE_SHARE;
            let mut frame = Vec::new();
            let ms = loop {
                let at = copy.ran();
                copy.slice(Some(1));
                if let Some(f) = copy.tick(now) {
                    frame = f;
                }
                let ms = (deep_logic::budget::cpu_ns() - started) as f64 / 1e6;
                if !copy.catching() || copy.ran() == at || ms >= budget {
                    break ms;
                }
            };
            copy.slice(None);
            copy.catch_frame(copy.ran() - from, ms);
            return frame;
        }
        let frame = copy.tick(now).unwrap_or_default();
        // #550: a desync keeps the connection until the copies have located it.
        if let (Some(end), true) = (copy.end(), copy.done()) {
            // #278: a finished match leaves the room as it is, for the first player's next Start.
            if end == End::Finished && self.cfg.room() {
                if !self.over {
                    self.over = true;
                    self.played += 1;
                    let game = wire::hex(&copy.game());
                    self.out
                        .push(json!({"finished": {"match": game}}).to_string());
                }
            } else if let Some(ended) = copy.ended() {
                self.state = ended;
            }
        }
        frame
    }

    /// #278: the player's own Start, `{state: open | pressed, players, text}`, which the page
    /// draws, never the piece: null but for the room's first player once enough copies have
    /// joined, before the room's first match where it starts within a range of players, and
    /// before each next one.
    pub fn start_prompt(&self) -> Value {
        let lobby = self.copy.as_ref().is_none_or(|c| c.end().is_some());
        let first = self
            .me
            .is_some_and(|me| self.seated.first() == Some(&(me - 1)));
        let by_start = self.cfg.ranged || self.played > 0;
        let enough = self.seated.len() >= self.cfg.min as usize;
        if !self.cfg.room()
            || self.state != State::Joined
            || !(lobby && first && by_start && enough)
        {
            return Value::Null;
        }
        let state = match self.pressed {
            true => "pressed",
            false => "open",
        };
        let text = format!(
            "{} of {} players have joined. Click Start to begin the match with them.",
            self.seated.len(),
            self.cfg.players
        );
        json!({"state": state, "players": self.seated.len(), "text": text})
    }

    /// #278: a person clicked the player's own Start: `drawn` is 16 bytes from the browser's
    /// secure random source, the ID of the match it starts. What to send the relay, or nothing.
    pub fn press_start(&mut self, drawn: MatchId) -> String {
        if self.start_prompt()["state"] != "open" {
            return String::new();
        }
        let Some(game) = self.game else {
            return String::new();
        };
        self.pressed = true;
        self.next = Some(drawn);
        json!({"begin": {"match": wire::hex(&game), "next": wire::hex(&drawn)}}).to_string()
    }

    /// #277: what the copy has to send beside its frames, `{controls: [text], frames: [hex]}`:
    /// relay@2's messages and other players' messages it forwards.
    pub fn sends(&mut self) -> Value {
        let mut controls = std::mem::take(&mut self.out);
        let Some(copy) = self.copy.as_mut() else {
            return json!({"controls": controls, "frames": []});
        };
        let (sent, frames) = copy.sends();
        controls.extend(sent.iter().map(Value::to_string));
        let frames: Vec<String> = frames.iter().map(|f| wire::hex(f)).collect();
        json!({"controls": controls, "frames": frames})
    }

    /// #277: the page is about to be hidden (`hidden`), or shows again: hidden, the copy says it is
    /// absent as its next unsent step's message, the frame to send now; shown, it asks for every
    /// message since its last step and catches up.
    pub fn visible(&mut self, hidden: bool, now_ms: f64) -> Vec<u8> {
        let now = flicks(now_ms);
        let Some(copy) = self.copy.as_mut().filter(|c| c.end().is_none()) else {
            return Vec::new();
        };
        if !hidden {
            copy.returned(now);
            return Vec::new();
        }
        copy.absent(now);
        copy.tick(now).unwrap_or_default()
    }

    /// #277: a planted web copy the page names (`web_catch_up_jumps`), before its match starts.
    pub fn plant(&mut self, name: &str) {
        self.draws_track = name == DRAWS_TRACK;
        if let (Some(p), true) = (Planted::named(name), name.starts_with("web_")) {
            self.planted = p;
        }
    }

    /// The connection ended: a match still going ends as left.
    pub fn disconnected(&mut self) {
        if self.finding && !self.heard {
            self.finding = false;
            self.no_find = true;
            self.state = State::Open;
        } else if let Some(copy) = self.copy.as_mut() {
            copy.leave();
            self.state = copy.ended().unwrap_or(State::Ended("left".into()));
        } else if self.state == State::Joined {
            self.state = State::Ended("left".into());
        }
    }

    /// The player this copy has waited 0.25 s or more for, 0 when none: the page shows its own
    /// notice naming it, never the piece.
    pub fn waiting(&self, now_ms: f64) -> u8 {
        let shown = self.copy.as_ref().filter(|c| c.end().is_none());
        shown
            .and_then(|c| c.shown(flicks(now_ms)).1)
            .map_or(0, |(player, _)| player)
    }

    pub fn overlay(&self, now_ms: f64) -> Value {
        let playing = self.copy.as_ref().filter(|c| c.end().is_none());
        playing.map_or(json!([]), |c| c.overlay(flicks(now_ms)))
    }

    pub fn copy_frame(&self) -> Option<CopyFrame> {
        let copy = self
            .copy
            .as_ref()
            .filter(|c| !self.draws_track && c.ran() > 0)?;
        Some(CopyFrame {
            game: copy.game(),
            t: (copy.ran() - 1) * self.cfg.step(),
            rollbacks: copy.rolled().len(),
        })
    }

    pub fn copy_arrays(&self) -> Option<Map<String, Value>> {
        let copy = self.copy.as_ref()?;
        match copy.sim().drawn_at(copy.ran() - 1) {
            Value::Object(arrays) => Some(arrays),
            _ => None,
        }
    }

    /// Whether the match has ended, so the page closes its connection.
    pub fn ended(&self) -> bool {
        matches!(self.state, State::Ended(_) | State::Refused(..))
    }

    /// What `probe().match` gives: the copy's report once the match started, with the prompt's
    /// state, the match ID and, for the copy that opened it, the fragment of the first player's
    /// link; the page writes the link around it.
    pub fn probe(&self) -> Value {
        let mut out = match &self.copy {
            Some(copy) => {
                let mut r = copy.report();
                // #277: the copy's own golden of the steps it ran, which logic.determinism's
                // `compare: "web"` reads.
                r.insert("golden".into(), copy.sim().golden(copy.ran()));
                Value::Object(r)
            }
            None => json!({}),
        };
        out["state"] = json!(self.state.name());
        if let Some(game) = &self.game {
            out["match"] = json!(wire::hex(game));
            if self.open && self.me.is_some() {
                out["fragment"] = json!(card::fragment(game, &self.card));
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::play::Played;
    use deep_canvas::canon::sha256_hex;
    use deep_net::Stepper;

    const BLOCK: &[u8] = include_bytes!("../../../packages/jobs/game/fixtures/block.glb");

    #[test]
    fn a_control_bound_to_space_hears_the_browsers_space_bar() {
        let doc = include_str!("../../deep-show/gallery/net_02_sprint.json");
        let doc: Value = serde_json::from_str(doc).expect("the sprint");
        let strides = vec![("stride".to_string(), json!(1))];
        assert_eq!(keyed(&doc, " "), strides);
        assert_eq!(keyed(&doc, "a"), []);
    }

    struct Arena {
        sealed: &'static Sealed,
        doc: Value,
        wasm: Vec<u8>,
        sha: String,
    }

    impl Arena {
        fn new() -> Arena {
            let sealed: &'static Sealed =
                Box::leak(Box::new(crate::seal::sealed().expect("the sealed set")));
            let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../deep-show/gallery/");
            let doc: Value = serde_json::from_slice(
                &std::fs::read(format!("{dir}arena-match.json")).expect("the arena"),
            )
            .expect("its document");
            let wasm = std::fs::read(format!("{dir}arena-match.wasm")).expect("its program");
            let sha = sha256_hex(&wasm);
            Arena {
                sealed,
                doc,
                wasm,
                sha,
            }
        }

        fn beside_a_falling_block() -> Arena {
            let mut arena = Arena::new();
            let box_of = |half: [f64; 3]| json!({"kind": "box", "half": half});
            let body = |kind: &str, shape: &str, y: f64| json!({"kind": kind, "shapes": [{"shape": shape, "contact_material": "m"}], "pose": {"pos": [0, y, 0]}});
            arena.doc["requires"]["modules"]["physics"] = json!("^1");
            arena.doc["worlds"] = json!({"yard": {
                "kind": "physics.world@1", "dimensions": 3, "step_rate": 60, "gravity": [0, -9.81, 0],
                "backend": {"name": "rapier3d", "version": "=0.36.1"}, "checkpoint": {"every": 60},
                "capacity": {"bodies": 2, "shapes": 2, "joints": 0, "contacts": 32, "particles": 0},
                "contact_materials": {"m": {"density": 1000}},
                "shapes": {"slab": box_of([10.0, 0.5, 10.0]), "block": {"kind": "convex", "from": {"asset": sha256_hex(BLOCK)}}},
                "bodies": {"ground": body("static", "slab", -0.5), "block": body("dynamic", "block", 4.0)},
            }});
            arena
        }

        fn read(&self) -> impl Fn(&str) -> Option<Vec<u8>> + '_ {
            move |s| match s == self.sha {
                true => Some(self.wasm.clone()),
                false => (s == sha256_hex(BLOCK)).then(|| BLOCK.to_vec()),
            }
        }

        fn played(&self) -> Played {
            let look = deep_canvas_marks::modules::clean();
            Played::new(self.sealed, &self.doc, &[], &self.read(), look).expect("it plays")
        }

        fn unjoined(&self, played: &Played) -> Match {
            let read = self.read();
            let piece =
                deep_play::logic::logic_piece(self.sealed, played.document(), &[], &read, false)
                    .expect("its logic")
                    .expect("a logic piece");
            Match::of(
                self.sealed,
                (&self.doc, played.document(), &read),
                Some(piece),
                &[],
                "document",
                "track",
            )
            .expect("its match")
        }

        fn copy(&self, played: &Played, player: u64) -> Match {
            let mut live = self.unjoined(played);
            let game = [7u8; 16];
            live.join("", game, false);
            live.control(&json!({"joined": {"player": player}}).to_string(), 0.0);
            let start = json!({"start": {"match": wire::hex(&game)}});
            live.control(&start.to_string(), 0.0);
            live
        }
    }

    fn mover(p: &Played) -> Value {
        p.probe()["values"]["items/mover1/at/pos/0"].clone()
    }

    fn numbers(v: &Value) -> Vec<f64> {
        match v {
            Value::Array(a) => a.iter().filter_map(Value::as_f64).collect(),
            v => v.as_f64().into_iter().collect(),
        }
    }

    struct Pair {
        a: Match,
        b: Match,
        n: usize,
    }

    impl Pair {
        fn new(arena: &Arena, played: &Played) -> Pair {
            Pair {
                a: arena.copy(played, 0),
                b: arena.copy(played, 1),
                n: 0,
            }
        }

        fn ran(&self) -> i64 {
            self.a.copy.as_ref().map_or(0, |c| c.ran())
        }

        fn until(&mut self, ran: i64) -> CopyFrame {
            let keys = ["d", "d", "w", "a", "s", "d"];
            while self.ran() < ran {
                self.n += 1;
                assert!(
                    self.n <= 2400,
                    "the copies ran {} of {ran} steps",
                    self.ran()
                );
                let ms = self.n as f64 * 1000.0 / 60.0;
                if self.n.is_multiple_of(15) {
                    self.a.key(keys[self.n / 15 % keys.len()]);
                }
                let sent = self.a.tick(ms);
                if !sent.is_empty() {
                    self.b.receive(&sent, ms);
                }
                let sent = self.b.tick(ms);
                if !sent.is_empty() {
                    self.a.receive(&sent, ms);
                }
            }
            self.a.copy_frame().expect("the copy's frame")
        }

        fn whole(&self) -> Map<String, Value> {
            match self.a.copy.as_ref().and_then(|c| c.sim().drawn()) {
                Some(Value::Object(all)) => all,
                _ => panic!("the copy's whole record draws no arrays"),
            }
        }
    }

    #[test]
    fn a_find_whose_connection_closes_before_any_hello_shows_join_alone_and_a_join_still_opens() {
        let mut arena = Arena::new();
        arena.doc["items"]["match"]["params"]["find"] = json!(true);
        let played = arena.played();
        let mut live = arena.unjoined(&played);
        assert_eq!(live.prompt()["find"]["label"], json!(FIND_LABEL));
        let opened = live.join("", [0; 16], true);
        assert_eq!(opened["protocols"], json!([wire::SUBPROTOCOL3]));
        live.disconnected();
        let shown = live.prompt();
        assert_eq!(shown["state"], json!("open"), "{shown}");
        assert_eq!(shown["find"], Value::Null, "{shown}");
        let opened = live.join("", [7; 16], false);
        assert!(
            opened["url"].is_string(),
            "a link's Join still opens: {opened}"
        );
    }

    #[test]
    fn a_find_closed_for_finds_after_a_relay3_hello_shows_the_reason_and_keeps_the_choice() {
        let mut arena = Arena::new();
        arena.doc["items"]["match"]["params"]["find"] = json!(true);
        let played = arena.played();
        let mut live = arena.unjoined(&played);
        live.join("", [0; 16], true);
        let limits = json!({"frames_per_s": wire::FRAMES_PER_S, "frame_bytes": wire::FRAME_BYTES});
        let hello = json!({"hello": {"protocol": wire::PROTOCOL3,
            "digest": wire::digest_of(wire::PROTOCOL3), "limits": limits}});
        let sent = live.control(&hello.to_string(), 0.0);
        assert!(
            sent["send"].as_str().is_some_and(|s| s.contains("find")),
            "{sent}"
        );
        live.control(&json!({"closed": {"reason": "finds"}}).to_string(), 0.0);
        live.disconnected();
        let shown = live.prompt();
        assert_eq!(shown["refused"], json!("finds"), "{shown}");
        assert!(
            shown["text"]
                .as_str()
                .is_some_and(|t| t.contains("find a room")),
            "{shown}"
        );
    }

    #[test]
    fn before_its_copys_first_step_a_live_match_draws_the_pieces_first_frame() {
        let arena = Arena::new();
        let mut played = arena.played();
        let mut live = arena.copy(&played, 0);
        played.frame(0);
        let first = mover(&played);
        assert!(
            first.is_number(),
            "the piece draws mover1 at its first frame: {first}"
        );
        match live.copy_frame() {
            Some(shown) => played.frame_copy(shown, &|| live.copy_arrays()),
            None => played.frame(0),
        }
        assert_eq!(mover(&played), first, "before the copy's first step");
        live.tick(100.0);
        let ran = live.copy.as_ref().map_or(0, |c| c.ran());
        assert!(live.copy_frame().is_some(), "the copy ran {ran} steps");
    }

    #[test]
    fn a_live_matchs_frame_reads_only_its_latest_step_and_draws_what_its_whole_record_draws() {
        let arena = Arena::new();
        let (mut latest, mut whole) = (arena.played(), arena.played());
        let mut pair = Pair::new(&arena, &latest);
        let mut seen = Vec::new();
        for until in [60, 300] {
            let shown = pair.until(until);
            let k = pair.ran() - 1;
            let arrays = pair.a.copy_arrays().expect("its arrays");
            for (name, column) in &arrays {
                let rows = column["steps"].as_array().map_or(0, Vec::len);
                assert!(rows <= 1, "{name} holds {rows} steps at step {k}");
            }
            let all = pair.whole();
            latest.frame_copy(shown, &|| Some(arrays.clone()));
            whole.frame_copy(shown, &|| Some(all.clone()));
            let values = latest.probe()["values"].clone();
            assert_eq!(values, whole.probe()["values"], "at step {k}");
            seen.push(mover(&latest));
        }
        assert_ne!(seen[0], seen[1], "mover1 moves between the two steps");
    }

    #[test]
    fn a_live_match_and_its_budget_step_a_world_shaped_by_a_stored_mesh() {
        let arena = Arena::beside_a_falling_block();
        let played = arena.played();
        let mut pair = Pair::new(&arena, &played);
        if let State::Refused(_, why) = &pair.a.state {
            panic!("{why}");
        }
        pair.until(120);
        let (a, b) = (pair.a.probe(), pair.b.probe());
        assert_eq!((&a["end"], &a["hashes"]), (&Value::Null, &b["hashes"]));
        assert!(a["hashes"].as_array().is_some_and(|h| !h.is_empty()), "{a}");
        let ask = json!({"steps": 60, "len": 11_760_000, "window": 1});
        let part = budget(arena.sealed, played.document(), &[], &arena.read(), &ask);
        assert_eq!(part["error"], Value::Null, "{part}");
    }

    #[test]
    fn a_live_matchs_probe_reads_each_logic_array_from_its_copy_at_the_shown_step() {
        let arena = Arena::new();
        let mut played = arena.played();
        let mut pair = Pair::new(&arena, &played);
        for until in [60, 300] {
            let shown = pair.until(until);
            let k = pair.ran() - 1;
            played.frame_copy(shown, &|| pair.a.copy_arrays());
            let values = played.probe()["values"].clone();
            for name in ["arena.movers", "arena.shots", "arena.cover", "arena.digest"] {
                let column = &pair.whole()[name];
                let own = deep_canvas::columns::map(column, column, shown.t, None, false)
                    .expect("the copy's array at its step")
                    .values;
                assert_eq!(numbers(&values[name]), own, "{name} at step {k}");
            }
        }
    }
}
