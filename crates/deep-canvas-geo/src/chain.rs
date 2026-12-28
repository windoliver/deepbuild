use std::collections::BTreeMap;

use deep_canvas::ops::sqrt;

type Place = [f64; 2];
type End = (usize, bool);

#[derive(Debug, PartialEq)]
pub struct Chain {
    pub points: Vec<Place>,
    pub closed: bool,
}

fn leaving(line: &[Place], tail: bool) -> Place {
    let n = line.len();
    let (from, to) = if tail {
        (line[n - 1], line[n - 2])
    } else {
        (line[0], line[1])
    };
    let by = [to[0] - from[0], to[1] - from[1]];
    let long = sqrt(by[0] * by[0] + by[1] * by[1]);
    by.map(|v| if long > 0.0 { v / long } else { 0.0 })
}

fn straightest(ends: &[(End, Place)]) -> Vec<(End, End)> {
    let mut pairs = Vec::new();
    for (i, (a, p)) in ends.iter().enumerate() {
        for (b, q) in &ends[i + 1..] {
            pairs.push((p[0] * q[0] + p[1] * q[1], *a, *b));
        }
    }
    pairs.sort_by(|a, b| a.0.total_cmp(&b.0).then((a.1, a.2).cmp(&(b.1, b.2))));
    let mut taken: Vec<End> = Vec::new();
    let mut out = Vec::new();
    for (_, a, b) in pairs {
        if !taken.contains(&a) && !taken.contains(&b) {
            taken.extend([a, b]);
            out.push((a, b));
        }
    }
    out
}

pub fn chained(lines: &[&[Place]]) -> Vec<Chain> {
    let lines: Vec<&[Place]> = lines.iter().copied().filter(|l| l.len() > 1).collect();
    let mut nodes: BTreeMap<[u64; 2], Vec<(End, Place)>> = BTreeMap::new();
    for (k, line) in lines.iter().enumerate() {
        for tail in [false, true] {
            let at = line[if tail { line.len() - 1 } else { 0 }];
            let node = nodes.entry(at.map(|v| (v + 0.0).to_bits())).or_default();
            node.push(((k, tail), leaving(line, tail)));
        }
    }
    let joins: BTreeMap<End, End> = (nodes.values())
        .flat_map(|ends| straightest(ends))
        .flat_map(|(a, b)| [(a, b), (b, a)])
        .collect();
    let ends = (0..lines.len()).flat_map(|k| [(k, false), (k, true)]);
    let loose = ends.filter(|end| !joins.contains_key(end));
    let mut walked = vec![false; lines.len()];
    let mut out = Vec::new();
    for start in loose.chain((0..lines.len()).map(|k| (k, false))) {
        if walked[start.0] {
            continue;
        }
        let mut points: Vec<Place> = Vec::new();
        let mut at = start;
        let closed = loop {
            let (k, from_tail) = at;
            walked[k] = true;
            let skip = usize::from(!points.is_empty());
            if from_tail {
                points.extend(lines[k].iter().rev().skip(skip));
            } else {
                points.extend(lines[k].iter().skip(skip));
            }
            match joins.get(&(k, !from_tail)) {
                None => break false,
                Some(next) if *next == start => break true,
                Some(next) => at = *next,
            }
        };
        if closed {
            points.pop();
        }
        out.push(Chain { points, closed });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const SQUARE: [[Place; 2]; 4] = [
        [[0.0, 0.0], [1.0, 0.0]],
        [[1.0, 1.0], [1.0, 0.0]],
        [[1.0, 1.0], [0.0, 1.0]],
        [[0.0, 0.0], [0.0, 1.0]],
    ];

    #[test]
    fn a_squares_four_arcs_walk_as_one_closed_line_and_a_spur_stays_loose() {
        let spur: &[Place] = &[[1.0, 0.0], [2.0, 0.0]];
        let around: Vec<&[Place]> = SQUARE.iter().map(|l| &l[..]).collect();
        let ring = chained(&around);
        assert_eq!(ring.len(), 1);
        assert!(ring[0].closed);
        assert_eq!(
            ring[0].points,
            [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]]
        );
        let with_spur: Vec<&[Place]> = around.into_iter().chain([spur]).collect();
        let found = chained(&with_spur);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].points.len(), 6);
        assert!(!found[0].closed);
    }

    #[test]
    fn two_lines_that_cross_at_a_node_go_straight_on() {
        let star: [[Place; 2]; 4] = [
            [[0.0, 0.0], [1.0, 0.0]],
            [[0.0, 0.0], [0.0, 1.0]],
            [[0.0, 0.0], [-1.0, 0.0]],
            [[0.0, 0.0], [0.0, -1.0]],
        ];
        let lines: Vec<&[Place]> = star.iter().map(|l| &l[..]).collect();
        let found: Vec<Vec<Place>> = chained(&lines).into_iter().map(|c| c.points).collect();
        assert_eq!(
            found,
            [
                vec![[1.0, 0.0], [0.0, 0.0], [-1.0, 0.0]],
                vec![[0.0, 1.0], [0.0, 0.0], [0.0, -1.0]],
            ]
        );
    }
}
