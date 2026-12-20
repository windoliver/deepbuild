use std::io::BufRead;
use std::time::{Duration, Instant};

use deep_relay::macos::{Connection, Event};
use deep_relay::wire::{self, Frame, MatchId, WideFrame};
use serde_json::{json, Value};
use std::collections::HashMap;

const SEATS: usize = 8;
const STEPS_PER_S: u32 = 60;
const ENTRY_BYTES: usize = 48;
const JOINING_AT_ONCE: usize = 16;
const WAIT: Duration = Duration::from_secs(10);

enum Fault {
    Closed(String),
    Wrong(String),
}

struct Seat {
    conn: Connection,
    game: MatchId,
    player: usize,
    step: u32,
    next: [u32; SEATS],
}

impl Seat {
    fn join(relay: &str, ca: &[u8], game: MatchId) -> Result<Seat, String> {
        let (mut conn, _) = Connection::open(relay, ca)?;
        let join = json!({"match": wire::hex(&game), "players": SEATS, "open": true});
        conn.send_control(&json!({ "join": join }))?;
        let player = loop {
            match conn.next(WAIT)? {
                Some(Event::Control(c)) if c.get("joined").is_some() => {
                    break c["joined"]["player"].as_u64().unwrap_or_default() as usize
                }
                Some(Event::Control(c)) if c.get("refused").is_some() => {
                    return Err(format!("a join to match {} got {c}", wire::hex(&game)))
                }
                Some(_) => {}
                None => return Err(format!("a join to match {} got none", wire::hex(&game))),
            }
        };
        Ok(Seat {
            conn,
            game,
            player,
            step: 0,
            next: [0; SEATS],
        })
    }

    fn send(&mut self, epoch: Instant) -> Result<(), Fault> {
        let mut entry = vec![0; ENTRY_BYTES];
        entry[..8].copy_from_slice(&(epoch.elapsed().as_nanos() as u64).to_le_bytes());
        let frame = Frame {
            game: self.game,
            player: self.player as u8,
            confirmed: 0,
            first: self.step,
            steps: vec![entry],
        };
        self.step += 1;
        (self.conn.send_frame(frame.encode())).map_err(Fault::Closed)
    }

    fn take(&mut self, wait: Duration, epoch: Instant, took: &mut [Vec<u32>]) -> Result<(), Fault> {
        let Some(Event::Frame(bytes)) = self.conn.next(wait).map_err(Fault::Closed)? else {
            return Ok(());
        };
        let now = epoch.elapsed().as_nanos() as u64;
        let here = format!("player {} of match {}", self.player, wire::hex(&self.game));
        let frame = Frame::decode(&bytes).map_err(|e| Fault::Wrong(format!("{here} got {e}")))?;
        let from = frame.player as usize;
        let what = format!("step {} of player {from}", frame.first);
        if frame.game != self.game {
            let theirs = wire::hex(&frame.game);
            return Err(Fault::Wrong(format!(
                "{what} of match {theirs} crossed to {here}"
            )));
        }
        if from == self.player || from >= SEATS || frame.first != self.next[from] {
            let next = self.next.get(from).copied().unwrap_or_default();
            return Err(Fault::Wrong(format!(
                "{what} reached {here}, not step {next}"
            )));
        }
        self.next[from] += 1;
        let sent = frame.steps[0].get(..8).and_then(|b| b.try_into().ok());
        let sent = u64::from_le_bytes(sent.unwrap_or_default());
        took[from].push((now.saturating_sub(sent) / 1000) as u32);
        Ok(())
    }

    fn play(
        &mut self,
        epoch: Instant,
        from: Instant,
        steps: u32,
    ) -> (Vec<Vec<u32>>, Option<Fault>) {
        let mut took: Vec<_> = (0..SEATS)
            .map(|_| Vec::with_capacity(steps as usize))
            .collect();
        let fault = self.steps(epoch, from, steps, &mut took).err();
        (took, fault)
    }

    fn steps(
        &mut self,
        epoch: Instant,
        from: Instant,
        steps: u32,
        took: &mut [Vec<u32>],
    ) -> Result<(), Fault> {
        for step in 0..steps {
            let due = from + Duration::from_secs(1) * step / STEPS_PER_S;
            while let Some(wait) = due.checked_duration_since(Instant::now()) {
                self.take(wait, epoch, took)?;
            }
            self.send(epoch)?;
        }
        let until = Instant::now() + WAIT;
        let behind = |seat: &Seat| {
            (seat.next.iter().enumerate()).any(|(p, next)| p != seat.player && *next < seat.step)
        };
        while behind(self) && Instant::now() < until {
            self.take(Duration::from_millis(20), epoch, took)?;
        }
        Ok(())
    }
}

struct Load {
    relay: String,
    ca: Vec<u8>,
    epoch: Instant,
    matches: u64,
    playing: Vec<Seat>,
    waiting: Vec<Seat>,
    locked: Vec<Lock>,
}

impl Load {
    fn game(&mut self) -> MatchId {
        self.matches += 1;
        let mut game = [0x58; 16];
        game[..8].copy_from_slice(&self.matches.to_be_bytes());
        game
    }

    fn join(&mut self, seats: usize, of_each_match: usize) -> Result<Vec<Seat>, String> {
        let mut games = Vec::with_capacity(seats);
        while games.len() < seats {
            let (game, left) = (self.game(), seats - games.len());
            games.extend(std::iter::repeat_n(game, left.min(of_each_match)));
        }
        let (relay, ca) = (&self.relay, &self.ca);
        let each = seats.div_ceil(JOINING_AT_ONCE).max(1);
        std::thread::scope(|s| {
            let joins = games.chunks(each).map(|games| {
                s.spawn(move || {
                    let seats = games.iter().map(|game| Seat::join(relay, ca, *game));
                    seats.collect::<Result<Vec<_>, _>>()
                })
            });
            let joins: Vec<_> = joins.collect();
            let mut joined = Vec::with_capacity(seats);
            for join in joins {
                joined.extend(join.join().map_err(|_| "a joining thread stopped")??);
            }
            Ok(joined)
        })
    }

    fn play(&mut self, steps: u32) -> Value {
        self.playing.sort_by_key(|seat| (seat.game, seat.player));
        let (epoch, count) = (self.epoch, self.playing.len() as u32);
        let from = Instant::now() + Duration::from_millis(50);
        let played: Vec<_> = std::thread::scope(|s| {
            let seats = self.playing.iter_mut().zip(0..);
            let plays = seats.map(|(seat, i): (_, u32)| {
                let from = from + Duration::from_secs(1) * i / (STEPS_PER_S * count);
                s.spawn(move || seat.play(epoch, from, steps))
            });
            let plays: Vec<_> = plays.collect();
            plays.into_iter().flat_map(|p| p.join()).collect()
        });
        let mut faults = Vec::new();
        let mut closed = 0;
        for (_, fault) in &played {
            match fault {
                Some(Fault::Closed(why)) => {
                    closed += 1;
                    faults.push(why.clone());
                }
                Some(Fault::Wrong(why)) => faults.push(why.clone()),
                None => {}
            }
        }
        let mut forward_us = Vec::with_capacity(played.len() * steps as usize);
        for (seats, took) in self.playing.chunks(SEATS).zip(played.chunks(SEATS)) {
            for from in 0..SEATS {
                for step in 0..steps as usize {
                    let others = took.iter().enumerate().filter(|(to, _)| *to != from);
                    let times: Option<Vec<u32>> = others
                        .map(|(_, (took, _))| took[from].get(step).copied())
                        .collect();
                    match times.and_then(|t| t.into_iter().max()) {
                        Some(last) => forward_us.push(last),
                        None => faults.push(format!(
                            "frame {step} of player {from} of match {} never reached all of its match",
                            wire::hex(&seats[from].game)
                        )),
                    }
                }
            }
        }
        json!({"frames": count * steps, "forward_us": forward_us, "closed": closed, "fault": faults.first()})
    }

    fn close(&mut self) -> Value {
        let mut seats: Vec<Seat> = self
            .playing
            .drain(..)
            .chain(self.waiting.drain(..))
            .collect();
        let each = seats.len().div_ceil(JOINING_AT_ONCE).max(1);
        let closed: usize = std::thread::scope(|s| {
            let mut ends = Vec::new();
            while !seats.is_empty() {
                let some = seats.split_off(seats.len().saturating_sub(each));
                ends.push(s.spawn(move || {
                    let held = some.into_iter().map(|mut seat| loop {
                        match seat.conn.next(Duration::ZERO) {
                            Ok(Some(_)) => {}
                            Ok(None) => {
                                seat.conn.close();
                                break 0;
                            }
                            Err(_) => break 1,
                        }
                    });
                    held.sum::<usize>()
                }));
            }
            ends.into_iter().flat_map(|end| end.join()).sum()
        });
        json!({ "closed": closed })
    }

    fn answer(&mut self, line: &str) -> Result<Value, String> {
        let (what, count) = line.split_once(' ').unwrap_or((line, "0"));
        let count = count.split(' ').next().unwrap_or("0");
        let count: usize = count.parse().map_err(|_| format!("no count in {line}"))?;
        match what {
            "seat" => {
                let joined = self.join(count * SEATS, SEATS)?;
                self.playing.extend(joined);
                Ok(json!({"playing": self.playing.len()}))
            }
            "wait" => {
                let joined = self.join(count, SEATS - 1)?;
                self.waiting.extend(joined);
                Ok(json!({"waiting": self.waiting.len()}))
            }
            "play" => Ok(self.play(count as u32)),
            "close" => Ok(self.close()),
            "lockseat" => {
                let n = counts(line)?;
                self.lockseat(n[0], *n.get(1).unwrap_or(&n[0]))
            }
            "lockstep" => {
                let n = counts(line)?;
                match n[..] {
                    [steps, entry, start_ms] => {
                        Ok(self.lockstep(steps as u32, entry, start_ms as u64))
                    }
                    _ => Err(format!("no steps, entry bytes and start in {line}")),
                }
            }
            _ => Err(format!("no load command {line}")),
        }
    }
}

/// #5870 spike: the counts after a command's name.
fn counts(line: &str) -> Result<Vec<usize>, String> {
    let words = line.split(' ').skip(1).map(str::parse::<usize>);
    let counts: Vec<usize> = words
        .collect::<Result<_, _>>()
        .map_err(|_| format!("no counts in {line}"))?;
    if counts.is_empty() {
        return Err(format!("no counts in {line}"));
    }
    Ok(counts)
}

/// #5870 spike: lockstep at 20 match steps a second, one match of every seat.
const LOCK_HZ: u32 = 20;
/// A pass ends here, whatever step its copies reached.
const LOCK_CAP: Duration = Duration::from_secs(120);
/// The spike's driver threads' stacks: 8,192 of them at the default 8 MiB would reserve 64 GiB.
const LOCK_STACK: usize = 1 << 20;

/// One copy in a lockstep match: what it holds of each step, and what it received.
struct Lock {
    conn: Connection,
    game: MatchId,
    player: u16,
    players: usize,
    /// Each step's messages held: other copies' frames, or every seat at once from a merged frame.
    have: HashMap<u32, usize>,
    bytes: u64,
    frames: u64,
    said: HashMap<String, u32>,
}

struct LockRun {
    player: u16,
    bytes: u64,
    frames: u64,
    steps_run: u32,
    seconds: f64,
    /// For each step: from this copy sending it to holding every copy's message for it.
    confirm_us: Vec<u64>,
    fault: Option<String>,
    said: HashMap<String, u32>,
}

impl Lock {
    fn join(relay: &str, ca: &[u8], game: MatchId, players: usize) -> Result<Lock, String> {
        let (mut conn, _) = Connection::open(relay, ca)?;
        let join = json!({"match": wire::hex(&game), "players": players, "open": true});
        conn.send_control(&json!({ "join": join }))?;
        let player = loop {
            match conn.next(WAIT)? {
                Some(Event::Control(c)) if c.get("joined").is_some() => {
                    break c["joined"]["player"].as_u64().unwrap_or_default() as u16
                }
                Some(Event::Control(c)) if c.get("refused").is_some() => {
                    return Err(format!("a join to match {} got {c}", wire::hex(&game)))
                }
                Some(_) => {}
                None => return Err(format!("a join to match {} got none", wire::hex(&game))),
            }
        };
        Ok(Lock {
            conn,
            game,
            player,
            players,
            have: HashMap::new(),
            bytes: 0,
            frames: 0,
            said: HashMap::new(),
        })
    }

    fn holds(&self, step: u32) -> bool {
        self.have.get(&step).copied().unwrap_or(0) >= self.players - 1
    }

    fn take(&mut self, wait: Duration) -> Result<bool, String> {
        let Some(event) = self.conn.next(wait)? else {
            return Ok(false);
        };
        let bytes = match event {
            Event::Frame(bytes) => bytes,
            Event::Control(c) => {
                // What the relay said during play, by its name: a `closed` with its reason.
                let name = c.as_object().and_then(|o| o.keys().next().cloned());
                let mut name = name.unwrap_or_default();
                if let Some(reason) = c.pointer("/closed/reason").and_then(Value::as_str) {
                    name = format!("closed {reason}");
                }
                *self.said.entry(name).or_insert(0) += 1;
                return Ok(true);
            }
        };
        self.bytes += bytes.len() as u64;
        self.frames += 1;
        let frame = WideFrame::decode(&bytes)?;
        if frame.game != self.game {
            return Err(format!(
                "a frame of match {} crossed to copy {}",
                wire::hex(&frame.game),
                self.player
            ));
        }
        if frame.player == u16::MAX {
            // A merged frame names no seat: it is one step, each of its parts a seat's message.
            *self.have.entry(frame.first).or_insert(0) += self.players - 1;
        } else {
            for i in 0..frame.steps.len() as u32 {
                *self.have.entry(frame.first + i).or_insert(0) += 1;
            }
        }
        Ok(true)
    }

    fn until(&mut self, step: u32, cap: Instant) -> Result<(), String> {
        let mut quiet = Instant::now();
        while !self.holds(step) {
            let now = Instant::now();
            if now >= cap {
                return Err(format!(
                    "the pass's cap came with copy {} short of step {step}",
                    self.player
                ));
            }
            if now >= quiet + WAIT {
                return Err(format!(
                    "copy {} heard nothing for {}s short of step {step}",
                    self.player,
                    WAIT.as_secs()
                ));
            }
            if self.take((cap - now).min(Duration::from_secs(1)))? {
                quiet = Instant::now();
            }
        }
        Ok(())
    }

    fn play(&mut self, from: Instant, steps: u32, entry: usize) -> LockRun {
        let cap = from + LOCK_CAP;
        let mut confirm_us = Vec::with_capacity(steps as usize);
        let mut sent = Vec::with_capacity(steps as usize);
        let mut fault = None;
        let mut run = 0;
        for step in 0..steps {
            if step > 0 {
                if let Err(e) = self.until(step - 1, cap) {
                    fault = Some(e);
                    break;
                }
                let at: Instant = sent[step as usize - 1];
                confirm_us.push(at.elapsed().as_micros() as u64);
            }
            let due = from + Duration::from_secs(1) * step / LOCK_HZ;
            while let Some(wait) = due.checked_duration_since(Instant::now()) {
                if let Err(e) = self.take(wait) {
                    fault = Some(e);
                    break;
                }
            }
            if fault.is_some() {
                break;
            }
            let frame = WideFrame {
                game: self.game,
                player: self.player,
                confirmed: 0,
                first: step,
                steps: vec![vec![0; entry]],
            };
            sent.push(Instant::now());
            if let Err(e) = self.conn.send_frame(frame.encode()) {
                fault = Some(e);
                break;
            }
            run = step + 1;
        }
        if fault.is_none() && run == steps && steps > 0 {
            match self.until(steps - 1, cap) {
                Ok(()) => confirm_us.push(sent[steps as usize - 1].elapsed().as_micros() as u64),
                Err(e) => fault = Some(e),
            }
        }
        LockRun {
            player: self.player,
            bytes: self.bytes,
            frames: self.frames,
            steps_run: run,
            seconds: from.elapsed().as_secs_f64(),
            confirm_us,
            fault,
            said: std::mem::take(&mut self.said),
        }
    }
}

impl Load {
    /// Seats `mine` copies in the one match of `players`: several drivers fill one match, since a
    /// process holds at most 8,192 threads.
    fn lockseat(&mut self, players: usize, mine: usize) -> Result<Value, String> {
        let game = self.game();
        let (relay, ca) = (&self.relay, &self.ca);
        let each = mine.div_ceil(JOINING_AT_ONCE).max(1);
        let locked = std::thread::scope(|s| {
            let joins: Vec<_> = (0..mine)
                .collect::<Vec<_>>()
                .chunks(each)
                .map(|some| {
                    let n = some.len();
                    s.spawn(move || {
                        (0..n)
                            .map(|_| Lock::join(relay, ca, game, players))
                            .collect::<Result<Vec<_>, _>>()
                    })
                })
                .collect();
            let mut locked = Vec::with_capacity(mine);
            for join in joins {
                locked.extend(
                    join.join()
                        .map_err(|_| "a joining thread stopped".to_string())??,
                );
            }
            Ok::<_, String>(locked)
        })?;
        self.locked = locked;
        Ok(json!({"locked": self.locked.len()}))
    }

    /// Every driver of the match starts at the same wall-clock time, `start_ms` since 1970.
    fn lockstep(&mut self, steps: u32, entry: usize, start_ms: u64) -> Value {
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH);
        let now_ms = now.map(|d| d.as_millis() as u64).unwrap_or(start_ms);
        let from = Instant::now() + Duration::from_millis(start_ms.saturating_sub(now_ms));
        let runs: Vec<LockRun> = std::thread::scope(|s| {
            let plays: Vec<_> = self
                .locked
                .iter_mut()
                .map(|lock| {
                    std::thread::Builder::new()
                        .stack_size(LOCK_STACK)
                        .spawn_scoped(s, move || lock.play(from, steps, entry))
                })
                .collect();
            plays.into_iter().flatten().flat_map(|p| p.join()).collect()
        });
        let started = runs.len();
        let faults: Vec<&String> = runs.iter().filter_map(|r| r.fault.as_ref()).collect();
        let first = runs.iter().min_by_key(|r| r.player);
        let per_s = |r: &LockRun| r.bytes as f64 / r.seconds.max(1e-9);
        let mut bytes_per_s: Vec<f64> = runs.iter().map(per_s).collect();
        bytes_per_s.sort_by(f64::total_cmp);
        let median = bytes_per_s.get(bytes_per_s.len() / 2).copied();
        let mut confirm = first.map(|r| r.confirm_us.clone()).unwrap_or_default();
        confirm.sort_unstable();
        let at = |q: f64| {
            confirm
                .get(((confirm.len() as f64 * q).ceil() as usize).saturating_sub(1))
                .copied()
        };
        let least_run = runs.iter().map(|r| r.steps_run).min();
        // The faults by kind, each copy's and step's number left out, and what the relay said.
        let mut kinds: std::collections::BTreeMap<String, u32> = Default::default();
        for fault in &faults {
            let kind: String = fault.chars().filter(|c| !c.is_ascii_digit()).collect();
            *kinds.entry(kind).or_insert(0) += 1;
        }
        let mut said: std::collections::BTreeMap<String, u32> = Default::default();
        let mut steps_run: std::collections::BTreeMap<u32, u32> = Default::default();
        for run in &runs {
            for (name, count) in &run.said {
                *said.entry(name.clone()).or_insert(0) += count;
            }
            *steps_run.entry(run.steps_run).or_insert(0) += 1;
        }
        json!({
            "copies": self.locked.len(), "threads": started, "steps": steps, "entry_bytes": entry,
            "copy0": first.map(|r| json!({"bytes": r.bytes, "frames": r.frames, "seconds": r.seconds,
                "bytes_per_s": per_s(r), "steps_run": r.steps_run,
                "steps_per_s": r.steps_run as f64 / r.seconds.max(1e-9),
                "confirm_ms_p50": at(0.5).map(|u| u as f64 / 1000.0),
                "confirm_ms_p99": at(0.99).map(|u| u as f64 / 1000.0)})),
            "bytes_per_s_median": median, "least_steps_run": least_run,
            "faults": faults.len(), "fault": faults.first(),
            "fault_kinds": kinds, "said": said, "steps_run": steps_run,
        })
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [relay, ca] = &args[..] else {
        eprintln!("usage: deep-relay-load <https://host> <ca pem>, then on stdin: seat <matches> | wait <connections> | play <steps> | close");
        std::process::exit(2);
    };
    let ca = std::fs::read(ca).unwrap_or_else(|e| {
        eprintln!("deep-relay-load: {ca}: {e}");
        std::process::exit(2);
    });
    let mut load = Load {
        relay: relay.clone(),
        ca,
        epoch: Instant::now(),
        matches: 0,
        playing: Vec::new(),
        waiting: Vec::new(),
        locked: Vec::new(),
    };
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let answer = load.answer(line.trim());
        println!("{}", answer.unwrap_or_else(|e| json!({ "error": e })));
    }
}
