use super::geom::{dot, length, lerp, sub, V3};
use super::hull::{near, tolerance, Hull};
use super::polygon::{edges, facing, planes, points, split, Cut, Polygon};
use super::seams::Surface;

const FEW_PLANES: usize = 64;
const CLOSE: f64 = 0.001;
const AS_GOOD: f64 = 1.1;
const SAME_SHARE: f64 = 1e-6;
const GROWN: f64 = 0.375;

struct Piece {
    polygons: Vec<Polygon>,
    hull: Option<Hull>,
    hollow: f64,
    left_out: f64,
    gap: f64,
    settled: bool,
}

type Halves = [Piece; 2];

struct Offer {
    halves: Halves,
    most: f64,
    left_then_filled: [f64; 2],
}

struct Offers {
    kept: Vec<Offer>,
    eps: f64,
    whole: f64,
}

fn hollow(h: &Hull, polygons: &[Polygon], eps: f64) -> f64 {
    let (mut most, mut nearest) = (eps, 0);
    for poly in polygons {
        let Some(n) = facing(poly, eps) else { continue };
        let share = 1.0 / poly.len() as f64;
        let middle = [0, 1, 2].map(|k| poly.iter().map(|q| q[k] * share).sum());
        let halfway = edges(poly).map(|(a, b)| lerp(a, b, 0.5));
        for q in poly.iter().copied().chain(halfway).chain([middle]) {
            let mut least = f64::INFINITY;
            for k in std::iter::once(nearest).chain(0..h.faces.len()) {
                let turned = dot(h.faces[k].n, n);
                let far = (h.faces[k].d - dot(h.faces[k].n, q)) / turned;
                if turned > 1e-9 && far < least {
                    (least, nearest) = (far, k);
                    if least <= most {
                        break;
                    }
                }
            }
            if least > most && least.is_finite() {
                most = least;
            }
        }
    }
    match most > eps {
        true => most,
        false => 0.0,
    }
}

fn solid([a, b]: &[Option<Hull>; 2]) -> bool {
    a.is_some() && b.is_some()
}

fn filled(hulls: [&Option<Hull>; 2]) -> f64 {
    hulls.into_iter().flatten().map(Hull::volume).sum()
}

impl Offers {
    fn add(&mut self, halves: Halves) {
        let [a, b] = halves.each_ref().map(|p| (p.hollow / self.eps).round());
        let share = filled(halves.each_ref().map(|p| &p.hull)) / self.whole;
        let made = Offer {
            halves,
            most: a.max(b),
            left_then_filled: [a + b, (share / SAME_SHARE).round()],
        };
        let beats =
            |a: &Offer, b: &Offer| a.most <= b.most && a.left_then_filled <= b.left_then_filled;
        if !self.kept.iter().any(|o| beats(o, &made)) {
            self.kept.retain(|o| !beats(&made, o));
            self.kept.push(made);
        }
    }

    fn best(self) -> Option<Halves> {
        let least = self.kept.iter().map(|o| o.most);
        let close = AS_GOOD * least.fold(f64::INFINITY, f64::min);
        let good = self.kept.into_iter().filter(|o| o.most <= close);
        let best = good.reduce(|b, o| match o.left_then_filled < b.left_then_filled {
            true => o,
            false => b,
        });
        best.map(|o| o.halves)
    }
}

impl Piece {
    fn new(polygons: Vec<Polygon>, hull: Option<Hull>, eps: f64) -> Self {
        let hollow = hull.as_ref().map_or(0.0, |h| hollow(h, &polygons, eps));
        let left_out = hull
            .as_ref()
            .map_or(0.0, |h| h.leaves_out(&points(&polygons)));
        Piece {
            polygons,
            hull,
            hollow,
            left_out,
            gap: f64::max(hollow + GROWN * left_out, (1.0 - GROWN) * left_out),
            settled: false,
        }
    }

    fn pair(cut: Cut, eps: f64, taken: impl Fn(&[Option<Hull>; 2]) -> bool) -> Option<Halves> {
        let hulls = [0, 1].map(|k| near(&points(&cut[k])));
        taken(&hulls).then(|| {
            let ([a, b], [one, two]) = (cut, hulls);
            [Piece::new(a, one, eps), Piece::new(b, two, eps)]
        })
    }

    fn halves(&self, [low, high]: [V3; 2], eps: f64) -> Option<Halves> {
        let wide = sub(high, low);
        let k = (1..3).fold(0, |m, k| if wide[k] > wide[m] { k } else { m });
        let n = [0, 1, 2].map(|i| f64::from(u8::from(i == k)));
        let middle = (n, lerp(low, high, 0.5)[k]);
        Piece::pair(split(&self.polygons, middle, eps), eps, solid)
    }

    fn cut(&self, eps: f64) -> Option<Halves> {
        let h = self.hull.as_ref()?;
        let ends = h.ends();
        if self.left_out > CLOSE.max(2.0 * self.hollow) {
            return self.halves(ends, eps);
        }
        let whole = h.volume();
        let mut offers = Offers {
            kept: Vec::new(),
            eps,
            whole,
        };
        let planes = planes(&self.polygons, eps);
        let few = planes.len() <= FEW_PLANES;
        for (n, d) in planes.into_iter().filter(|_| few) {
            let above = |s: f64| h.points.iter().any(|q| s * (dot(n, *q) - d) > eps);
            if above(1.0) && above(-1.0) {
                let made = Piece::pair(split(&self.polygons, (n, d), eps), eps, solid);
                made.into_iter().for_each(|m| offers.add(m));
            }
        }
        let surface = Surface::of(&self.polygons, eps);
        let less = |hulls: &[Option<Hull>; 2]| {
            let filled = filled(hulls.each_ref());
            filled > 0.0 && filled < whole * (1.0 - 1e-9)
        };
        let mut one_patch = true;
        for patch in surface.patches() {
            if let Some(made) = Piece::pair(patch, eps, less) {
                one_patch = false;
                offers.add(made);
            }
        }
        if !few {
            for seam in surface.seams(length(sub(ends[1], ends[0]))) {
                let made = Piece::pair(surface.along(&seam, eps), eps, solid);
                made.into_iter().for_each(|m| offers.add(m));
            }
        }
        if one_patch && self.gap > CLOSE {
            let made = self.halves(ends, eps);
            made.into_iter().for_each(|m| offers.add(m));
        }
        offers.best()
    }
}

fn cut_up(start: Vec<Vec<Polygon>>, most: usize, eps: f64) -> Vec<Piece> {
    let whole = |polygons: Vec<Polygon>| {
        let hull = near(&points(&polygons));
        Piece::new(polygons, hull, eps)
    };
    let mut done: Vec<Piece> = start.into_iter().map(whole).collect();
    while done.len() < most {
        let open = |p: &Piece| !p.settled && p.gap > CLOSE;
        let worst = (0..done.len()).filter(|&i| open(&done[i])).reduce(|k, i| {
            if done[i].gap > done[k].gap {
                i
            } else {
                k
            }
        });
        let Some(worst) = worst else { break };
        match done[worst].cut(eps) {
            Some([a, b]) => {
                done[worst] = a;
                done.insert(worst + 1, b);
            }
            None => done[worst].settled = true,
        }
    }
    done
}

pub fn pieces(triangles: &[[V3; 3]], max_hulls: usize) -> Vec<Vec<V3>> {
    let drawn: Vec<Polygon> = triangles.iter().map(|t| t.to_vec()).collect();
    let eps = tolerance(&points(&drawn)) * 1e3;
    let polygons = Surface::of(&drawn, eps).facing_out();
    let solids = Surface::of(&polygons, eps).solids();
    let most = max_hulls.max(1);
    let gap = |made: &[Piece]| made.iter().map(|p| p.gap).fold(0.0, f64::max);
    let mut made = cut_up(vec![polygons], most, eps);
    if gap(&made) > CLOSE && (2..=most).contains(&solids.len()) {
        let apart = cut_up(solids, most, eps);
        if apart.iter().all(|p| p.hull.is_some()) && gap(&apart) < gap(&made) {
            made = apart;
        }
    }
    let written = |p: Piece| {
        p.hull.map(|h| match p.left_out > 0.0 {
            true => h.grown(GROWN * p.left_out),
            false => h.points,
        })
    };
    made.into_iter().filter_map(written).collect()
}

#[cfg(test)]
mod tests {
    use super::super::geom::closest_on_triangle;
    use super::super::hull::{hull, outer};
    use super::super::rotate;
    use super::*;

    fn boxed(n: usize, at: impl Fn(V3) -> V3) -> Vec<[V3; 3]> {
        let share = |i: usize| i as f64 / n as f64;
        let quad = |k: usize| {
            let (side, i, j) = (k / (n * n), k / n % n, k % n);
            let corner = |i: usize, j: usize| {
                let mut q = [f64::from(u8::from(side > 2)); 3];
                (q[(side + 1) % 3], q[(side + 2) % 3]) = (share(i), share(j));
                at(q)
            };
            let [a, b, c, d] =
                [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)].map(|(i, j)| corner(i, j));
            match side > 2 {
                true => [[a, b, c], [a, c, d]],
                false => [[a, c, b], [a, d, c]],
            }
        };
        (0..6 * n * n).flat_map(quad).collect()
    }

    fn slab(from: V3, size: V3) -> Vec<[V3; 3]> {
        boxed(1, |q| [0, 1, 2].map(|k| from[k] + size[k] * q[k]))
    }

    fn step(n: usize) -> Vec<[V3; 3]> {
        let cube = |x: f64, y: f64| boxed(n, move |q| [x + q[0], y + q[1], q[2]]);
        let inner = |t: &[V3; 3]| {
            let on = |k: usize, other: usize| t.iter().all(|q| q[k] == 1.0 && q[other] <= 1.0);
            on(0, 1) || on(1, 0)
        };
        let cubes = [cube(0.0, 0.0), cube(1.0, 0.0), cube(0.0, 1.0)].concat();
        cubes.into_iter().filter(|t| !inner(t)).collect()
    }

    fn corners(drawn: &[[V3; 3]], max_hulls: usize) -> Vec<Vec<V3>> {
        let hulls = pieces(drawn, max_hulls);
        hulls.iter().filter_map(|p| outer(p)).collect()
    }

    fn off(drawn: &[[V3; 3]], hulls: &[Vec<V3>]) -> f64 {
        let near = |q: &V3| {
            let each = drawn
                .iter()
                .map(|[a, b, c]| closest_on_triangle(*q, *a, *b, *c));
            let away = each.map(|p| length(sub(*q, p)));
            away.fold(f64::INFINITY, f64::min)
        };
        hulls.iter().flatten().map(near).fold(0.0, f64::max)
    }

    #[test]
    fn a_step_drawn_inside_out_is_cut_into_the_hulls_of_the_same_step() {
        let mirrored: Vec<[V3; 3]> = step(1).iter().map(|[a, b, c]| [*a, *c, *b]).collect();
        assert_eq!(pieces(&step(1), 8).len(), 2);
        assert_eq!(pieces(&mirrored, 8), pieces(&step(1), 8));
    }

    #[test]
    fn a_step_of_small_faces_is_cut_into_two_boxes_at_every_size_and_turn() {
        for k in 0..72 {
            let (size, turn) = ([1.0, 5.0, 25.0][k / 24], (k % 24) as f64 / 10.0);
            let by = [turn, 0.3, -0.2, 1.0];
            let whole = deep_canvas::ops::sqrt(by.iter().map(|c| c * c).sum());
            let turned = |q: V3| {
                rotate(by.map(|c| c / whole), q.map(|c| size * c)).map(|c| f64::from(c as f32))
            };
            let drawn: Vec<[V3; 3]> = step(3).into_iter().map(|t| t.map(turned)).collect();
            let hulls = corners(&drawn, 8);
            let counts: Vec<usize> = hulls.iter().map(Vec::len).collect();
            assert_eq!(counts, [8, 8], "a step of {size} m at turn {turn}");
            assert!(off(&drawn, &hulls) < 1e-5 * size);
        }
    }

    #[test]
    fn a_flatbed_of_four_boxes_keeps_a_box_for_each() {
        let wall = |x: f64| slab([x, 0.92, -2.92], [0.07, 0.58, 4.04]);
        let chassis = slab([-0.42, 0.55, -2.95], [0.84, 0.24, 5.65]);
        let floor = slab([-1.12, 0.8, -3.0], [2.24, 0.12, 4.2]);
        let drawn = [chassis, floor, wall(-1.12), wall(1.05)].concat();
        let hulls = corners(&drawn, 4);
        let counts: Vec<usize> = hulls.iter().map(Vec::len).collect();
        assert_eq!(counts, [8, 8, 8, 8]);
        assert!(off(&drawn, &hulls) < 1e-9);
    }

    #[test]
    fn a_smoothly_crowned_block_is_held_within_a_millimetre() {
        let fall = |c: f64| (2.0 * c - 1.0) * (2.0 * c - 1.0);
        let crown = |u: f64, w: f64| 0.12 - 0.06 * (fall(u) * fall(u) + fall(w) * fall(w));
        let drawn = boxed(24, |[u, v, w]| [1.6 * u, v * (0.3 + crown(u, w)), 1.2 * w]);
        let hulls = corners(&drawn, 8);
        let far = off(&drawn, &hulls);
        assert!(far < 1e-3, "a hull corner lies {far} m off the block");
        let solids: Vec<Hull> = hulls.iter().filter_map(|p| hull(p)).collect();
        let bare = |t: &[V3; 3]| {
            let middle = [0, 1, 2].map(|k| (t[0][k] + t[1][k] + t[2][k]) / 3.0);
            let from = solids.iter().map(|h| h.outside(middle).abs());
            from.fold(f64::INFINITY, f64::min)
        };
        let worst = drawn.iter().map(bare).fold(0.0, f64::max);
        assert!(worst < 1e-3, "the block lies {worst} m off its hulls");
    }
}
