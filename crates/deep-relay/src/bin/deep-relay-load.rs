use std::io::BufRead;
use std::time::{Duration, Instant};

use deep_relay::macos::{Connection, Event};
use deep_relay::wire::{self, Frame, MatchId};
use serde_json::{json, Value};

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
            _ => Err(format!("no load command {line}")),
        }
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
    };
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let answer = load.answer(line.trim());
        println!("{}", answer.unwrap_or_else(|e| json!({ "error": e })));
    }
}
