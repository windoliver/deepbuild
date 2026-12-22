use super::geom::{dot, length, lerp, sub, V3};
use super::hull::{hull, outer, tolerance, Hull, MAX_POINTS};
use super::polygon::{edges, facing, planes, points, split, Cut, Polygon};
use super::seams::Surface;

const FEW_PLANES: usize = 64;
const CLOSE: f64 = 0.001;
const AS_GOOD: f64 = 1.1;
const SAME_SHARE: f64 = 1e-6;

struct Piece {
    polygons: Vec<Polygon>,
    hull: Option<Hull>,
    hollow: f64,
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
        Piece {
            polygons,
            hull,
            hollow,
            gap: hollow,
            settled: false,
        }
    }

    fn pair(cut: Cut, eps: f64, taken: impl Fn(&[Option<Hull>; 2]) -> bool) -> Option<Halves> {
        let hulls = [0, 1].map(|k| hull(&points(&cut[k])));
        taken(&hulls).then(|| {
            let ([a, b], [one, two]) = (cut, hulls);
            [Piece::new(a, one, eps), Piece::new(b, two, eps)]
        })
    }

    fn written(mut self, eps: f64) -> Self {
        if let Some(h) = self.hull.as_ref().filter(|h| h.points.len() > MAX_POINTS) {
            let kept = outer(&h.points).and_then(|p| hull(&p));
            self.gap = kept.map_or(self.hollow, |h| hollow(&h, &self.polygons, eps));
        }
        self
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
        if self.gap > CLOSE.max(2.0 * self.hollow) {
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

pub fn pieces(triangles: &[[V3; 3]], max_hulls: usize) -> Vec<Vec<V3>> {
    let drawn: Vec<Polygon> = triangles.iter().map(|t| t.to_vec()).collect();
    let all = points(&drawn);
    let eps = tolerance(&all) * 1e3;
    let polygons = Surface::of(&drawn, eps).facing_out();
    let mut done = vec![Piece::new(polygons, hull(&all), eps).written(eps)];
    while done.len() < max_hulls.max(1) {
        let open = |p: &Piece| !p.settled && (p.hollow > 0.0 || p.gap > CLOSE);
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
                done[worst] = a.written(eps);
                done.insert(worst + 1, b.written(eps));
            }
            None => done[worst].settled = true,
        }
    }
    done.into_iter()
        .filter(|p| p.hull.is_some())
        .map(|p| points(&p.polygons))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn step() -> Vec<[V3; 3]> {
        let slab = |[x, y, z]: V3, [w, h, d]: V3| {
            let at = |k: usize| {
                let on = |bit: usize| f64::from((k >> bit & 1) as u8);
                [x + w * on(0), y + h * on(1), z + d * on(2)]
            };
            [
                [0, 2, 3, 1],
                [4, 5, 7, 6],
                [0, 1, 5, 4],
                [2, 6, 7, 3],
                [0, 4, 6, 2],
                [1, 3, 7, 5],
            ]
            .map(|[a, b, c, d]| [[at(a), at(b), at(c)], [at(a), at(c), at(d)]])
            .concat()
        };
        let under = |t: &[V3; 3]| t.iter().all(|q| q[1] == 1.0 && q[0] <= 1.0);
        let base = slab([0.0, 0.0, 0.0], [1.0, 1.0, 1.0]);
        let ledge = slab([1.0, 0.0, 0.0], [1.0, 1.0, 1.0]);
        let tower = slab([0.0, 1.0, 0.0], [1.0, 1.0, 1.0]);
        let inner = |t: &[V3; 3]| under(t) || t.iter().all(|q| q[0] == 1.0 && q[1] <= 1.0);
        [base, ledge, tower]
            .concat()
            .into_iter()
            .filter(|t| !inner(t))
            .collect()
    }

    #[test]
    fn a_step_drawn_inside_out_is_cut_into_the_hulls_of_the_same_step() {
        let mirrored: Vec<[V3; 3]> = step().iter().map(|[a, b, c]| [*a, *c, *b]).collect();
        assert_eq!(pieces(&step(), 8).len(), 2);
        assert_eq!(pieces(&mirrored, 8), pieces(&step(), 8));
    }
}
