//! Issue #500: a Spawn's voices (canvas primitives: Spawn, Spawn: variants; #155: Spawn: variant
//! and span), planned once as a fold over a baked occurrence list in flick order. Cooldowns, voice steals and variant picks are
//! decided here, before playback, so a seek reads the same voices as a play and nothing depends on
//! CPU load or a live meter.

use sha2::{Digest, Sha256};

/// How a voice's template is picked from the weighted list.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pick {
    Weighted,
    /// Never the previous pick of the same spawn.
    NoRepeat,
    /// #155: the occurrence's level picks its takes ([`Plan::levels`]), and the round robin a
    /// take within them.
    ByVariant,
}

/// Which live voice gives way past `max_voices`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Steal {
    Oldest,
    Furthest,
    Quietest,
    /// The new voice doesn't start.
    None,
}

pub struct Plan {
    pub id: String,
    pub seed: String,
    /// Each template's weight.
    pub weights: Vec<f64>,
    pub pick: Pick,
    pub cooldown: i64,
    pub max_voices: usize,
    pub steal: Steal,
    /// With `pick: by_variant`, each level's takes (template indexes), level 1 first.
    pub levels: Vec<Vec<usize>>,
    /// The round robin by hash moves past the level's previous take; `false` is `none`, and the
    /// planted twin that picks by hash alone.
    pub round_robin: bool,
    pub materials: Vec<Option<usize>>,
    pub ends: Option<Ends>,
}

pub struct Ends {
    pub spawns: Vec<usize>,
    pub same_position: bool,
}

/// One occurrence as the planner reads it, in list order sorted by flick.
pub struct Occ {
    /// Its flick, which the cooldown reads.
    pub t: i64,
    /// Where its voice starts (its parent flick under a time remap, else `t`).
    pub start: i64,
    /// Its pair (a, b), whose cooldown it shares.
    pub pair: (String, String),
    /// The spawn's evaluated gain for it, linear, which `quietest` reads.
    pub gain: f64,
    /// Its distance to the listener, which `furthest` reads.
    pub distance: f64,
    /// #155: its level from the spawn's `variant` (1 for none), clamped to the levels there are.
    pub level: usize,
    pub material: Option<usize>,
    /// #155: its voice's length from the spawn's `span`, never past the template's.
    pub span: Option<i64>,
    pub row: usize,
    pub fade: i64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Voice {
    /// The occurrence's index in the list.
    pub occurrence: usize,
    pub template: usize,
    /// #155: with `pick: by_variant`, its level and its take's place among the level's takes.
    pub level: usize,
    pub take: usize,
    pub start: i64,
    /// How long it plays unless stolen: its span, at most its template's length.
    pub length: i64,
    /// The flick a later voice stole it at, if one did.
    pub stop: Option<i64>,
    /// The index of the voice that stole it.
    pub stolen_by: Option<usize>,
    pub enter: i64,
    pub fade: Option<(i64, i64)>,
    pub ended_by: Option<(usize, usize)>,
}

impl Voice {
    fn end(&self) -> i64 {
        self.stop.unwrap_or(self.start + self.length)
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Twists {
    pub never_ends: bool,
    pub fades_from_occurrence: bool,
    pub enters_at_start: bool,
    pub starts_every_voice_on_a_line: bool,
}

/// A uniform draw in [0, 1) from hash(seed, spawn ID, occurrence index, round).
fn draw(seed: &str, id: &str, index: usize, round: u32) -> f64 {
    let mut h = Sha256::new();
    for part in [seed.as_bytes(), &[0], id.as_bytes(), &[0]] {
        h.update(part);
    }
    h.update((index as u64).to_le_bytes());
    h.update(round.to_le_bytes());
    let d = h.finalize();
    let top = u64::from_be_bytes(d[..8].try_into().unwrap_or_default()) >> 11;
    top as f64 / (1u64 << 53) as f64
}

/// The template a draw `u` picks from `weights`, leaving out `skip`.
fn weighted(weights: &[f64], u: f64, skip: Option<usize>) -> usize {
    let w = |i: usize| {
        if Some(i) == skip {
            0.0
        } else {
            weights[i].max(0.0)
        }
    };
    let total: f64 = (0..weights.len()).map(w).sum();
    if total <= 0.0 {
        return (0..weights.len()).find(|&i| Some(i) != skip).unwrap_or(0);
    }
    let mut at = u * total;
    for i in 0..weights.len() {
        if w(i) > 0.0 && at < w(i) {
            return i;
        }
        at -= w(i);
    }
    (0..weights.len()).rev().find(|&i| w(i) > 0.0).unwrap_or(0)
}

/// Every voice the spawn plays over `occs` (sorted by `t`, ties in list order); `span` is a
/// template's length, so the planner knows which voices still sound when another starts.
pub fn plan(p: &Plan, occs: &[Occ], span: impl Fn(usize) -> i64) -> Vec<Voice> {
    let mut fold = Fold::new(p);
    for (i, o) in occs.iter().enumerate() {
        fold.start(i, o, occs, None, &span);
    }
    fold.voices
}

pub fn plan_all(
    spawns: &[(&Plan, &[Occ])],
    span: impl Fn(usize, usize) -> i64,
    twists: Twists,
) -> Vec<Vec<Voice>> {
    let ends = |s: usize, other: usize| {
        let named = spawns[s].0.ends.as_ref();
        named.is_some_and(|e| e.spawns.contains(&other))
    };
    let mut order: Vec<(i64, i64, usize, usize, usize)> = Vec::new();
    for (s, (_, occs)) in spawns.iter().enumerate() {
        order.extend((occs.iter().enumerate()).map(|(i, o)| (o.start, o.t, o.row, s, i)));
    }
    order.sort();
    let mut lost = vec![false; order.len()];
    let mut line = 0;
    while line < order.len() && !twists.starts_every_voice_on_a_line {
        let next = (line..order.len())
            .find(|&k| order[k].0 != order[line].0)
            .unwrap_or(order.len());
        for k in (line..next).rev() {
            let s = order[k].3;
            lost[k] = (k + 1..next).any(|later| {
                let other = order[later].3;
                !lost[later] && ends(s, other) && ends(other, s)
            });
        }
        line = next;
    }
    let mut folds: Vec<Fold> = spawns.iter().map(|(p, _)| Fold::new(p)).collect();
    for (k, &(start, t, _, s, i)) in order.iter().enumerate() {
        if lost[k] {
            continue;
        }
        let (p, occs) = spawns[s];
        let ending: Vec<(usize, usize)> = match &p.ends {
            Some(e) if !twists.never_ends => (e.spawns.iter())
                .flat_map(|&j| (0..folds[j].voices.len()).map(move |v| (j, v)))
                .filter(|&(j, v)| {
                    let u = &folds[j].voices[v];
                    u.start < start && u.end() > start && u.fade.is_none()
                })
                .collect(),
            _ => Vec::new(),
        };
        let reached = (ending.iter())
            .map(|&(j, v)| &folds[j].voices[v])
            .max_by_key(|u| u.start)
            .map(|u| u.enter + (start - u.start));
        let same_position = p.ends.as_ref().is_some_and(|e| e.same_position);
        let enter = reached.filter(|_| same_position && !twists.enters_at_start);
        let Some(voice) = folds[s].start(i, &occs[i], occs, enter, &|k| span(s, k)) else {
            continue;
        };
        let from = if twists.fades_from_occurrence {
            t
        } else {
            start
        };
        for (j, v) in ending {
            let u = &mut folds[j].voices[v];
            if u.end() <= start {
                continue;
            }
            u.fade = Some((from, occs[i].fade));
            u.stop = Some(from + occs[i].fade);
            u.ended_by = Some((s, voice));
        }
    }
    folds.into_iter().map(|f| f.voices).collect()
}

struct Fold<'a> {
    p: &'a Plan,
    voices: Vec<Voice>,
    last: Vec<(&'a (String, String), i64)>,
    prev: Option<usize>,
    taken: Vec<Option<usize>>,
}

impl<'a> Fold<'a> {
    fn new(p: &'a Plan) -> Fold<'a> {
        Fold {
            p,
            voices: Vec::new(),
            last: Vec::new(),
            prev: None,
            taken: vec![None; p.levels.len()],
        }
    }

    fn start(
        &mut self,
        i: usize,
        o: &'a Occ,
        occs: &[Occ],
        enter: Option<i64>,
        span: &dyn Fn(usize) -> i64,
    ) -> Option<usize> {
        let p = self.p;
        let voices = &mut self.voices;
        if self
            .last
            .iter()
            .any(|(pair, t)| *pair == &o.pair && o.t - t < p.cooldown)
        {
            return None;
        }
        let (mut level, mut take) = (0, 0);
        let of_its_material = |template: &usize| match (o.material, p.materials.get(*template)) {
            (Some(tagged), Some(Some(made_of))) => tagged == *made_of,
            _ => true,
        };
        if !(0..p.weights.len().max(1)).any(|t| of_its_material(&t)) {
            return None;
        }
        let template = if p.pick == Pick::ByVariant && !p.levels.is_empty() {
            // The level's takes; the round robin starts from the hash mod n and moves to the next
            // take when it would repeat the level's previous one.
            level = o.level.clamp(1, p.levels.len());
            let takes: Vec<usize> = (p.levels[level - 1].iter().copied())
                .filter(of_its_material)
                .collect();
            let n = takes.len().max(1);
            take = ((draw(&p.seed, &p.id, i, 0) * n as f64) as usize).min(n - 1);
            if p.round_robin && n > 1 && self.taken[level - 1] == Some(take) {
                take = (take + 1) % n;
            }
            takes.get(take).copied().unwrap_or(0)
        } else if p.weights.is_empty() {
            0
        } else {
            let skip = (p.pick == Pick::NoRepeat && p.weights.len() > 1)
                .then_some(self.prev)
                .flatten();
            let open: Vec<f64> = (p.weights.iter().enumerate())
                .map(|(t, w)| if of_its_material(&t) { *w } else { 0.0 })
                .collect();
            weighted(&open, draw(&p.seed, &p.id, i, 0), skip)
        };
        let whole = span(template);
        let enter = match enter {
            Some(reached) if whole > 0 => reached.rem_euclid(whole),
            _ => 0,
        };
        let left = whole - enter;
        let length = o.span.map_or(left, |s| s.clamp(0, left));
        let live: Vec<usize> = (0..voices.len())
            .filter(|&k| voices[k].start <= o.start && voices[k].end() > o.start)
            .collect();
        if live.len() >= p.max_voices.max(1) {
            // Ties by start flick, then the occurrence's place in the list (its stable ID).
            let key = |k: &usize| (voices[*k].start, voices[*k].occurrence);
            let victim = match p.steal {
                Steal::None => None,
                Steal::Oldest => live.iter().min_by_key(|k| key(k)),
                Steal::Furthest => live.iter().min_by(|a, b| {
                    let (da, db) = (
                        occs[voices[**a].occurrence].distance,
                        occs[voices[**b].occurrence].distance,
                    );
                    db.total_cmp(&da).then(key(a).cmp(&key(b)))
                }),
                Steal::Quietest => live.iter().min_by(|a, b| {
                    let (ga, gb) = (
                        occs[voices[**a].occurrence].gain,
                        occs[voices[**b].occurrence].gain,
                    );
                    ga.total_cmp(&gb).then(key(a).cmp(&key(b)))
                }),
            };
            let &victim = victim?;
            voices[victim].stop = Some(o.start);
            voices[victim].stolen_by = Some(voices.len());
        }
        match self.last.iter_mut().find(|(pair, _)| *pair == &o.pair) {
            Some(l) => l.1 = o.t,
            None => self.last.push((&o.pair, o.t)),
        }
        self.prev = Some(template);
        if level > 0 {
            self.taken[level - 1] = Some(take);
        }
        voices.push(Voice {
            occurrence: i,
            template,
            level,
            take,
            start: o.start,
            length,
            stop: None,
            stolen_by: None,
            enter,
            fade: None,
            ended_by: None,
        });
        Some(voices.len() - 1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MS: i64 = crate::FLICKS / 1000;

    fn occ(t: i64, a: &str) -> Occ {
        Occ {
            t,
            start: t,
            pair: (a.into(), "floor".into()),
            gain: 1.0,
            distance: 0.0,
            level: 1,
            material: None,
            span: None,
            row: 0,
            fade: 0,
        }
    }

    fn spawn(weights: Vec<f64>, pick: Pick) -> Plan {
        Plan {
            id: "steps".into(),
            seed: "7".into(),
            weights,
            pick,
            cooldown: 30 * MS,
            max_voices: 8,
            steal: Steal::Oldest,
            levels: Vec::new(),
            round_robin: true,
            materials: Vec::new(),
            ends: None,
        }
    }

    #[test]
    fn a_pair_cools_down_while_another_pair_plays() {
        let mut occs: Vec<Occ> = (0..20).map(|k| occ(k * MS, "ball")).collect();
        occs.push(occ(10 * MS, "cup"));
        occs.sort_by_key(|o| o.t);
        let v = plan(&spawn(vec![1.0], Pick::Weighted), &occs, |_| 1000 * MS);
        let pairs: Vec<&str> = v
            .iter()
            .map(|v| occs[v.occurrence].pair.0.as_str())
            .collect();
        assert_eq!(pairs, ["ball", "cup"]);
        // Past the cooldown the pair plays again.
        let occs = [occ(0, "ball"), occ(30 * MS, "ball")];
        assert_eq!(
            plan(&spawn(vec![1.0], Pick::Weighted), &occs, |_| MS).len(),
            2
        );
    }

    #[test]
    fn a_ninth_voice_steals_the_earliest_started() {
        let occs: Vec<Occ> = (0..9)
            .map(|k| occ(k * 100 * MS, &format!("b{k}")))
            .collect();
        let v = plan(&spawn(vec![1.0], Pick::Weighted), &occs, |_| 10_000 * MS);
        assert_eq!(v.len(), 9);
        assert_eq!((v[0].stop, v[0].stolen_by), (Some(800 * MS), Some(8)));
        assert!(v[1..].iter().all(|v| v.stop.is_none()));
        let mut none = spawn(vec![1.0], Pick::Weighted);
        none.steal = Steal::None;
        assert_eq!(plan(&none, &occs, |_| 10_000 * MS).len(), 8);
        let mut quiet = spawn(vec![1.0], Pick::Weighted);
        quiet.steal = Steal::Quietest;
        let mut occs = occs;
        occs[3].gain = 0.1;
        assert_eq!(plan(&quiet, &occs, |_| 10_000 * MS)[3].stop, Some(800 * MS));
    }

    #[test]
    fn no_repeat_never_repeats_and_picks_are_a_function_of_the_list() {
        let occs: Vec<Occ> = (0..1000).map(|k| occ(k * 100 * MS, "ball")).collect();
        let p = spawn(vec![1.0, 1.0, 2.0], Pick::NoRepeat);
        let v = plan(&p, &occs, |_| MS);
        assert_eq!(v.len(), 1000);
        assert!(v.windows(2).all(|w| w[0].template != w[1].template));
        assert_eq!(v, plan(&p, &occs, |_| MS));
        // Weighted picks repeat sometimes and follow the weights.
        let w = plan(&spawn(vec![1.0, 1.0, 2.0], Pick::Weighted), &occs, |_| MS);
        assert!(w.windows(2).any(|w| w[0].template == w[1].template));
        let heavy = w.iter().filter(|v| v.template == 2).count();
        assert!((400..600).contains(&heavy), "{heavy}");
    }

    const BAR: i64 = 2 * crate::FLICKS;
    const BEAT: i64 = crate::FLICKS / 2;

    fn track(id: &str, ends: &[usize], same_position: bool) -> Plan {
        Plan {
            id: id.into(),
            ends: Some(Ends {
                spawns: ends.to_vec(),
                same_position,
            }),
            ..spawn(vec![1.0], Pick::Weighted)
        }
    }

    fn on_the_bar(t: i64, row: usize) -> Occ {
        Occ {
            start: (t + BAR - 1).div_euclid(BAR) * BAR,
            row,
            fade: BEAT,
            ..occ(t, "music")
        }
    }

    #[test]
    fn a_voice_on_a_bar_line_fades_the_named_spawns_voice_from_that_line() {
        let (a, b) = (track("a", &[], false), track("b", &[0], false));
        let (first, change) = ([on_the_bar(0, 0)], [on_the_bar(52 * BEAT / 5, 1)]);
        let spawns = [(&a, &first[..]), (&b, &change[..])];
        let minute = |_, _| 60 * crate::FLICKS;
        let voices = plan_all(&spawns, minute, Twists::default());
        assert_eq!(voices[1][0].start, 3 * BAR);
        assert_eq!(voices[0][0].fade, Some((3 * BAR, BEAT)));
        assert_eq!(voices[0][0].stop, Some(3 * BAR + BEAT));
        assert_eq!(voices[0][0].ended_by, Some((1, 0)));
        let never = Twists {
            never_ends: true,
            ..Twists::default()
        };
        assert_eq!(plan_all(&spawns, minute, never)[0][0].stop, None);
        let early = Twists {
            fades_from_occurrence: true,
            ..Twists::default()
        };
        let faded = plan_all(&spawns, minute, early)[0][0].fade;
        assert_eq!(faded, Some((52 * BEAT / 5, BEAT)));
    }

    #[test]
    fn spawns_that_end_one_another_start_only_the_latest_occurrence_on_a_line() {
        let (a, b, c) = (
            track("a", &[], false),
            track("b", &[0, 2], false),
            track("c", &[0, 1], false),
        );
        let (first, to_b, to_c) = (
            [on_the_bar(0, 0)],
            [on_the_bar(52 * BEAT / 5, 1)],
            [on_the_bar(56 * BEAT / 5, 2)],
        );
        let spawns = [(&a, &first[..]), (&b, &to_b[..]), (&c, &to_c[..])];
        let minute = |_, _| 60 * crate::FLICKS;
        let voices = plan_all(&spawns, minute, Twists::default());
        assert_eq!((voices[1].len(), voices[2].len()), (0, 1));
        assert_eq!(voices[0][0].ended_by, Some((2, 0)));
        let both = Twists {
            starts_every_voice_on_a_line: true,
            ..Twists::default()
        };
        let voices = plan_all(&spawns, minute, both);
        assert_eq!((voices[1].len(), voices[2].len()), (1, 1));
    }

    #[test]
    fn same_position_enters_where_the_ending_voice_is_and_wraps_a_shorter_strip() {
        let (a, b) = (track("a", &[1], true), track("b", &[0], true));
        let (of_a, of_b) = (
            [on_the_bar(0, 0), on_the_bar(372 * BEAT / 5, 2)],
            [on_the_bar(52 * BEAT / 5, 1)],
        );
        let spawns = [(&a, &of_a[..]), (&b, &of_b[..])];
        let length = |s, _| {
            if s == 1 {
                5 * crate::FLICKS
            } else {
                60 * crate::FLICKS
            }
        };
        let voices = plan_all(&spawns, length, Twists::default());
        assert_eq!(voices[1][0].enter, crate::FLICKS);
        assert_eq!(voices[1][0].length, 4 * crate::FLICKS);
        assert_eq!(voices[0][1].start, 19 * BAR);
        assert_eq!(voices[0][1].enter, 0);
        let length = |_, _| 60 * crate::FLICKS;
        let voices = plan_all(&spawns, length, Twists::default());
        assert_eq!(voices[1][0].enter, 3 * BAR);
        assert_eq!(voices[0][1].enter, 19 * BAR);
        let at_start = Twists {
            enters_at_start: true,
            ..Twists::default()
        };
        assert_eq!(plan_all(&spawns, length, at_start)[1][0].enter, 0);
    }
}
