use super::{
    audit, near_pairs, pair_depth, passes_in, Config, Moves, Solid, Swept, MAX_PIECES, MIN_WIDTH,
    OVERLAP,
};
use std::collections::BTreeSet;

pub struct Travel {
    pub world: Vec<Option<f64>>,
    pub frames: Vec<Vec<(usize, f64)>>,
}

impl Travel {
    fn closes(&self, i: usize, j: usize, mut bound: f64) -> f64 {
        if let (Some(xs), Some(ys)) = (self.frames.get(i), self.frames.get(j)) {
            for (frame, x) in xs {
                for (other, y) in ys {
                    if frame == other {
                        bound = bound.min(x + y);
                    }
                }
            }
        }
        bound
    }
}

pub fn sweep_relative(
    samples: &[f64],
    cfg: &Config,
    state_at: &mut dyn FnMut(f64) -> Vec<Solid>,
    reach: &mut dyn FnMut(f64, f64, &[Solid]) -> Travel,
    moves: &mut Moves<'_>,
) -> Swept {
    let mut out = Swept::default();
    let mut found: BTreeSet<(String, String)> = BTreeSet::new();
    let mut audit_at = |v: f64, out: &mut Swept, found: &mut BTreeSet<(String, String)>| {
        let solids = state_at(v);
        let faults = audit(&solids, cfg);
        for f in faults.iter().filter(|f| f.code == OVERLAP) {
            found.insert((f.ids[0].clone(), f.ids[1].clone()));
        }
        out.audited.push(v);
        if !faults.is_empty() {
            out.failed.push((v, faults));
        }
        solids
    };
    let mut vs: Vec<f64> = samples.to_vec();
    vs.sort_by(f64::total_cmp);
    vs.dedup();
    let states: Vec<Vec<Solid>> = vs
        .iter()
        .map(|&v| audit_at(v, &mut out, &mut found))
        .collect();
    let mut pieces: Vec<(f64, f64, Vec<Solid>, usize)> = vs
        .windows(2)
        .zip(states)
        .enumerate()
        .map(|(k, (w, s))| (w[0], w[1], s, k))
        .collect();
    pieces.reverse();
    let mut unbounded: Vec<BTreeSet<String>> = vec![BTreeSet::new(); pieces.len()];
    let mut unsettled: Vec<bool> = vec![false; pieces.len()];
    let mut count = pieces.len();
    while let Some((a, b, start, root)) = pieces.pop() {
        let travel = reach(a, b, &start);
        let r = &travel.world;
        for (s, _) in start.iter().zip(r).filter(|(_, r)| r.is_none()) {
            unbounded[root].insert(s.id.clone());
        }
        let grow = r.iter().flatten().copied().fold(0.0, f64::max) * 2.0;
        let uniform = moves(a, b, &start);
        let open = near_pairs(&start, grow).into_iter().any(|(i, j)| {
            let (x, y) = (&start[i], &start[j]);
            let (Some(ri), Some(rj)) = (r[i], r[j]) else {
                return false;
            };
            let unsettled = ri + rj > 0.0
                && !cfg.related(&x.id, &y.id)
                && !found.contains(&(x.id.clone(), y.id.clone()));
            match (unsettled, uniform.get(i), uniform.get(j)) {
                (false, _, _) => false,
                (true, Some(Some(mx)), Some(Some(my))) => {
                    passes_in(x, y, [mx, my], b - a, ri + rj, cfg.sunk)
                }
                (true, _, _) => {
                    let closes = travel.closes(i, j, ri + rj);
                    closes > 0.0 && pair_depth(x, y) + closes > cfg.sunk
                }
            }
        });
        if !open {
            continue;
        }
        if b - a < MIN_WIDTH || count >= MAX_PIECES {
            unsettled[root] = true;
            continue;
        }
        let m = a + (b - a) / 2.0;
        let mid = audit_at(m, &mut out, &mut found);
        count += 1;
        pieces.push((m, b, mid, root));
        pieces.push((a, m, start, root));
    }
    for (k, w) in vs.windows(2).enumerate() {
        if !unbounded[k].is_empty() || unsettled[k] {
            out.estimates
                .push(([w[0], w[1]], unbounded[k].iter().cloned().collect()));
        }
    }
    out.failed.sort_by(|x, y| x.0.total_cmp(&y.0));
    out.audited.sort_by(f64::total_cmp);
    out
}
