//! The relay suite (#309): what any relay that speaks relay@1 must pass, the shipped relay in the
//! local preflight among them. It plays matches through the relay with test copies on the macOS
//! backend's connection: joining and its refusals, forwarding only within a match, keeping nothing
//! once a match ends, and closing a connection that passes its limits. Its report carries every
//! frame each connection sent and received, so nobody has to take its verdict alone. The reader
//! here reads frames in relay@1's layout; test clients run it on what they received.

use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use rustls::RootCertStore;
use serde_json::{json, Value};

use crate::macos::{
    check_hello, check_hello_as, platform_authorities, Connection, Event, Limits, Over,
};
use crate::wire::{self, Frame, MatchId};

/// The relay suite's reader: every frame a copy of `game` received, read field by field. Each
/// failure names the field and the sending client as `player <n>`.
pub fn read(frames: &[Vec<u8>], game: &MatchId, me: u8, players: u8) -> Vec<String> {
    let mut failures = Vec::new();
    // Per sending player: the step after its latest, and its latest confirmed.
    let mut seen: BTreeMap<u8, (u64, u32)> = BTreeMap::new();
    for (i, bytes) in frames.iter().enumerate() {
        let f = match Frame::decode(bytes) {
            Ok(f) => f,
            Err(e) => {
                let from = bytes
                    .get(16)
                    .map_or("an unknown player".into(), |p| format!("player {p}"));
                failures.push(format!("frame {i} from {from}: {e} (field count)"));
                continue;
            }
        };
        let who = format!("frame {i} from player {}", f.player);
        if f.game != *game {
            failures.push(format!(
                "{who}: field match {}, not this copy's match {}",
                wire::hex(&f.game),
                wire::hex(game)
            ));
            continue;
        }
        if f.player == me || f.player >= players {
            failures.push(format!(
                "{who}: field player {} isn't another seat of {players}",
                f.player
            ));
            continue;
        }
        let (next, confirmed) = seen.get(&f.player).copied().unwrap_or_default();
        let end = f.first as u64 + f.steps.len() as u64;
        if f.steps.is_empty() {
            failures.push(format!("{who}: field count 0, a frame with no step"));
        }
        if f.first as u64 > next {
            failures.push(format!(
                "{who}: field first {} leaves a gap after step {next}",
                f.first
            ));
        }
        if f.confirmed < confirmed || f.confirmed as u64 > end {
            failures.push(format!("{who}: field confirmed {} after {confirmed}, with the frame's steps ending at {end}", f.confirmed));
        }
        seen.insert(f.player, (next.max(end), f.confirmed.max(confirmed)));
    }
    failures.truncate(50);
    failures
}

/// One of the suite's connections and what crossed it.
struct Copy {
    conn: Option<Connection>,
    game: MatchId,
    join: Value,
    player: u8,
    sent: Vec<Vec<u8>>,
    received: Vec<Vec<u8>>,
    controls: Vec<Value>,
    streamed: usize,
}

impl Copy {
    fn json(&self) -> Value {
        let hexes = |frames: &[Vec<u8>]| frames.iter().map(|f| wire::hex(f)).collect::<Vec<_>>();
        json!({"match": wire::hex(&self.game), "join": self.join,
            "sent": hexes(&self.sent), "received": hexes(&self.received)})
    }

    /// Takes what arrived within `wait`.
    fn drain(&mut self, wait: Duration) -> Result<(), String> {
        let Some(conn) = self.conn.as_mut() else {
            return Ok(());
        };
        let mut wait = wait;
        while let Some(event) = conn.next(wait)? {
            match event {
                Event::Frame(f) => self.received.push(f),
                Event::Control(c) => self.controls.push(c),
            }
            wait = Duration::from_millis(1);
        }
        self.streamed = conn.needlessly_streamed();
        Ok(())
    }

    /// Waits for a control message with `key`.
    fn control(&mut self, key: &str, wait: Duration) -> Result<Option<Value>, String> {
        let until = Instant::now() + wait;
        loop {
            if let Some(at) = self.controls.iter().position(|c| c.get(key).is_some()) {
                return Ok(Some(self.controls.remove(at)));
            }
            if Instant::now() >= until || self.conn.is_none() {
                return Ok(None);
            }
            self.drain(Duration::from_millis(20))?;
        }
    }

    fn send(&mut self, frame: Frame) -> Result<(), String> {
        let bytes = frame.encode();
        if let Some(conn) = self.conn.as_mut() {
            conn.send_frame(bytes.clone())?;
        }
        self.sent.push(bytes);
        Ok(())
    }

    /// The frame for step `first`, as this copy writes it.
    fn frame(&self, first: u32, entries: Vec<u8>) -> Frame {
        Frame {
            game: self.game,
            player: self.player,
            confirmed: 0,
            first,
            steps: vec![entries],
        }
    }

    fn leave(&mut self) {
        if let Some(conn) = self.conn.take() {
            conn.close();
        }
    }
}

struct Run {
    relay: String,
    ca: Vec<u8>,
    roots: RootCertStore,
    over: Over,
    copies: Vec<Copy>,
    hello: Value,
    limits: Limits,
    checks: BTreeMap<&'static str, Vec<String>>,
    next_match: u8,
}

const WAIT: Duration = Duration::from_secs(10);
/// Frames each copy of the forwarding matches sends.
const FRAMES: u32 = 40;
const FLOOD_TIMES_FRAMES_PER_S: f64 = 2.0;
const FLOOD_FOR: Duration = Duration::from_secs(6);

impl Run {
    fn open(&self, protocol: Option<&str>) -> Result<(Connection, Value), String> {
        Connection::open_with(
            &self.relay,
            &self.ca,
            self.roots.clone(),
            protocol,
            self.over,
        )
    }

    fn fail(&mut self, check: &'static str, failure: String) {
        self.checks.entry(check).or_default().push(failure);
    }

    /// A fresh match ID for this run.
    fn new_match(&mut self) -> MatchId {
        self.next_match += 1;
        let mut id = [0x30; 16];
        id[0] = self.next_match;
        id[15] = (std::process::id() & 0xff) as u8;
        id
    }

    /// Opens a connection and joins `game`; the copy's index in the report.
    fn join(&mut self, game: MatchId, players: u8, open: bool) -> Result<usize, String> {
        self.join_as(game, players, open, None)
    }

    /// The same, asking for `protocol` by the WebSocket subprotocol (#277: relay@2).
    fn join_as(
        &mut self,
        game: MatchId,
        players: u8,
        open: bool,
        protocol: Option<&str>,
    ) -> Result<usize, String> {
        let copy = self.enter(game, players, open, protocol, None)?;
        self.answer(copy)?;
        Ok(copy)
    }

    /// Opens a connection and sends its join, a room's with `min` (#278); the copy's index.
    fn enter(
        &mut self,
        game: MatchId,
        players: u8,
        open: bool,
        protocol: Option<&str>,
        min: Option<u8>,
    ) -> Result<usize, String> {
        let (conn, _) = self.open(protocol)?;
        let mut copy = Copy {
            conn: Some(conn),
            game,
            join: json!({}),
            player: 0,
            sent: vec![],
            received: vec![],
            controls: vec![],
            streamed: 0,
        };
        let mut join = json!({"match": wire::hex(&game), "players": players, "open": open});
        if let Some(min) = min {
            join["min"] = json!(min);
        }
        copy.conn
            .as_mut()
            .map_or(Ok(()), |c| c.send_control(&json!({ "join": join })))?;
        self.copies.push(copy);
        Ok(self.copies.len() - 1)
    }

    /// Waits for the relay's answer to a copy's join: its seat, or why it was refused.
    fn answer(&mut self, copy: usize) -> Result<(), String> {
        let copy = &mut self.copies[copy];
        let until = Instant::now() + WAIT;
        while copy.join == json!({}) && Instant::now() < until {
            copy.drain(Duration::from_millis(20))?;
            if let Some(at) = copy
                .controls
                .iter()
                .position(|c| c.get("joined").is_some() || c.get("refused").is_some())
            {
                let answer = copy.controls.remove(at);
                copy.join = match answer.get("joined") {
                    Some(joined) => joined.clone(),
                    None => json!({"refused": answer["refused"]}),
                };
            }
        }
        copy.player = copy.join["player"].as_u64().unwrap_or(0) as u8;
        if copy.join.get("refused").is_some() {
            copy.leave();
        }
        Ok(())
    }

    /// Copy `copy` sends the relay a control message.
    fn say(&mut self, copy: usize, message: Value) -> Result<(), String> {
        match self.copies[copy].conn.as_mut() {
            Some(conn) => conn.send_control(&message),
            None => Ok(()),
        }
    }

    /// Copy `copy` is handed `want` under `key` within the wait, or the relay@2 check fails,
    /// saying `what` it was handed instead.
    fn handed(&mut self, copy: usize, key: &str, want: &Value, what: &str) -> Result<(), String> {
        let got = self.copies[copy].control(key, WAIT)?;
        if got.as_ref().map(|g| &g[key]) != Some(want) {
            self.fail(
                "relay@2",
                format!("{what}: a copy was handed {got:?}, not {key} {want}"),
            );
        }
        Ok(())
    }

    fn refused(&self, copy: usize) -> Option<&str> {
        self.copies[copy].join["refused"].as_str()
    }

    /// Two copies of a new match, both seated and started.
    fn pair(&mut self) -> Result<(usize, usize), String> {
        let game = self.new_match();
        let (a, b) = (self.join(game, 2, true)?, self.join(game, 2, false)?);
        for c in [a, b] {
            let hex = wire::hex(&game);
            if self.copies[c].join.get("player").is_none() {
                let answer = self.copies[c].join.clone();
                self.fail(
                    "joining",
                    format!("a join to match {hex} with a free seat was answered {answer}"),
                );
            } else if self.copies[c].control("start", WAIT)?.is_none() {
                self.fail(
                    "joining",
                    format!("match {hex} got no start once both seats were taken"),
                );
            }
        }
        if self.copies[a].player == self.copies[b].player {
            self.fail(
                "joining",
                "the two copies of a match were given one player number".into(),
            );
        }
        Ok((a, b))
    }

    /// Sends `frames` frames from each copy, at three quarters of the hello's rate, while taking
    /// what arrives.
    fn exchange(&mut self, copies: &[usize], frames: u32) -> Result<(), String> {
        let gap = Duration::from_secs_f64(1.0 / (self.limits.frames_per_s as f64 * 0.75));
        for i in 0..frames {
            for &c in copies {
                let frame =
                    self.copies[c].frame(i, (i as u64 * 31 + c as u64).to_le_bytes().to_vec());
                self.copies[c].send(frame)?;
                self.copies[c].drain(Duration::from_millis(1))?;
            }
            std::thread::sleep(gap);
        }
        let until = Instant::now() + WAIT;
        while Instant::now() < until
            && copies
                .iter()
                .any(|&c| (self.copies[c].received.len() as u32) < frames)
        {
            for &c in copies {
                self.copies[c].drain(Duration::from_millis(5))?;
            }
        }
        Ok(())
    }

    /// What each copy received against what the other copies of its match sent.
    fn forwarding(&mut self) {
        let mut failures = Vec::new();
        for (i, c) in self.copies.iter().enumerate() {
            let peers: Vec<&Copy> = self
                .copies
                .iter()
                .enumerate()
                .filter(|(j, o)| *j != i && o.game == c.game && o.join.get("player").is_some())
                .map(|(_, o)| o)
                .collect();
            let mut expected: Vec<&Vec<u8>> = Vec::new();
            for p in &peers {
                expected.extend(
                    p.sent
                        .iter()
                        .filter(|f| f.len() as u64 <= wire::FRAME_BYTES),
                );
            }
            for f in &c.received {
                let game: MatchId = f
                    .get(..16)
                    .and_then(|g| g.try_into().ok())
                    .unwrap_or_default();
                if game != c.game {
                    failures.push(format!(
                        "a frame of match {} reached copy {i}, a copy of match {}",
                        wire::hex(&game),
                        wire::hex(&c.game)
                    ));
                } else if !expected.contains(&f) {
                    failures.push(format!(
                        "copy {i} of match {} received a frame no other copy of its match sent",
                        wire::hex(&c.game)
                    ));
                }
            }
            if c.streamed > 0 {
                failures.push(format!(
                    "copy {i} of match {} was sent {} frames on its stream, each small enough for a datagram",
                    wire::hex(&c.game),
                    c.streamed
                ));
            }
            if c.join.get("player").is_some() {
                for p in &peers {
                    let theirs: Vec<&Vec<u8>> = c
                        .received
                        .iter()
                        .filter(|f| f.starts_with(&c.game) && f.get(16) == Some(&p.player))
                        .collect();
                    let sent: Vec<&Vec<u8>> = p
                        .sent
                        .iter()
                        .filter(|f| f.len() as u64 <= wire::FRAME_BYTES)
                        .collect();
                    if !sent.starts_with(&theirs)
                        || (p.conn.is_some() && theirs.len() != sent.len())
                    {
                        failures.push(format!("copy {i} of match {} received {} of player {}'s {} frames, or out of order", wire::hex(&c.game), theirs.len(), p.player, sent.len()));
                    }
                }
                let read = read(&c.received, &c.game, c.player, 2);
                failures.extend(read.into_iter().map(|f| format!("copy {i}'s reader: {f}")));
            }
        }
        self.checks.insert("forwarding", failures);
    }
}

/// The relay suite against the relay `relay` names, trusting the PEM authorities `ca`, or the platform's: its report.
pub fn run(relay: &str, ca: Option<&[u8]>, over: Over) -> Value {
    let host = crate::macos::host(relay);
    let mut run = Run {
        relay: relay.to_string(),
        ca: ca.unwrap_or_default().to_vec(),
        roots: ca.map_or_else(platform_authorities, |_| RootCertStore::empty()),
        over,
        copies: vec![],
        hello: Value::Null,
        limits: wire::SHIPPED,
        checks: [
            "hello",
            "joining",
            "forwarding",
            "keeps_nothing",
            "closing",
            "relay@2",
            "relay@3",
        ]
        .into_iter()
        .map(|c| (c, vec![]))
        .collect(),
        next_match: 0,
    };
    let stopped = match play(&mut run) {
        Ok(()) => false,
        Err(e) => {
            run.fail("joining", e);
            true
        }
    };
    let checks: serde_json::Map<String, Value> = run
        .checks
        .iter()
        .map(|(name, failures)| {
            let status = match (failures.is_empty(), stopped) {
                (false, _) => "FAIL",
                (true, true) => "INCONCLUSIVE",
                (true, false) => "PASS",
            };
            (
                name.to_string(),
                json!({"status": status, "failures": failures}),
            )
        })
        .collect();
    let pass = run.checks.values().all(Vec::is_empty);
    json!({
        "suite": "relay@1",
        "relay": host,
        "transport": over.name(),
        "hello": {"protocol": run.hello["protocol"], "digest": run.hello["digest"]},
        "limits": run.hello["limits"],
        "status": if pass { "PASS" } else { "FAIL" },
        "checks": checks,
        "connections": run.copies.iter().map(Copy::json).collect::<Vec<_>>(),
    })
}

fn play(run: &mut Run) -> Result<(), String> {
    let (conn, hello) = run.open(None)?;
    conn.close();
    run.hello = hello.clone();
    match check_hello(&crate::macos::host(&run.relay), &hello) {
        Ok(limits) => run.limits = limits,
        Err(why) => run.fail("hello", why),
    }

    relay2(run)?;
    rooms(run)?;
    relay3(run)?;

    // Joining: two matches at once, each seated and started; a third copy is refused full, a join
    // to a match never opened unknown.
    let (a0, a1) = run.pair()?;
    let (b0, b1) = run.pair()?;
    let game_a = run.copies[a0].game;
    let full = run.join(game_a, 2, false)?;
    if run.refused(full) != Some("full") {
        let answer = run.copies[full].join.clone();
        run.fail("joining", format!("a third join to the two-seat match {} before its first frame was answered {answer}, not refused full", wire::hex(&game_a)));
    }
    let never = run.new_match();
    let unknown = run.join(never, 2, false)?;
    if run.refused(unknown) != Some("unknown") {
        let answer = run.copies[unknown].join.clone();
        run.fail("joining", format!("a join that opens nothing, to match {}, never opened, was answered {answer}, not refused unknown", wire::hex(&never)));
    }

    // Forwarding: each copy of both matches sends its frames; each must get only its peer's.
    run.exchange(&[a0, a1, b0, b1], FRAMES)?;
    let started = run.join(game_a, 2, false)?;
    if run.refused(started) != Some("started") {
        let answer = run.copies[started].join.clone();
        run.fail("joining", format!("a join to the full match {} after its first frame was answered {answer}, not refused started", wire::hex(&game_a)));
    }

    // Keeping nothing: match A's copies leave; the other hears why, and a join to A is unknown.
    run.copies[a0].leave();
    let left = run.copies[a1].control("closed", WAIT)?;
    let want =
        json!({"match": wire::hex(&game_a), "player": run.copies[a0].player, "reason": "left"});
    if left.as_ref().map(|c| &c["closed"]) != Some(&want) {
        run.fail(
            "closing",
            format!(
                "when a copy of match {} left, its peer was told {left:?}, not closed {want}",
                wire::hex(&game_a)
            ),
        );
    }
    run.copies[a1].leave();
    let ended = run.join(game_a, 2, false)?;
    if run.refused(ended) != Some("unknown") {
        let answer = run.copies[ended].join.clone();
        run.fail("keeps_nothing", format!("a join to match {}, which ended when its copies left, was answered {answer}, not refused unknown", wire::hex(&game_a)));
    }
    run.forwarding();
    run.copies[b0].leave();
    run.copies[b1].leave();

    // Closing: one frame past frame_bytes, and frames_per_s passed for 3 seconds running.
    let (c0, c1) = run.pair()?;
    // Steps of the most bytes a step holds, until the frame passes frame_bytes.
    let mut big = run.copies[c0].frame(0, vec![]);
    big.steps = vec![
        vec![7; u16::MAX as usize];
        run.limits.frame_bytes as usize / (u16::MAX as usize + 2) + 1
    ];
    run.copies[c0].send(big)?;
    closed_for(run, c0, c1, "size")?;
    let (d0, d1) = run.pair()?;
    let flooding_since = Instant::now();
    let flood_per_s = FLOOD_TIMES_FRAMES_PER_S * run.limits.frames_per_s as f64;
    let mut step = 0;
    'flood: while run.copies[d1]
        .controls
        .iter()
        .all(|c| c.get("closed").is_none())
        && flooding_since.elapsed() < FLOOD_FOR
    {
        let due_by_the_clock = (flooding_since.elapsed().as_secs_f64() * flood_per_s) as u32 + 1;
        while step < due_by_the_clock {
            let frame = run.copies[d0].frame(step, vec![1]);
            if run.copies[d0].send(frame).is_err() {
                break 'flood;
            }
            step += 1;
        }
        run.copies[d1].drain(Duration::from_millis(1))?;
    }
    closed_for(run, d0, d1, "rate")?;
    for c in [c1, d1] {
        run.copies[c].leave();
    }
    Ok(())
}

/// #277: relay@2 beside relay@1. A connection that asks for it by the WebSocket subprotocol gets
/// its hello, with its committed digest; in a match of two such copies, each of relay@2's messages
/// one copy sends reaches the other, as sent, naming the sender's seat.
fn relay2(run: &mut Run) -> Result<(), String> {
    let host = crate::macos::host(&run.relay);
    let (conn, hello) = run.open(Some(wire::PROTOCOL2))?;
    conn.close();
    if let Err(why) = check_hello_as(&host, &hello, wire::PROTOCOL2) {
        run.fail("relay@2", why);
        return Ok(());
    }
    let game = run.new_match();
    let a = run.join_as(game, 2, true, Some(wire::PROTOCOL2))?;
    let b = run.join_as(game, 2, false, Some(wire::PROTOCOL2))?;
    for c in [a, b] {
        if run.copies[c].control("start", WAIT)?.is_none() {
            run.fail(
                "relay@2",
                format!("a relay@2 match {} never started", wire::hex(&game)),
            );
            return Ok(());
        }
    }
    let hex = wire::hex(&game);
    let sent = [
        json!({"holds": {"match": hex, "player": 1, "last": 7}}),
        json!({"seat": {"match": hex, "player": run.copies[a].player, "state": "absent", "after": 3}}),
        json!({"catch_up": {"match": hex, "from": 2}}),
    ];
    for m in &sent {
        if let Some(conn) = run.copies[a].conn.as_mut() {
            conn.send_control(m)?;
        }
        let key = m
            .as_object()
            .and_then(|o| o.keys().next())
            .cloned()
            .unwrap_or_default();
        let mut want = m[&key].clone();
        want["sender"] = json!(run.copies[a].player);
        let got = run.copies[b].control(&key, WAIT)?;
        if got.as_ref().map(|g| &g[&key]) != Some(&want) {
            run.fail("relay@2", format!("a relay@2 copy of match {hex} sent {m}, and its peer was handed {got:?}, not {key} {want}"));
        }
    }
    run.copies[a].leave();
    run.copies[b].leave();
    Ok(())
}

/// #278: a room, relay@2's. A match whose opening join names `min` starts on its first player's
/// `begin` with whoever is seated, under the match ID that copy drew; a Join after the start is
/// handed to the copies as a `knock` and seated, with the running match's start, once one says the
/// lobby is open, else refused `started`; and once every copy says the match `finished`, the room
/// starts its next on the same connections.
fn rooms(run: &mut Run) -> Result<(), String> {
    let two = Some(wire::PROTOCOL2);
    let game = run.new_match();
    let hex = wire::hex(&game);
    let a = run.enter(game, 4, true, two, Some(2))?;
    run.answer(a)?;
    run.handed(
        a,
        "seated",
        &json!({"match": hex, "seats": [0]}),
        "a room's first join",
    )?;
    let b = run.enter(game, 4, false, two, Some(2))?;
    run.answer(b)?;
    for c in [a, b] {
        let seated = json!({"match": hex, "seats": [0, 1]});
        run.handed(c, "seated", &seated, "a room's second join")?;
    }
    // Two of four seats taken start nothing, and neither does a begin from the second player.
    run.say(b, json!({"begin": {"match": hex}}))?;
    for c in [a, b] {
        if let Some(start) = run.copies[c].control("start", Duration::from_millis(400))? {
            let what = format!(
                "a room of two to four started with no begin from its first player: {start}"
            );
            run.fail("relay@2", what);
            return Ok(());
        }
    }
    // The first player's begin starts it with the seats taken, under the ID it drew.
    let first = run.new_match();
    run.say(
        a,
        json!({"begin": {"match": hex, "next": wire::hex(&first)}}),
    )?;
    let start = json!({"players": 4, "seats": [0, 1], "match": wire::hex(&first)});
    for c in [a, b] {
        run.handed(
            c,
            "start",
            &start,
            "the first player's begin with two seats empty",
        )?;
        // The room's copies play that match from here: its ID is the one their frames carry.
        run.copies[c].game = first;
    }
    let sent = Frame {
        game: first,
        player: 0,
        confirmed: 0,
        first: 0,
        steps: vec![vec![1]],
    };
    run.copies[a].send(sent.clone())?;
    run.copies[b].drain(Duration::from_millis(400))?;
    if !run.copies[b].received.contains(&sent.encode()) {
        let what = format!(
            "a frame of the match {} a room began wasn't forwarded",
            wire::hex(&first)
        );
        run.fail("relay@2", what);
    }
    // A Join after the start waits for a copy's word: closed, it is refused started.
    let knock = json!({"match": wire::hex(&first), "player": 2});
    let late = run.enter(game, 4, false, two, Some(2))?;
    for c in [a, b] {
        run.handed(c, "knock", &knock, "a join to a room's running match")?;
    }
    run.say(
        a,
        json!({"admit": {"match": wire::hex(&first), "player": 2, "open": false}}),
    )?;
    run.answer(late)?;
    if run.refused(late) != Some("started") {
        let what = format!(
            "a join a copy said the lobby is closed to was answered {}, not refused started",
            run.copies[late].join
        );
        run.fail("relay@2", what);
    }
    // Open, it takes the seat and is handed the running match's start.
    let late = run.enter(game, 4, false, two, Some(2))?;
    for c in [a, b] {
        run.handed(
            c,
            "knock",
            &knock,
            "a second join to a room's running match",
        )?;
    }
    run.say(
        b,
        json!({"admit": {"match": wire::hex(&first), "player": 2, "open": true, "at": 7}}),
    )?;
    run.answer(late)?;
    if run.copies[late].join != json!({"player": 2}) {
        let what = format!(
            "a join a copy said the lobby is open to was answered {}, not seated as player 2",
            run.copies[late].join
        );
        run.fail("relay@2", what);
        return Ok(());
    }
    let mut running = start.clone();
    running["late"] = json!(true);
    running["at"] = json!(7);
    run.handed(late, "start", &running, "a join seated in a running match")?;
    run.copies[late].game = first;
    // Finished on every copy, the room starts its next match on the same connections.
    for c in [a, b, late] {
        run.copies[c].controls.clear();
        run.say(c, json!({"finished": {"match": wire::hex(&first)}}))?;
    }
    let next = run.new_match();
    run.handed(
        a,
        "seated",
        &json!({"match": hex, "seats": [0, 1, 2]}),
        "a room whose match finished",
    )?;
    run.say(
        a,
        json!({"begin": {"match": hex, "next": wire::hex(&next)}}),
    )?;
    let again = json!({"players": 4, "seats": [0, 1, 2], "match": wire::hex(&next)});
    for c in [a, b, late] {
        run.handed(
            c,
            "start",
            &again,
            "the first player's begin after a finished match",
        )?;
    }
    for c in [a, b, late] {
        run.copies[c].leave();
    }
    Ok(())
}

fn card(run: &mut Run) -> String {
    let id = run.new_match();
    wire::hex(&id).repeat(2)
}

fn finder(run: &mut Run, card: &str) -> Result<(usize, Value), String> {
    let (mut conn, _) = run.open(Some(wire::PROTOCOL3))?;
    conn.send_control(&json!({"find": {"card": card}}))?;
    run.copies.push(Copy {
        conn: Some(conn),
        game: [0; 16],
        join: json!({}),
        player: 0,
        sent: vec![],
        received: vec![],
        controls: vec![],
        streamed: 0,
    });
    let copy = run.copies.len() - 1;
    let until = Instant::now() + WAIT;
    while Instant::now() < until {
        run.copies[copy].drain(Duration::from_millis(20))?;
        let answered = |c: &Value| c.get("found").is_some() || c.get("refused").is_some();
        let controls = &mut run.copies[copy].controls;
        if let Some(at) = controls.iter().position(answered) {
            let answer = controls.remove(at);
            let found = answer["found"]["match"].as_str().and_then(wire::match_id);
            run.copies[copy].game = found.unwrap_or_default();
            run.copies[copy].player = answer["found"]["seat"].as_u64().unwrap_or(0) as u8;
            return Ok((copy, answer));
        }
    }
    Ok((copy, Value::Null))
}

fn seat_found(run: &mut Run, copy: usize, players: u8) -> Result<(), String> {
    let (game, open) = (
        wire::hex(&run.copies[copy].game),
        run.copies[copy].player == 0,
    );
    let join = json!({"join": {"match": game, "players": players, "open": open}});
    run.say(copy, join)?;
    run.answer(copy)
}

fn relay3(run: &mut Run) -> Result<(), String> {
    let host = crate::macos::host(&run.relay);
    let (conn, hello) = run.open(Some(wire::PROTOCOL3))?;
    conn.close();
    if let Err(why) = check_hello_as(&host, &hello, wire::PROTOCOL3) {
        run.fail("relay@3", why);
        return Ok(());
    }
    let Some(finds_per_s) = hello["limits"]["finds_per_s"].as_u64().filter(|n| *n > 0) else {
        run.fail(
            "relay@3",
            format!("its relay@3 hello names no finds_per_s: {hello}"),
        );
        return Ok(());
    };
    let (mine, theirs) = (card(run), card(run));
    let (a, found_a) = finder(run, &mine)?;
    let (b, found_b) = finder(run, &mine)?;
    let (x, found_x) = finder(run, &theirs)?;
    let room = found_a["found"]["match"].clone();
    let second = json!({"match": room, "seat": 1});
    if found_a["found"]["seat"] != json!(0) || found_b["found"] != second {
        let why = format!("two finds of one card were answered {found_a} and {found_b}");
        run.fail("relay@3", why);
        return Ok(());
    }
    if found_x["found"]["seat"] != json!(0) || found_x["found"]["match"] == room {
        let why = format!("a find of another card than room {room}'s was answered {found_x}");
        run.fail("relay@3", why);
    }
    for c in [a, b] {
        seat_found(run, c, 2)?;
        let start = format!("c3RhcnQ{c}");
        run.say(c, json!({"card": {"match": room, "start": start}}))?;
        if run.copies[c].join["player"] != json!(run.copies[c].player) {
            let join = run.copies[c].join.clone();
            run.fail(
                "relay@3",
                format!("a join to its seat of room {room} was answered {join}"),
            );
        }
    }
    for c in [a, b] {
        if run.copies[c].control("start", WAIT)?.is_none() {
            run.fail("relay@3", format!("the found room {room} never started"));
            return Ok(());
        }
    }
    for (to, from) in [(b, a), (a, b)] {
        let start = format!("c3RhcnQ{from}");
        let seat = run.copies[from].player;
        let card = json!({"card": {"match": room, "start": start, "from": seat}});
        let handed = run.copies[to].control("card", WAIT)?;
        if handed.as_ref() != Some(&card) {
            let why = format!("seat {seat}'s card in room {room} reached the other as {handed:?}");
            run.fail("relay@3", why);
        }
    }
    let sent = run.copies[a].frame(0, vec![5]);
    run.copies[a].send(sent.clone())?;
    run.copies[b].drain(Duration::from_millis(400))?;
    if !run.copies[b].received.contains(&sent.encode()) {
        run.fail(
            "relay@3",
            format!("a frame of the found room {room} wasn't forwarded"),
        );
    }
    let (bad, refused) = finder(run, "not a card")?;
    if refused != json!({"refused": "card"}) {
        run.fail(
            "relay@3",
            format!("a find of no card was answered {refused}"),
        );
    }
    let game = run.copies[a].game;
    for c in [a, b, x, bad] {
        run.copies[c].leave();
    }
    let ended = run.join_as(game, 2, false, Some(wire::PROTOCOL3))?;
    if run.refused(ended) != Some("unknown") {
        let answer = run.copies[ended].join.clone();
        let why = format!("a join to the closed found room {room} was answered {answer}");
        run.fail("keeps_nothing", why);
    }
    let (again, found) = finder(run, &mine)?;
    if found["found"]["seat"] != json!(0) || found["found"]["match"] == room {
        let why = format!("a find of the closed room {room}'s card was answered {found}");
        run.fail("keeps_nothing", why);
    }
    run.copies[again].leave();
    let (flood, _) = finder(run, &theirs)?;
    let per_s = finds_per_s as f64 + 2.0;
    let since = Instant::now();
    let mut sent = 1;
    let mut told = None;
    while told.is_none() && since.elapsed() < FLOOD_FOR && run.copies[flood].conn.is_some() {
        let due = (since.elapsed().as_secs_f64() * per_s) as u32 + 1;
        while sent < due {
            if run.say(flood, json!({"find": {"card": theirs}})).is_err() {
                run.copies[flood].conn = None;
                break;
            }
            sent += 1;
        }
        if run.copies[flood].drain(Duration::from_millis(20)).is_err() {
            run.copies[flood].conn = None;
        }
        let controls = &run.copies[flood].controls;
        told = controls.iter().find(|c| c.get("closed").is_some()).cloned();
    }
    if told != Some(json!({"closed": {"reason": "finds"}})) {
        let why = format!("past finds_per_s {finds_per_s}, a connection was told {told:?}");
        run.fail("closing", why);
    }
    run.copies[flood].leave();
    Ok(())
}

/// The relay closed `culprit`'s connection and told its peer why.
fn closed_for(run: &mut Run, culprit: usize, peer: usize, reason: &str) -> Result<(), String> {
    let closed = run.copies[peer].control("closed", WAIT)?;
    let game = wire::hex(&run.copies[culprit].game);
    let want = json!({"match": game, "player": run.copies[culprit].player, "reason": reason});
    if closed.as_ref().map(|c| &c["closed"]) != Some(&want) {
        run.fail("closing", format!("past its {reason} limit, a copy of match {game} wasn't closed with its peer told {want}: {closed:?}"));
    }
    // Its connection is gone: the next read says so.
    if let Some(conn) = run.copies[culprit].conn.as_mut() {
        let gone = (0..200).any(|_| conn.next(Duration::from_millis(20)).is_err());
        if !gone {
            run.fail(
                "closing",
                format!("past its {reason} limit, a copy of match {game} still had its connection"),
            );
        }
    }
    run.copies[culprit].conn = None;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frames(player: u8, firsts: &[u32], big_endian: bool) -> Vec<Vec<u8>> {
        firsts
            .iter()
            .map(|&first| {
                let mut b = Frame {
                    game: [1; 16],
                    player,
                    confirmed: 0,
                    first,
                    steps: vec![vec![0]],
                }
                .encode();
                if big_endian {
                    b[21..25].copy_from_slice(&first.to_be_bytes());
                }
                b
            })
            .collect()
    }

    #[test]
    fn the_reader_names_the_field_and_the_client() {
        assert_eq!(
            read(&frames(1, &[0, 1, 2, 1, 3], false), &[1; 16], 0, 2),
            Vec::<String>::new()
        );
        let failures = read(&frames(1, &[0, 1, 2], true), &[1; 16], 0, 2);
        assert!(
            failures
                .iter()
                .any(|f| f.contains("field first") && f.contains("player 1")),
            "{failures:?}"
        );
        let other = read(&frames(1, &[0], false), &[2; 16], 0, 2);
        assert!(other[0].contains("field match"), "{other:?}");
    }
}
