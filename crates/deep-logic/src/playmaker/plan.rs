use crate::piece::h64;

const FULL: f64 = 64.0;
const UNIT_SPEED: f64 = 7.0;
const PASS_SPEED: f64 = 15.0;
const SHOT_SPEED: f64 = 24.0;
const REACHES: f64 = 1.0;
const RESPONDS: f64 = 0.35;
const SAMPLE: f64 = 0.25;
const GAIN: f64 = 2.0;
const LOOKS: f64 = 6.0;
const INSIDE_POST: f64 = 0.8;
const NEAR: f64 = 0.05;
const LONGEST_CHASE: f64 = 3.0;

pub type V2 = [f64; 2];

#[derive(Clone, Copy, Debug, Default)]
pub struct Plants {
    pub never_plays: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct Skill {
    pub reaction: i64,
    pub pass_error: f64,
    pub shot_range: f64,
    pub max_turn: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Unit {
    pub at: V2,
    pub ours: bool,
    pub alive: bool,
}

#[derive(Debug)]
pub struct Seen {
    pub units: Vec<Unit>,
    pub me: usize,
    pub ball: V2,
    pub rolls: V2,
    pub holder: Option<usize>,
}

#[derive(Clone, Debug, Default)]
pub struct Listed {
    pub moves: bool,
    pub passes: Vec<usize>,
    pub shoot: bool,
    pub tackle: bool,
    pub switch: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Act {
    Move([i32; 2]),
    Pass(usize),
    Shoot(V2),
    Tackle,
    Switch,
}

pub struct Plan {
    posts: [V2; 2],
    skill: Skill,
    seed: u64,
    played: u64,
    heading: Option<f64>,
    sent: [i32; 2],
    holder: Option<Option<usize>>,
    since: i64,
    plants: Plants,
}

fn sub(a: V2, b: V2) -> V2 {
    [a[0] - b[0], a[1] - b[1]]
}

fn far(a: V2, b: V2) -> f64 {
    let d = sub(a, b);
    d[0].hypot(d[1])
}

fn between(a: V2, b: V2, share: f64) -> V2 {
    [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]
}

fn turned(about: V2, p: V2, deg: f64) -> V2 {
    let ((sin, cos), d) = (deg.to_radians().sin_cos(), sub(p, about));
    [
        about[0] + d[0] * cos - d[1] * sin,
        about[1] + d[0] * sin + d[1] * cos,
    ]
}

fn wrap(deg: f64) -> f64 {
    let d = deg.rem_euclid(360.0);
    if d > 180.0 {
        d - 360.0
    } else {
        d
    }
}

fn spare(units: &[Unit], from: V2, to: V2, speed: f64) -> f64 {
    let whole = far(from, to);
    let samples = (whole / SAMPLE).ceil().max(1.0) as usize;
    let late = |p: V2, s: f64| {
        let reach =
            |u: &Unit| (far(u.at, p) - REACHES).max(0.0) / UNIT_SPEED + RESPONDS - s / speed;
        let theirs = units.iter().filter(|u| !u.ours && u.alive);
        theirs.map(reach).fold(f64::INFINITY, f64::min)
    };
    (1..=samples)
        .map(|n| n as f64 / samples as f64)
        .map(|share| late(between(from, to, share), share * whole))
        .fold(f64::INFINITY, f64::min)
}

impl Plan {
    pub fn new(posts: [V2; 2], skill: Skill, seed: u64, plants: Plants) -> Plan {
        Plan {
            posts,
            skill,
            seed,
            played: 0,
            heading: None,
            sent: [0, 0],
            holder: None,
            since: i64::MIN / 2,
            plants,
        }
    }

    fn goal(&self) -> V2 {
        between(self.posts[0], self.posts[1], 0.5)
    }

    fn error(&self) -> f64 {
        let bytes = [self.seed.to_le_bytes(), self.played.to_le_bytes()].concat();
        let unit = (h64(&bytes) >> 11) as f64 / (1u64 << 53) as f64;
        (2.0 * unit - 1.0) * self.skill.pass_error
    }

    fn steer(&mut self, from: V2, to: V2) -> [i32; 2] {
        if far(from, to) < NEAR {
            return [0, 0];
        }
        let d = sub(to, from);
        let want = d[1].atan2(d[0]).to_degrees();
        let was = self.heading.unwrap_or(want);
        let most = self.skill.max_turn;
        let now = wrap(was + wrap(want - was).clamp(-most, most));
        self.heading = Some(now);
        let (y, x) = now.to_radians().sin_cos();
        [(FULL * x).round() as i32, (FULL * y).round() as i32]
    }

    fn shot(&self, seen: &Seen) -> Option<V2> {
        let width = far(self.posts[0], self.posts[1]);
        let inside = INSIDE_POST.min(width / 2.0) / width;
        [0.5, inside, 1.0 - inside]
            .map(|share| between(self.posts[0], self.posts[1], share))
            .into_iter()
            .map(|p| (p, spare(&seen.units, seen.units[seen.me].at, p, SHOT_SPEED)))
            .filter(|(_, s)| *s > 0.0)
            .fold(None, |best: Option<(V2, f64)>, now| {
                best.filter(|b| b.1 >= now.1).or(Some(now))
            })
            .map(|(p, _)| p)
    }

    fn receiver(&self, seen: &Seen, passes: &[usize]) -> Option<usize> {
        let (from, goal, error) = (seen.units[seen.me].at, self.goal(), self.error());
        let mine = far(from, goal);
        passes
            .iter()
            .filter_map(|&u| Some((u, *seen.units.get(u)?)))
            .filter(|(u, r)| *u != seen.me && r.ours && r.alive)
            .map(|(u, r)| (u, r.at, far(r.at, goal)))
            .filter(|(_, _, left)| left + GAIN < mine)
            .filter(|(_, at, _)| {
                spare(&seen.units, from, turned(from, *at, error), PASS_SPEED) > 0.0
            })
            .min_by(|a, b| a.2.total_cmp(&b.2).then(a.0.cmp(&b.0)))
            .map(|(u, _, _)| u)
    }

    fn carries_to(&self, seen: &Seen) -> V2 {
        let me = seen.units[seen.me].at;
        let ahead = sub(self.goal(), me);
        let left = ahead[0].hypot(ahead[1]).max(1e-9);
        let forward = [ahead[0] / left, ahead[1] / left];
        let across = [-forward[1], forward[0]];
        let mut aside = 0.0;
        for u in seen.units.iter().filter(|u| !u.ours && u.alive) {
            let d = sub(u.at, me);
            let (f, a) = (
                d[0] * forward[0] + d[1] * forward[1],
                d[0] * across[0] + d[1] * across[1],
            );
            if f > 0.0 && f < LOOKS && a.abs() < LOOKS {
                let near = (1.0 - f / LOOKS) * (1.0 - a.abs() / LOOKS);
                aside -= if a < 0.0 { -near } else { near };
            }
        }
        let aside = aside.clamp(-1.0, 1.0);
        [
            me[0] + (forward[0] + across[0] * aside) * LOOKS,
            me[1] + (forward[1] + across[1] * aside) * LOOKS,
        ]
    }

    fn meets(&self, seen: &Seen, at: V2) -> (V2, f64) {
        let rolled = |t: f64| {
            [
                seen.ball[0] + seen.rolls[0] * t,
                seen.ball[1] + seen.rolls[1] * t,
            ]
        };
        let mut t = 0.0;
        for _ in 0..4 {
            t = (far(at, rolled(t)) / UNIT_SPEED).min(LONGEST_CHASE);
        }
        (rolled(t), far(at, rolled(t)) / UNIT_SPEED)
    }

    pub fn act(&mut self, k: i64, seen: &Seen, listed: &Listed) -> Vec<Act> {
        if self.holder != Some(seen.holder) {
            self.since = if self.holder.is_some() { k } else { self.since };
            self.holder = Some(seen.holder);
        }
        if k - self.since < self.skill.reaction {
            return Vec::new();
        }
        let from = seen.units[seen.me].at;
        let mut out = Vec::new();
        let to = if seen.holder == Some(seen.me) {
            let plays = !self.plants.never_plays;
            let near = far(from, self.goal()) <= self.skill.shot_range;
            let shot = self.shot(seen).filter(|_| plays && near && listed.shoot);
            if let Some(p) = shot {
                out.push(Act::Shoot(turned(seen.ball, p, self.error())));
                self.played += 1;
            } else if let Some(u) = self.receiver(seen, &listed.passes).filter(|_| plays) {
                out.push(Act::Pass(u));
                self.played += 1;
            }
            self.carries_to(seen)
        } else {
            let ours = |u: &usize| seen.units[*u].ours && seen.units[*u].alive;
            let first = (0..seen.units.len())
                .filter(ours)
                .map(|u| (u, self.meets(seen, seen.units[u].at).1))
                .min_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
            if listed.switch && first.is_some_and(|(u, _)| u != seen.me) {
                out.push(Act::Switch);
            } else if listed.tackle {
                out.push(Act::Tackle);
            }
            self.meets(seen, from).0
        };
        let stick = self.steer(from, to);
        if listed.moves && stick != self.sent {
            self.sent = stick;
            out.push(Act::Move(stick));
        }
        out
    }
}
