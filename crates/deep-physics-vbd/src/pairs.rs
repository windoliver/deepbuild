use crate::math::{length, sub};
use crate::{World, CONTACT_STIFFER};

#[derive(Default)]
pub struct Near {
    at: Vec<u32>,
    list: Vec<(u32, f32)>,
}

impl Near {
    pub fn of(&self, i: u32) -> impl Iterator<Item = (u32, f32)> + '_ {
        let (lo, hi) = match (self.at.get(i as usize), self.at.get(i as usize + 1)) {
            (Some(lo), Some(hi)) => (*lo as usize, *hi as usize),
            _ => (0, 0),
        };
        self.list[lo..hi].iter().copied()
    }
}

fn may_touch(w: &World, i: u32, j: u32) -> bool {
    let (bi, bj) = (w.owner[i as usize], w.owner[j as usize]);
    let (a, b) = (&w.bodies[bi as usize], &w.bodies[bj as usize]);
    if a.quarantined || b.quarantined {
        return false;
    }
    if bi != bj {
        return a.member & b.collides != 0 && b.member & a.collides != 0;
    }
    if !a.self_contacts {
        return false;
    }
    let joined = w.neighbours(i).any(|k| k == j);
    let (lo, hi) = (w.faces_at[i as usize], w.faces_at[i as usize + 1]);
    let shared = w.faces[lo as usize..hi as usize]
        .iter()
        .any(|(b, t)| w.bodies[*b as usize].triangles[*t as usize].contains(&j));
    !joined && !shared
}

pub fn near(w: &World, hs: f32) -> Near {
    let touching = w.bodies.iter().filter(|b| b.radius > 0.0 && !b.quarantined);
    let reach = touching.clone().map(|b| b.radius).fold(0.0f32, f32::max);
    let some = touching.clone().any(|b| b.self_contacts) || touching.count() > 1;
    let n = w.x.len();
    if !some || reach <= 0.0 {
        return Near::default();
    }
    let cell = 3.0 * reach;
    let key = |p: [f32; 3]| p.map(|c| (c / cell).floor() as i32);
    let mut cells: Vec<([i32; 3], u32)> = (0..n as u32)
        .filter(|i| w.bodies[w.owner[*i as usize] as usize].radius > 0.0)
        .filter(|i| w.y[*i as usize].iter().all(|c| c.is_finite()))
        .map(|i| (key(w.y[i as usize]), i))
        .collect();
    cells.sort_unstable();
    let mut found: Vec<(u32, u32, f32)> = Vec::new();
    for &(c, i) in &cells {
        for dx in -1..=1 {
            for dy in -1..=1 {
                for dz in -1..=1 {
                    let k = [c[0] + dx, c[1] + dy, c[2] + dz];
                    let lo = cells.partition_point(|(x, _)| *x < k);
                    for &(x, j) in &cells[lo..] {
                        if x != k {
                            break;
                        }
                        if j == i || !may_touch(w, i, j) {
                            continue;
                        }
                        let ri = w.bodies[w.owner[i as usize] as usize].radius;
                        let rj = w.bodies[w.owner[j as usize] as usize].radius;
                        let d = length(sub(w.y[i as usize], w.y[j as usize]));
                        if d < 1.5 * (ri + rj) {
                            let m = w.m[i as usize].min(w.m[j as usize]);
                            found.push((i, j, CONTACT_STIFFER * m / (hs * hs)));
                        }
                    }
                }
            }
        }
    }
    found.sort_unstable_by_key(|(i, j, _)| (*i, *j));
    let mut at = vec![0u32; n + 1];
    for (i, _, _) in &found {
        at[*i as usize + 1] += 1;
    }
    for i in 0..n {
        at[i + 1] += at[i];
    }
    Near {
        at,
        list: found.into_iter().map(|(_, j, k)| (j, k)).collect(),
    }
}
