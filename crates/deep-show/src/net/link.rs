use std::collections::VecDeque;
use std::rc::Rc;

use deep_canvas::grammar::Seeded;
use deep_net::FLICKS;
use serde_json::Value;

#[derive(Default)]
pub struct Link {
    one_way: i64,
    loss: f64,
    draws: Seeded,
    drop_from: i64,
    drop_left: u32,
    down: VecDeque<(i64, Rc<[u8]>)>,
    up: VecDeque<(i64, Value)>,
}

impl Link {
    pub fn of(p: &Value) -> Option<Link> {
        let link = p.get("link").filter(|l| !l.is_null());
        let drop = p.get("drop_snapshots").filter(|d| !d.is_null());
        let rtt = match link {
            Some(l) => l.get("rtt_ms")?.as_f64().filter(|r| *r >= 0.0)?,
            None => 0.0,
        };
        let loss = match link {
            Some(l) => l
                .get("loss")?
                .as_f64()
                .filter(|r| (0.0..=1.0).contains(r))?,
            None => 0.0,
        };
        let seed = match link {
            Some(l) => l.get("seed").map_or(Some(0), Value::as_u64)?,
            None => 0,
        };
        let (drop_from, drop_left) = match drop {
            Some(d) => (
                d.get("from")?.as_i64()?,
                u32::try_from(d.get("count")?.as_u64()?).ok()?,
            ),
            None => (0, 0),
        };
        Some(Link {
            one_way: (rtt / 2000.0 * FLICKS as f64).round() as i64,
            loss,
            draws: Seeded::new(seed),
            drop_from,
            drop_left,
            ..Link::default()
        })
    }

    pub fn lead(&self, len: i64) -> i64 {
        match self.one_way {
            0 => 0,
            w => (w + len - 1) / len + 2,
        }
    }

    fn draw(&mut self) -> bool {
        self.draws.unit() < self.loss
    }

    pub fn send_up(&mut self, now: i64, m: Value) -> bool {
        let lost = self.draw();
        if !lost {
            self.up.push_back((now + self.one_way, m));
        }
        lost
    }

    pub fn send_down(&mut self, now: i64, step: i64, frame: Rc<[u8]>) -> bool {
        let lost = match self.drop_left > 0 && step >= self.drop_from {
            true => {
                self.drop_left -= 1;
                true
            }
            false => self.draw(),
        };
        if !lost {
            self.down.push_back((now + self.one_way, frame));
        }
        lost
    }

    pub fn arrived_up(&mut self, by: i64) -> Vec<Value> {
        let n = self.up.iter().take_while(|(t, _)| *t <= by).count();
        self.up.drain(..n).map(|(_, m)| m).collect()
    }

    pub fn arrived_down(&mut self, by: i64) -> Vec<Rc<[u8]>> {
        let n = self.down.iter().take_while(|(t, _)| *t <= by).count();
        self.down.drain(..n).map(|(_, f)| f).collect()
    }
}
