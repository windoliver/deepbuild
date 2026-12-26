use crate::num::{root, Num};

pub type P2 = [f64; 2];
pub type V3<T> = [T; 3];

pub const NEAR: f64 = 1e-6;

fn minus(a: P2, b: P2) -> P2 {
    [a[0] - b[0], a[1] - b[1]]
}
fn wedge(a: P2, b: P2) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}
fn inner(a: P2, b: P2) -> f64 {
    a[0] * b[0] + a[1] * b[1]
}
fn span(a: P2) -> f64 {
    root(inner(a, a))
}
fn unit(a: P2) -> Option<P2> {
    let l = span(a);
    (l > NEAR).then(|| [a[0] / l, a[1] / l])
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Runs {
    Left,
    Right,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Strip {
    pub from: f64,
    pub runs: Runs,
    pub left: f64,
    pub right: f64,
}

impl Strip {
    pub fn reach(&self, x: f64) -> [f64; 2] {
        match self.runs {
            Runs::Left => [self.left - (x - self.from), self.right],
            Runs::Right => [self.left, self.right + (x - self.from)],
        }
    }

    fn turned(&self, x: f64) -> Strip {
        let [left, right] = self.reach(x);
        Strip {
            from: x,
            runs: match self.runs {
                Runs::Left => Runs::Right,
                Runs::Right => Runs::Left,
            },
            left,
            right,
        }
    }

    fn through(runs: Runs, x: f64, [left, right]: [f64; 2]) -> Strip {
        Strip {
            from: x,
            runs,
            left,
            right,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Glue {
    pub area: Vec<P2>,
    pub to: String,
    pub line: [P2; 2],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Crease {
    pub line: [P2; 2],
    pub valley: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Flat {
    pub id: String,
    pub outline: Vec<P2>,
    pub creases: Vec<Crease>,
    pub glue: Vec<Glue>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Wing {
    pub hinge: P2,
    pub strip: Strip,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Stand {
    Parallel {
        hinges: [f64; 2],
        crest: f64,
        strips: [Strip; 4],
    },
    Vee {
        apex: P2,
        corner: [f64; 2],
        crest: P2,
        ahead: f64,
        wings: [Wing; 2],
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Unsolved {
    pub card: String,
    pub why: String,
    pub loops: bool,
}

pub struct Pages<T> {
    pub left: V3<T>,
    pub right: V3<T>,
}

pub fn pages<T: Num>(degrees: T) -> Pages<T> {
    let half = degrees.times(T::of(std::f64::consts::PI / 360.0));
    let (s, c, zero) = (half.sine(), half.cosine(), T::of(0.0));
    Pages {
        left: [zero.minus(s), c, zero],
        right: [s, c, zero],
    }
}

fn sum<T: Num>(a: V3<T>, b: V3<T>) -> V3<T> {
    [a[0].plus(b[0]), a[1].plus(b[1]), a[2].plus(b[2])]
}
fn scaled<T: Num>(a: V3<T>, k: T) -> V3<T> {
    [a[0].times(k), a[1].times(k), a[2].times(k)]
}
fn dotted<T: Num>(a: V3<T>, b: V3<T>) -> T {
    a[0].times(b[0])
        .plus(a[1].times(b[1]))
        .plus(a[2].times(b[2]))
}

pub fn on_pages<T: Num>(pages: &Pages<T>, [left, right]: [f64; 2], along: f64) -> V3<T> {
    let mut at = sum(
        scaled(pages.left, T::of(left)),
        scaled(pages.right, T::of(right)),
    );
    at[2] = at[2].plus(T::of(along));
    at
}

fn along_strip<T: Num>(pages: &Pages<T>, strip: &Strip, [dx, dy]: P2) -> V3<T> {
    let mut way = match strip.runs {
        Runs::Left => scaled(pages.left, T::of(-dx)),
        Runs::Right => scaled(pages.right, T::of(dx)),
    };
    way[2] = way[2].plus(T::of(dy));
    way
}

impl Stand {
    pub fn place<T: Num>(&self, q: P2, pages: &Pages<T>) -> V3<T> {
        match self {
            Stand::Parallel {
                hinges,
                crest,
                strips,
            } => {
                let k = [hinges[0], *crest, hinges[1]]
                    .iter()
                    .filter(|edge| q[0] > **edge)
                    .count();
                on_pages(pages, strips[k].reach(q[0]), q[1])
            }
            Stand::Vee {
                apex,
                corner,
                crest,
                ahead,
                wings,
            } => {
                let from_apex = minus(q, *apex);
                let side = wedge(*crest, from_apex);
                let near = wings
                    .iter()
                    .position(|w| wedge(*crest, w.hinge) * side > 0.0)
                    .unwrap_or(0);
                let wing = &wings[near];
                let turn = wedge(*crest, wing.hinge);
                let on_crest = wedge(from_apex, wing.hinge) / turn;
                let on_hinge = side / turn;
                if on_crest < -NEAR {
                    return on_pages(pages, wing.strip.reach(q[0]), q[1]);
                }
                let [first, second] =
                    [0, 1].map(|k| along_strip(pages, &wings[k].strip, wings[k].hinge));
                let gutter = [T::of(0.0), T::of(0.0), T::of(*ahead)];
                let both = sum(first, second);
                let twice = T::of(2.0)
                    .times(dotted(gutter, both))
                    .over(dotted(both, both));
                let rise = sum(scaled(both, twice), scaled(gutter, T::of(-1.0)));
                let hinge = [first, second][near];
                sum(
                    on_pages(pages, *corner, apex[1]),
                    sum(
                        scaled(rise, T::of(on_crest)),
                        scaled(hinge, T::of(on_hinge)),
                    ),
                )
            }
        }
    }

    pub fn regions(&self, outline: &[P2]) -> Vec<Vec<P2>> {
        let parts: Vec<Vec<P2>> = match self {
            Stand::Parallel { hinges, crest, .. } => {
                let edges = [
                    f64::NEG_INFINITY,
                    hinges[0],
                    *crest,
                    hinges[1],
                    f64::INFINITY,
                ];
                edges
                    .windows(2)
                    .map(|w| {
                        let after = kept(outline, [w[0], 0.0], [1.0, 0.0]);
                        kept(&after, [w[1], 0.0], [-1.0, 0.0])
                    })
                    .collect()
            }
            Stand::Vee {
                apex, crest, wings, ..
            } => wings
                .iter()
                .flat_map(|w| {
                    let side = wedge(*crest, w.hinge).signum();
                    let toward_wing = [-crest[1] * side, crest[0] * side];
                    let toward_crest = [w.hinge[1] * side, -w.hinge[0] * side];
                    let beside = kept(outline, *apex, toward_wing);
                    [
                        kept(&beside, *apex, toward_crest),
                        kept(&beside, *apex, [-toward_crest[0], -toward_crest[1]]),
                    ]
                })
                .collect(),
        };
        parts
            .into_iter()
            .flat_map(|p| convex_pieces(&tidy(&p)))
            .collect()
    }

    pub fn strips(&self) -> Option<Vec<(f64, f64, Strip)>> {
        match self {
            Stand::Parallel {
                hinges,
                crest,
                strips,
            } => Some(vec![
                (f64::NEG_INFINITY, hinges[0], strips[0]),
                (hinges[0], *crest, strips[1]),
                (*crest, hinges[1], strips[2]),
                (hinges[1], f64::INFINITY, strips[3]),
            ]),
            Stand::Vee { .. } => None,
        }
    }
}

fn kept(polygon: &[P2], on: P2, inward: P2) -> Vec<P2> {
    let depth = |p: P2| {
        if on[0].is_infinite() {
            f64::INFINITY
        } else {
            inner(minus(p, on), inward)
        }
    };
    let mut out = Vec::new();
    for (k, a) in polygon.iter().enumerate() {
        let b = polygon[(k + 1) % polygon.len()];
        let (da, db) = (depth(*a), depth(b));
        if da >= 0.0 {
            out.push(*a);
        }
        if (da > 0.0 && db < 0.0) || (da < 0.0 && db > 0.0) {
            let t = da / (da - db);
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
    }
    out
}

pub fn area(polygon: &[P2]) -> f64 {
    (0..polygon.len())
        .map(|k| wedge(polygon[k], polygon[(k + 1) % polygon.len()]))
        .sum::<f64>()
        / 2.0
}

pub(crate) fn turns(p: P2, polygon: &[P2]) -> Vec<f64> {
    (0..polygon.len())
        .map(|k| {
            let (a, b) = (polygon[k], polygon[(k + 1) % polygon.len()]);
            wedge(minus(b, a), minus(p, a))
        })
        .collect()
}

fn tidy(polygon: &[P2]) -> Vec<P2> {
    let mut out: Vec<P2> = Vec::new();
    for p in polygon {
        if out.last().is_none_or(|q| span(minus(*p, *q)) > NEAR) {
            out.push(*p);
        }
    }
    while out.len() > 1 && span(minus(out[0], out[out.len() - 1])) <= NEAR {
        out.pop();
    }
    let mut k = 0;
    while out.len() >= 3 && k < out.len() {
        let n = out.len();
        let (before, here, after) = (out[(k + n - 1) % n], out[k], out[(k + 1) % n]);
        if wedge(minus(here, before), minus(after, here)).abs() <= NEAR {
            out.remove(k);
            k = k.saturating_sub(1);
        } else {
            k += 1;
        }
    }
    out
}

pub fn ears(polygon: &[P2]) -> Vec<Vec<P2>> {
    convex_pieces(&tidy(polygon))
}

fn convex_pieces(polygon: &[P2]) -> Vec<Vec<P2>> {
    if polygon.len() < 3 || area(polygon).abs() <= NEAR {
        return Vec::new();
    }
    let way = area(polygon).signum();
    let turns = |p: &[P2], k: usize| {
        let n = p.len();
        wedge(minus(p[k], p[(k + n - 1) % n]), minus(p[(k + 1) % n], p[k])) * way
    };
    if (0..polygon.len()).all(|k| turns(polygon, k) >= -NEAR) {
        return vec![polygon.to_vec()];
    }
    let mut left = polygon.to_vec();
    let mut out = Vec::new();
    while left.len() > 3 {
        let n = left.len();
        let ear = (0..n).find(|&k| {
            let (a, b, c) = (left[(k + n - 1) % n], left[k], left[(k + 1) % n]);
            turns(&left, k) > NEAR
                && !left.iter().any(|p| {
                    [a, b, c].iter().all(|v| span(minus(*p, *v)) > NEAR)
                        && wedge(minus(b, a), minus(*p, a)) * way > NEAR
                        && wedge(minus(c, b), minus(*p, b)) * way > NEAR
                        && wedge(minus(a, c), minus(*p, c)) * way > NEAR
                })
        });
        let Some(k) = ear else {
            break;
        };
        out.push(vec![left[(k + n - 1) % n], left[k], left[(k + 1) % n]]);
        left.remove(k);
    }
    if left.len() == 3 && area(&left).abs() > NEAR {
        out.push(left);
    }
    out
}

fn upright(line: &[P2; 2]) -> bool {
    (line[0][0] - line[1][0]).abs() <= NEAR
}

pub(crate) fn centre(polygon: &[P2]) -> P2 {
    let n = polygon.len().max(1) as f64;
    [
        polygon.iter().map(|p| p[0]).sum::<f64>() / n,
        polygon.iter().map(|p| p[1]).sum::<f64>() / n,
    ]
}

fn strip_at(surface: &[(f64, f64, Strip)], x: f64) -> Option<Strip> {
    surface
        .iter()
        .find(|(lo, hi, _)| x >= *lo && x <= *hi)
        .map(|(_, _, s)| *s)
}

fn meeting(one: &[P2; 2], other: &[P2; 2]) -> Option<P2> {
    let (d, e) = (minus(one[1], one[0]), minus(other[1], other[0]));
    let turn = wedge(d, e);
    if turn.abs() <= NEAR * span(d) * span(e) {
        return None;
    }
    let t = wedge(minus(other[0], one[0]), e) / turn;
    Some([one[0][0] + d[0] * t, one[0][1] + d[1] * t])
}

fn on_line(p: P2, line: &[P2; 2]) -> bool {
    let d = minus(line[1], line[0]);
    wedge(d, minus(p, line[0])).abs() <= NEAR * span(d).max(1.0) * 1e3
}

pub type Surfaces = std::collections::BTreeMap<String, Vec<(f64, f64, Strip)>>;

pub fn page_surfaces(pages: &[String; 2], width: f64) -> Surfaces {
    let gutter = width / 2.0;
    let at_gutter = |runs| Strip {
        from: gutter,
        runs,
        left: 0.0,
        right: 0.0,
    };
    [
        (pages[0].clone(), vec![(0.0, gutter, at_gutter(Runs::Left))]),
        (
            pages[1].clone(),
            vec![(gutter, width, at_gutter(Runs::Right))],
        ),
    ]
    .into_iter()
    .collect()
}

pub fn stand(card: &Flat, surfaces: &Surfaces) -> Result<Stand, String> {
    let lines: Vec<&[P2; 2]> = card.glue.iter().map(|g| &g.line).collect();
    let all_upright = lines.iter().all(|l| upright(l));
    let apex = match lines.as_slice() {
        [one, other] => meeting(one, other),
        _ => None,
    };
    if lines.len() != 2 || (!all_upright && apex.is_none()) {
        return Err(format!(
            "it is glued along {} lines that are neither two lines parallel to the gutter nor two that meet at one point on it",
            lines.len()
        ));
    }
    let mut based = Vec::new();
    for g in &card.glue {
        let Some(surface) = surfaces.get(&g.to) else {
            return Err(format!("it is glued to {}, which is no page of its spread and no card folded parallel to the gutter", g.to));
        };
        let Some(strip) = strip_at(surface, centre(&g.area)[0]) else {
            return Err(format!("its glue tab for {} doesn't lie on it", g.to));
        };
        based.push((g, strip));
    }
    based.sort_by(|a, b| centre(&a.0.area)[0].total_cmp(&centre(&b.0.area)[0]));
    let [(first, first_strip), (second, second_strip)] = [based[0], based[1]];
    if first_strip.runs == second_strip.runs {
        return Err(format!(
            "its two glue lines lie on {} and {}, which stand parallel, so nothing folds it",
            first.to, second.to
        ));
    }
    let between: Vec<&Crease> = card
        .creases
        .iter()
        .filter(|c| !lines.iter().any(|l| c.line.iter().all(|p| on_line(*p, l))))
        .collect();
    let [middle_fold] = between.as_slice() else {
        return Err(format!(
            "it has {} fold lines between its two glue lines, and a parallel fold and a V-fold each have one",
            between.len()
        ));
    };
    if all_upright {
        let (left_x, right_x) = (first.line[0][0], second.line[0][0]);
        let after_left = first_strip.turned(left_x);
        let before_right = Strip::through(first_strip.runs, right_x, second_strip.reach(right_x));
        let meets = match after_left.runs {
            Runs::Right => right_x + before_right.left - after_left.left,
            Runs::Left => right_x + after_left.right - before_right.right,
        };
        let [l, r] = after_left.reach(meets);
        let [m, n] = before_right.reach(meets);
        if (l - m).abs() > 1e-4 || (r - n).abs() > 1e-4 || meets < left_x || meets > right_x {
            return Err(format!(
                "its glue lines on {} and {} stand across no one corner, so no parallelogram joins them",
                first.to, second.to
            ));
        }
        if !upright(&middle_fold.line) || (middle_fold.line[0][0] - meets).abs() > 1e-4 {
            return Err(format!(
                "its fold between the glue lines is not where a parallelogram on them folds, {meets:.3} mm across the spread"
            ));
        }
        return Ok(Stand::Parallel {
            hinges: [left_x, right_x],
            crest: meets,
            strips: [first_strip, after_left, before_right, second_strip],
        });
    }
    let apex = apex.unwrap_or([0.0; 2]);
    let corner = first_strip.reach(apex[0]);
    let other = second_strip.reach(apex[0]);
    if (corner[0] - other[0]).abs() > 1e-4 || (corner[1] - other[1]).abs() > 1e-4 {
        return Err(format!(
            "its glue lines meet {:.3} mm across the spread, off the corner where {} meets {}",
            apex[0], first.to, second.to
        ));
    }
    let far = |line: &[P2; 2]| {
        let ends = line.map(|p| minus(p, apex));
        unit(if span(ends[0]) > span(ends[1]) {
            ends[0]
        } else {
            ends[1]
        })
    };
    let (Some(first_hinge), Some(second_hinge), Some(crest)) =
        (far(&first.line), far(&second.line), far(&middle_fold.line))
    else {
        return Err("a glue line or its middle fold has no length".to_string());
    };
    let ahead = (first_hinge[1] + second_hinge[1]).signum();
    let Some(bisector) = unit([
        first_hinge[0] + second_hinge[0],
        first_hinge[1] + second_hinge[1],
    ]) else {
        return Err("its two glue lines run one way, so they meet at no point".to_string());
    };
    let lean = 2.0 * ahead * bisector[1];
    let folds_to = [lean * bisector[0], lean * bisector[1] - ahead];
    if ahead == 0.0
        || !middle_fold
            .line
            .iter()
            .all(|p| on_line(apex, &[*p, [p[0] + crest[0], p[1] + crest[1]]]))
        || span(minus(crest, folds_to)) > 1e-4
    {
        return Err(
            "its middle fold doesn't run from where its glue lines meet, the way a V-fold on them folds flat".to_string(),
        );
    }
    Ok(Stand::Vee {
        apex,
        corner,
        crest,
        ahead,
        wings: [
            Wing {
                hinge: first_hinge,
                strip: first_strip,
            },
            Wing {
                hinge: second_hinge,
                strip: second_strip,
            },
        ],
    })
}

pub fn stands(
    cards: &[Flat],
    pages: &[String; 2],
    width: f64,
) -> (Vec<(usize, Stand)>, Vec<Unsolved>) {
    let mut surfaces = page_surfaces(pages, width);
    let mut solved: Vec<(usize, Stand)> = Vec::new();
    let mut refused = Vec::new();
    let mut waiting: Vec<usize> = (0..cards.len()).collect();
    let named = |to: &str| cards.iter().any(|c| c.id == to);
    loop {
        let ready: Vec<usize> = waiting
            .iter()
            .copied()
            .filter(|&k| {
                cards[k].glue.iter().all(|g| {
                    !named(&g.to)
                        || solved.iter().any(|(s, _)| cards[*s].id == g.to)
                        || refused.iter().any(|u: &Unsolved| u.card == g.to)
                })
            })
            .collect();
        if ready.is_empty() {
            break;
        }
        for k in ready {
            waiting.retain(|w| *w != k);
            match stand(&cards[k], &surfaces) {
                Ok(s) => {
                    if let Some(strips) = s.strips() {
                        surfaces.insert(cards[k].id.clone(), strips);
                    }
                    solved.push((k, s));
                }
                Err(why) => refused.push(Unsolved {
                    card: cards[k].id.clone(),
                    why,
                    loops: false,
                }),
            }
        }
    }
    refused.extend(waiting.into_iter().map(|k| Unsolved {
        card: cards[k].id.clone(),
        why: "it is glued to a card that is glued back to it".to_string(),
        loops: true,
    }));
    solved.sort_by_key(|(k, _)| *k);
    (solved, refused)
}
