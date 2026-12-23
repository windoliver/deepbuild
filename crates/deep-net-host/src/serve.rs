use std::collections::{BTreeMap, BTreeSet};
use std::net::TcpListener;
use std::sync::Arc;
use std::time::{Duration, Instant};

use deep_canvas::canon::sha256_hex;
use deep_net::server::{Host, Out, Record};
use deep_net::FLICKS;
use deep_play::net::Logic;
use deep_relay::host::socket_of;
use rustls::ServerConfig;
use serde_json::json;

use crate::conn::{self, Conn, In, PollFd, POLLIN, POLLOUT};

const MOST_CONNECTIONS: u32 = 255;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Planted {
    ArrivalOrder,
    StripsAfterSerializing,
    SleepsFixedStep,
}

impl Planted {
    pub fn named(name: &str) -> Option<Planted> {
        Some(match name {
            "host_orders_by_arrival" => Planted::ArrivalOrder,
            "host_strips_after_serializing" => Planted::StripsAfterSerializing,
            "host_sleeps_fixed_16ms" => Planted::SleepsFixedStep,
            _ => return None,
        })
    }
}

fn flicks(d: Duration) -> i64 {
    (d.as_secs_f64() * FLICKS as f64).round() as i64
}

struct Clock {
    rate: u32,
    first: Option<Instant>,
    k: u64,
    last_end: Option<Instant>,
}

impl Clock {
    fn due(&self, planted: Option<Planted>) -> Option<Instant> {
        let first = self.first?;
        if planted == Some(Planted::SleepsFixedStep) {
            return Some(
                self.last_end
                    .map_or(first, |e| e + Duration::from_millis(16)),
            );
        }
        let ns = u128::from(self.k) * 1_000_000_000 / u128::from(self.rate);
        Some(first + Duration::from_nanos(ns as u64))
    }
}

pub fn serve(
    listener: TcpListener,
    tls: ServerConfig,
    mut host: Host<Logic>,
    planted: Option<Planted>,
) -> std::io::Result<Record> {
    listener.set_nonblocking(true)?;
    let tls = Arc::new(tls);
    let opened = Instant::now();
    let mut conns: BTreeMap<u32, Conn> = BTreeMap::new();
    let mut seated_ever: BTreeSet<u32> = BTreeSet::new();
    let mut clock = Clock {
        rate: host.cfg.step_rate as u32,
        first: None,
        k: 0,
        last_end: None,
    };
    let timeout = Duration::from_secs_f64(host.cfg.auth_timeout as f64 / FLICKS as f64);
    loop {
        let now = Instant::now();
        let waiting = conns
            .iter()
            .filter(|(n, _)| host.player_of(**n).is_none())
            .map(|(_, c)| c.opened + timeout);
        let due = waiting.chain(clock.due(planted)).min();
        let mut fds = vec![PollFd {
            fd: socket_of(&listener),
            events: POLLIN,
            revents: 0,
        }];
        let held: Vec<u32> = conns.keys().copied().collect();
        fds.extend(conns.values().map(|c| PollFd {
            fd: c.fd,
            events: POLLIN | if c.wants_out() { POLLOUT } else { 0 },
            revents: 0,
        }));
        conn::wait_for(&mut fds, due.map(|d| d.saturating_duration_since(now)));
        let mut outs: Vec<(u32, Out)> = Vec::new();
        if fds[0].revents != 0 {
            while let Ok((stream, _)) = listener.accept() {
                let free = (1..=MOST_CONNECTIONS)
                    .find(|n| !conns.contains_key(n) && !seated_ever.contains(n));
                let (Some(n), Some(c)) = (free, Conn::new(stream, &tls)) else {
                    continue;
                };
                host.open(n, flicks(c.opened - opened));
                conns.insert(n, c);
            }
        }
        for (n, fd) in held.iter().zip(&fds[1..]) {
            let Some(c) = conns.get_mut(n) else { continue };
            if fd.revents == 0 {
                continue;
            }
            for got in c.read() {
                match got {
                    In::Message(m) => {
                        let at = flicks(Instant::now() - opened);
                        let before = host.player_of(*n);
                        outs.extend(host.message(*n, at, &m).map(|o| (*n, o)));
                        if let (None, Some(p)) = (before, host.player_of(*n)) {
                            seated_ever.insert(*n);
                            c.text(&json!({"seated": {"player": p}}));
                        }
                    }
                    In::Gone => outs.extend(host.leave(*n).map(|o| (*n, o))),
                }
            }
        }
        outs.extend(host.tick(flicks(Instant::now() - opened)));
        let seated = conns.keys().any(|n| host.player_of(*n).is_some());
        if clock.first.is_none() && seated {
            clock.first = Some(Instant::now());
        }
        while clock.due(planted).is_some_and(|d| Instant::now() >= d) {
            let began = Instant::now();
            let k = host.next;
            outs.extend(host.step());
            let visible = sha256_hex(&host.masks().body(None));
            let start_us = (began - opened).as_micros() as u64;
            println!(
                "{}",
                json!({"step": k, "start_us": start_us, "visible": visible})
            );
            clock.k += 1;
            clock.last_end = Some(Instant::now());
            if planted == Some(Planted::SleepsFixedStep) {
                break;
            }
        }
        for (n, out) in outs {
            let Some(c) = conns.get_mut(&n) else { continue };
            match out {
                Out::Snapshot { frame, .. } => c.binary(&frame),
                Out::Refused(why) => c.text(&json!({ "refused": why })),
                Out::Closed(why) => {
                    c.text(&json!({ "closed": why }));
                    c.close(why["code"].as_str().unwrap_or("closed"));
                }
            }
        }
        let gone: Vec<u32> = conns
            .iter()
            .filter(|(_, c)| c.gone || (c.closing && !c.wants_out()))
            .map(|(n, _)| *n)
            .collect();
        for n in gone {
            if let Some(mut c) = conns.remove(&n) {
                c.flush();
            }
            let _ = host.leave(n);
        }
        let seated = conns.keys().any(|n| host.player_of(*n).is_some());
        if clock.first.is_some() && !seated {
            return Ok(host.record());
        }
    }
}
