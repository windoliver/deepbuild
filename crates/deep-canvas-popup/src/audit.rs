use deep_canvas::interval::Iv;

use crate::fold::{pages, P2};
use crate::model::Folded;
use crate::num::{root, turn};

pub type P3 = [f64; 3];

const SLIVER: f64 = 1e-6;
const NUDGE: f64 = 1e-4;

fn farthest(from: P3, held: [Iv; 3]) -> f64 {
    let squared: f64 = (0..3)
        .map(|k| {
            let d = (held[k].lo - from[k])
                .abs()
                .max((held[k].hi - from[k]).abs());
            d * d
        })
        .sum();
    root(squared)
}

fn inside(p: P2, polygon: &[P2]) -> bool {
    let turns: Vec<f64> = (0..polygon.len())
        .map(|k| {
            let (a, b) = (polygon[k], polygon[(k + 1) % polygon.len()]);
            (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        })
        .collect();
    turns.iter().all(|t| *t > 0.0) || turns.iter().all(|t| *t < 0.0)
}

fn crossing(a: [P2; 2], b: [P2; 2]) -> Option<P2> {
    let (d, e) = (
        [a[1][0] - a[0][0], a[1][1] - a[0][1]],
        [b[1][0] - b[0][0], b[1][1] - b[0][1]],
    );
    let turn = d[0] * e[1] - d[1] * e[0];
    if turn.abs() <= SLIVER {
        return None;
    }
    let between = [b[0][0] - a[0][0], b[0][1] - a[0][1]];
    let t = (between[0] * e[1] - between[1] * e[0]) / turn;
    let u = (between[0] * d[1] - between[1] * d[0]) / turn;
    ((0.0..=1.0).contains(&t) && (0.0..=1.0).contains(&u))
        .then(|| [a[0][0] + d[0] * t, a[0][1] + d[1] * t])
}

fn sides(polygon: &[P2]) -> impl Iterator<Item = [P2; 2]> + '_ {
    (0..polygon.len()).map(|k| [polygon[k], polygon[(k + 1) % polygon.len()]])
}

pub fn thickest(cards: &[(f64, Vec<Vec<P2>>)]) -> f64 {
    let edges: Vec<(usize, [P2; 2])> = cards
        .iter()
        .enumerate()
        .flat_map(|(k, (_, pieces))| {
            pieces
                .iter()
                .flat_map(move |p| sides(p).map(move |s| (k, s)))
        })
        .collect();
    let mut corners: Vec<P2> = edges.iter().map(|(_, s)| s[0]).collect();
    for (i, (ka, a)) in edges.iter().enumerate() {
        for (kb, b) in &edges[i + 1..] {
            if ka != kb {
                corners.extend(crossing(*a, *b));
            }
        }
    }
    let mut most = 0.0f64;
    for at in corners {
        let mut ways: Vec<f64> = edges
            .iter()
            .flat_map(|(_, s)| {
                let along = [s[1][0] - s[0][0], s[1][1] - s[0][1]];
                let off = along[0] * (at[1] - s[0][1]) - along[1] * (at[0] - s[0][0]);
                let length = root(along[0] * along[0] + along[1] * along[1]);
                let near = length > SLIVER && off.abs() <= SLIVER * length;
                let way = turn(along[1], along[0]);
                near.then_some([way, way + std::f64::consts::PI])
                    .into_iter()
                    .flatten()
            })
            .map(|w| w.rem_euclid(std::f64::consts::TAU))
            .collect();
        ways.sort_by(f64::total_cmp);
        ways.dedup_by(|a, b| (*a - *b).abs() <= 1e-9);
        for (k, way) in ways.iter().enumerate() {
            let next = if k + 1 < ways.len() {
                ways[k + 1]
            } else {
                ways[0] + std::f64::consts::TAU
            };
            let mid = (way + next) / 2.0;
            let probe = [
                at[0] + NUDGE * crate::num::Num::cosine(mid),
                at[1] + NUDGE * crate::num::Num::sine(mid),
            ];
            let sum: f64 = cards
                .iter()
                .filter(|(_, pieces)| pieces.iter().any(|p| inside(probe, p)))
                .map(|(caliper, _)| *caliper)
                .sum();
            most = most.max(sum);
        }
    }
    most
}

impl Folded {
    pub fn sheets(&self, degrees: f64) -> Vec<Vec<Vec<P3>>> {
        let pages = pages::<f64>(degrees);
        self.parts
            .iter()
            .zip(&self.stands)
            .map(|(parts, stand)| {
                parts
                    .iter()
                    .map(|part| part.iter().map(|q| stand.place(*q, &pages)).collect())
                    .collect()
            })
            .collect()
    }

    pub fn travel(&self, from: f64, to: f64) -> Vec<f64> {
        let (start, swept) = (pages::<f64>(from), pages::<Iv>(Iv::new(from, to)));
        self.parts
            .iter()
            .zip(&self.stands)
            .map(|(parts, stand)| {
                parts
                    .iter()
                    .flatten()
                    .map(|q| farthest(stand.place(*q, &start), stand.place(*q, &swept)))
                    .fold(0.0, f64::max)
            })
            .collect()
    }

    pub fn page_travel(&self, from: f64, to: f64) -> f64 {
        let (start, swept) = (pages::<f64>(from), pages::<Iv>(Iv::new(from, to)));
        let half = self.spread.size[0] / 2.0;
        [[half, 0.0], [0.0, half]]
            .into_iter()
            .map(|reach| {
                farthest(
                    crate::fold::on_pages(&start, reach, 0.0),
                    crate::fold::on_pages(&swept, reach, 0.0),
                )
            })
            .fold(0.0, f64::max)
    }

    fn closed(&self) -> Vec<Vec<Vec<P2>>> {
        self.sheets(0.0)
            .into_iter()
            .map(|parts| {
                parts
                    .into_iter()
                    .map(|part| part.into_iter().map(|p| [p[1], p[2]]).collect())
                    .collect()
            })
            .collect()
    }

    pub fn past_the_page(&self) -> Vec<(usize, f64)> {
        let [width, height] = self.spread.size;
        self.closed()
            .iter()
            .enumerate()
            .filter_map(|(k, parts)| {
                let out = parts
                    .iter()
                    .flatten()
                    .map(|p| {
                        (p[0] - width / 2.0)
                            .max(-p[0])
                            .max(-p[1])
                            .max(p[1] - height)
                    })
                    .fold(0.0, f64::max);
                (out > SLIVER).then_some((k, out))
            })
            .collect()
    }

    pub fn stack(&self) -> f64 {
        let cards: Vec<(f64, Vec<Vec<P2>>)> = self
            .cards
            .iter()
            .map(|c| c.caliper)
            .zip(self.closed())
            .collect();
        thickest(&cards)
    }
}
