use std::sync::Arc;

use deep_canvas_marks::path::Verb;
use deep_canvas_marks::scene::{Drawn, Fill, Frame, Mark};
use vello_cpu::kurbo::{PathEl, Point};

fn edges(verbs: &[Verb], zoom: f64) -> Vec<[Point; 2]> {
    let mut out = Vec::new();
    let (mut first, mut at) = (Point::ZERO, Point::ZERO);
    for el in deep_marks_vello::bez(verbs, [0.0; 2], zoom).elements() {
        match *el {
            PathEl::MoveTo(p) => {
                out.push([at, first]);
                (first, at) = (p, p);
            }
            PathEl::ClosePath => {
                out.push([at, first]);
                at = first;
            }
            _ => {
                let to = el.end_point().unwrap_or(at);
                out.push([at, to]);
                at = to;
            }
        }
    }
    out.push([at, first]);
    out.retain(|[a, b]| a.y != b.y);
    out
}

fn row(k: f64) -> i64 {
    (k - 0.5).ceil() as i64
}

pub fn cells(verbs: &[Verb], zoom: f64, [w, h]: [f64; 2]) -> Vec<Verb> {
    let edges = edges(verbs, zoom);
    let mut crossed: Vec<Vec<(f64, i32)>> = vec![Vec::new(); h.max(0.0) as usize];
    for [a, b] in edges {
        let (top, low, turn) = if a.y < b.y { (a, b, 1) } else { (b, a, -1) };
        let first = row(top.y * zoom).max(0);
        for y in first..row(low.y * zoom).min(crossed.len() as i64) {
            let at = (y as f64 + 0.5) / zoom;
            let x = top.x + (low.x - top.x) * ((at - top.y) / (low.y - top.y));
            crossed[y as usize].push((x, turn));
        }
    }
    let mut out = Vec::new();
    for (y, mut row_of) in crossed.into_iter().enumerate() {
        row_of.sort_by(|a, b| a.0.total_cmp(&b.0));
        let (mut wound, mut from) = (0, 0.0);
        for (x, turn) in row_of {
            let was = wound;
            wound += turn;
            if was == 0 {
                from = x;
            } else if wound == 0 {
                let [l, r] = [from, x].map(|x| (row(x * zoom) as f64).clamp(0.0, w) / zoom);
                let [t, b] = [y, y + 1].map(|y| y as f64 / zoom);
                if r > l {
                    out.extend([
                        Verb::Move([l, t]),
                        Verb::Line([r, t]),
                        Verb::Line([r, b]),
                        Verb::Line([l, b]),
                        Verb::Close,
                    ]);
                }
            }
        }
    }
    out
}

pub fn fills(frame: &mut Frame, zoom: f64, antialias: bool) {
    if antialias {
        return;
    }
    let size = frame.size.map(|v| (v * zoom).round());
    for layer in &mut frame.layers {
        let marks: Vec<Arc<Drawn>> = layer.marks.iter().cloned().collect();
        let split = marks.into_iter().flat_map(|drawn| {
            let Mark::Shape {
                item,
                verbs,
                fill: Some((Fill::Solid(color), alpha)),
                stroke,
            } = &drawn.mark
            else {
                return vec![drawn];
            };
            let part = |verbs, fill, stroke| {
                Arc::new(Drawn {
                    mark: Mark::Shape {
                        item: item.clone(),
                        verbs,
                        fill,
                        stroke,
                    },
                    ..(*drawn).clone()
                })
            };
            let paint = Some((Fill::Solid(*color), *alpha));
            let filled = part(cells(verbs, zoom, size), paint, None);
            let line = stroke.clone();
            let lined = line.map(|line| part(verbs.clone(), None, Some(line)));
            [Some(filled), lined].into_iter().flatten().collect()
        });
        layer.marks = split.collect();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn owned(corners: &[[f64; 2]], zoom: f64) -> Vec<[f64; 2]> {
        let mut verbs = vec![Verb::Move(corners[0])];
        verbs.extend(corners[1..].iter().map(|p| Verb::Line(*p)));
        verbs.push(Verb::Close);
        let rects = cells(&verbs, zoom, [8.0, 8.0]);
        let mut out = Vec::new();
        for r in rects.chunks(5) {
            let (Verb::Move(a), Verb::Line(b)) = (r[0], r[2]) else {
                panic!("a cell run is a rect")
            };
            let mut x = a[0] * zoom;
            while x < b[0] * zoom {
                out.push([x, a[1] * zoom]);
                x += 1.0;
            }
        }
        out
    }

    #[test]
    fn two_fills_that_share_a_slanted_edge_own_each_pixel_once() {
        let left = [[0.3, 0.0], [3.1, 0.0], [5.7, 8.0], [0.3, 8.0]];
        let right = [[7.4, 8.0], [5.7, 8.0], [3.1, 0.0], [7.4, 0.0]];
        let mut all = owned(&left, 1.0);
        all.extend(owned(&right, 1.0));
        let held = all.len();
        all.sort_by(|a, b| a[1].total_cmp(&b[1]).then(a[0].total_cmp(&b[0])));
        all.dedup();
        assert_eq!((held, all.len()), (56, 56));
    }
}
