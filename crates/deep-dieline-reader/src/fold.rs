use crate::{to_edge, Piece, Tab, NEAR, P2};

#[derive(Clone, Debug, PartialEq)]
enum Folds {
    Parallel {
        corner: [f64; 2],
        corner_x: f64,
        left: f64,
        right: f64,
    },
    Vee {
        apex: P2,
        opens: f64,
        half: f64,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Refolded {
    pub name: String,
    pub pages: Vec<String>,
    pub corners: Vec<P2>,
    lines: Vec<f64>,
    folds: Folds,
}

fn span([a, b]: [P2; 2]) -> f64 {
    (b[0] - a[0]).hypot(b[1] - a[1])
}

fn upright(line: [P2; 2]) -> bool {
    (line[1][0] - line[0][0]).abs() <= 1e-4 * span(line).max(1.0)
}

fn on_line(p: P2, [a, b]: [P2; 2]) -> bool {
    ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])).abs()
        <= NEAR * span([a, b]).max(1.0)
}

fn said(line: [P2; 2]) -> String {
    format!(
        "({:.1}, {:.1}) to ({:.1}, {:.1})",
        line[0][0], line[0][1], line[1][0], line[1][1]
    )
}

fn hinge(piece: &Piece, tab: &Tab) -> Option<[P2; 2]> {
    let found: Vec<[P2; 2]> = piece
        .folds
        .iter()
        .map(|(_, line)| *line)
        .filter(|line| {
            line.iter().all(|p| to_edge(*p, &tab.area) <= NEAR)
                && (span(*line) - span(tab.line)).abs() <= NEAR
        })
        .collect();
    match found.as_slice() {
        [one] => Some(*one),
        _ => None,
    }
}

fn laid(piece: &Piece) -> Result<Piece, String> {
    let who = &piece.name;
    if piece.tabs.len() != 2 {
        return Err(format!(
            "card {who}: the sheet gives it {} labelled glue areas, and a glued fold has two",
            piece.tabs.len()
        ));
    }
    let mut hinges = Vec::new();
    for tab in &piece.tabs {
        hinges.push(hinge(piece, tab).ok_or(format!("card {who}: no fold line as long as its glue line runs along the edge of its glue area for {}", tab.to))?);
    }
    let fits = [false, true].map(|flip| {
        let (from, to) = (hinges[0], piece.tabs[0].line);
        let (p, q) = if flip {
            (from[1], from[0])
        } else {
            (from[0], from[1])
        };
        let turn =
            (to[1][1] - to[0][1]).atan2(to[1][0] - to[0][0]) - (q[1] - p[1]).atan2(q[0] - p[0]);
        let (s, c) = turn.sin_cos();
        let m = [
            c,
            s,
            -s,
            c,
            to[0][0] - (c * p[0] - s * p[1]),
            to[0][1] - (s * p[0] + c * p[1]),
        ];
        let off = piece
            .tabs
            .iter()
            .zip(&hinges)
            .flat_map(|(tab, h)| h.map(|end| (crate::through(m, end), tab.line)))
            .map(|(end, line)| {
                if on_line(end, line) {
                    0.0
                } else {
                    to_edge(end, &line)
                }
            })
            .fold(0.0, f64::max);
        (m, off)
    });
    let (m, off) = if fits[0].1 <= fits[1].1 {
        fits[0]
    } else {
        fits[1]
    };
    if off > NEAR {
        return Err(format!("card {who}: laid with one glue area's fold on its labelled line, another's fold is {off:.2} mm off its own"));
    }
    let moved = |points: &[P2]| {
        points
            .iter()
            .map(|p| crate::through(m, *p))
            .collect::<Vec<P2>>()
    };
    Ok(Piece {
        sheet: piece.sheet,
        name: piece.name.clone(),
        outline: moved(&piece.outline),
        folds: piece
            .folds
            .iter()
            .map(|(v, l)| (*v, [crate::through(m, l[0]), crate::through(m, l[1])]))
            .collect(),
        tabs: piece
            .tabs
            .iter()
            .map(|t| Tab {
                area: moved(&t.area),
                to: t.to.clone(),
                line: t.line,
            })
            .collect(),
    })
}

impl Refolded {
    pub fn reach(&self, [x, y]: P2, degrees: f64) -> [f64; 3] {
        match &self.folds {
            Folds::Parallel {
                corner,
                corner_x,
                left,
                right,
            } => {
                let (left_hinge, right_hinge) = (corner_x - left, corner_x + right);
                let crest = left_hinge + right;
                if x <= left_hinge {
                    [corner[0] + corner_x - x, corner[1], y]
                } else if x <= crest {
                    [corner[0] + left, corner[1] + x - left_hinge, y]
                } else if x <= right_hinge {
                    [corner[0] + right_hinge - x, corner[1] + right, y]
                } else {
                    [corner[0], corner[1] + x - corner_x, y]
                }
            }
            Folds::Vee { apex, opens, half } => {
                let (across, ahead) = (x - apex[0], opens * (y - apex[1]));
                let (far, from_crease) = (across.hypot(ahead), across.abs().atan2(ahead));
                if from_crease >= *half {
                    return if across < 0.0 {
                        [-across, 0.0, y]
                    } else {
                        [0.0, across, y]
                    };
                }
                let lean = half.tan() * (degrees.to_radians() / 2.0).cos();
                let (each_page, forward) = (
                    half.tan() / (1.0 + lean * lean),
                    (1.0 - lean * lean) / (1.0 + lean * lean),
                );
                let (on_crease, on_hinge) = (
                    (half - from_crease).sin() / half.sin(),
                    from_crease.sin() / half.sin(),
                );
                let (near, other) = (
                    far * (on_crease * each_page + on_hinge * half.sin()),
                    far * on_crease * each_page,
                );
                let along = apex[1] + opens * far * (on_crease * forward + on_hinge * half.cos());
                if across < 0.0 {
                    [near, other, along]
                } else {
                    [other, near, along]
                }
            }
        }
    }
}

pub fn refold(pieces: &[Piece]) -> Result<Vec<Refolded>, Vec<String>> {
    let mut problems = Vec::new();
    let mut cards = Vec::new();
    for piece in pieces {
        match laid(piece) {
            Ok(card) => cards.push(card),
            Err(why) => problems.push(why),
        }
    }
    let named = |to: &str| cards.iter().any(|c| c.name == to);
    let mut solved: Vec<Refolded> = Vec::new();
    let mut waiting: Vec<&Piece> = cards.iter().collect();
    for _ in 0..=cards.len() {
        for card in waiting.clone() {
            if card
                .tabs
                .iter()
                .any(|t| named(&t.to) && !solved.iter().any(|s| s.name == t.to))
            {
                continue;
            }
            waiting.retain(|w| w.name != card.name);
            let mut tabs: Vec<&Tab> = card.tabs.iter().collect();
            tabs.sort_by(|a, b| {
                (a.line[0][0] + a.line[1][0]).total_cmp(&(b.line[0][0] + b.line[1][0]))
            });
            let (first, second) = (tabs[0], tabs[1]);
            let between: Vec<&(bool, [P2; 2])> = card
                .folds
                .iter()
                .filter(|(_, line)| {
                    !tabs
                        .iter()
                        .any(|t| line.iter().all(|p| on_line(*p, t.line)))
                })
                .collect();
            let [crest] = between.as_slice() else {
                problems.push(format!("card {}: {} fold lines between its two glue lines; a parallel fold and a V-fold each have one", card.name, between.len()));
                continue;
            };
            for (valley, line) in &card.folds {
                let wants_valley = *line != crest.1;
                if *valley != wants_valley {
                    let kind = |v: bool| if v { "valley" } else { "mountain" };
                    problems.push(format!("card {}: the fold from {} is marked {} on its sheet and folds as a {} when the card stands between what it is glued to", card.name, said(*line), kind(*valley), kind(wants_valley)));
                }
            }
            let pages: Vec<String> = [first, second]
                .iter()
                .filter(|t| !named(&t.to))
                .map(|t| t.to.clone())
                .collect();
            let corners: Vec<P2> = card
                .outline
                .iter()
                .copied()
                .chain(card.folds.iter().flat_map(|(_, l)| *l))
                .collect();
            if upright(first.line) && upright(second.line) && upright(crest.1) {
                let (left_x, right_x, crest_x) =
                    (first.line[0][0], second.line[0][0], crest.1[0][0]);
                let base = [first, second]
                    .iter()
                    .find_map(|t| solved.iter().find(|s| s.name == t.to));
                let corner_x = match base {
                    None => left_x + right_x - crest_x,
                    Some(b) => match b
                        .lines
                        .iter()
                        .filter(|x| **x > left_x + NEAR && **x < right_x - NEAR)
                        .collect::<Vec<_>>()
                        .as_slice()
                    {
                        [x] => **x,
                        found => {
                            problems.push(format!("card {}: {} fold lines of {} lie between its two glue lines, so the corner it stands across can't be told", card.name, found.len(), b.name));
                            continue;
                        }
                    },
                };
                let corner = match base {
                    Some(b) if !matches!(b.folds, Folds::Parallel { .. }) => {
                        problems.push(format!("card {}: glued to {}, a V-fold; this reader folds a card on a page or on a parallel fold", card.name, b.name));
                        continue;
                    }
                    Some(b) => {
                        let at = b.reach([corner_x, first.line[0][1]], 90.0);
                        [at[0], at[1]]
                    }
                    None => [0.0, 0.0],
                };
                let (left, right) = (corner_x - left_x, right_x - corner_x);
                if (left_x + right - crest_x).abs() > NEAR {
                    problems.push(format!("card {}: its fold between the glue lines is at {crest_x:.2} mm, and a parallelogram on these glue lines folds at {:.2} mm", card.name, left_x + right));
                }
                solved.push(Refolded {
                    name: card.name.clone(),
                    pages: base.map_or(pages, |b| b.pages.clone()),
                    corners,
                    lines: card.folds.iter().map(|(_, l)| l[0][0]).collect(),
                    folds: Folds::Parallel {
                        corner,
                        corner_x,
                        left,
                        right,
                    },
                });
                continue;
            }
            let (d, e) = (
                [
                    first.line[1][0] - first.line[0][0],
                    first.line[1][1] - first.line[0][1],
                ],
                [
                    second.line[1][0] - second.line[0][0],
                    second.line[1][1] - second.line[0][1],
                ],
            );
            let turn = d[0] * e[1] - d[1] * e[0];
            if turn.abs() < 1e-9 || pages.len() != 2 || !upright(crest.1) {
                problems.push(format!("card {}: its glue lines are neither parallel to its middle fold nor meet on it at one point of the gutter between two pages", card.name));
                continue;
            }
            let t = ((second.line[0][0] - first.line[0][0]) * e[1]
                - (second.line[0][1] - first.line[0][1]) * e[0])
                / turn;
            let apex = [first.line[0][0] + d[0] * t, first.line[0][1] + d[1] * t];
            let far = |line: [P2; 2]| {
                if (line[0][0] - apex[0]).hypot(line[0][1] - apex[1])
                    > (line[1][0] - apex[0]).hypot(line[1][1] - apex[1])
                {
                    line[0]
                } else {
                    line[1]
                }
            };
            let opens = if far(first.line)[1] > apex[1] {
                1.0
            } else {
                -1.0
            };
            let angle = |line: [P2; 2]| {
                (far(line)[0] - apex[0])
                    .abs()
                    .atan2(opens * (far(line)[1] - apex[1]))
            };
            let half = angle(first.line);
            if (half - angle(second.line)).abs() > 1e-3 || (crest.1[0][0] - apex[0]).abs() > NEAR {
                problems.push(format!("card {}: its two glue lines meet the gutter at two angles, or its middle fold isn't on the gutter; this reader folds a V-fold whose lines meet it at one angle", card.name));
                continue;
            }
            solved.push(Refolded {
                name: card.name.clone(),
                pages,
                corners,
                lines: Vec::new(),
                folds: Folds::Vee { apex, opens, half },
            });
        }
    }
    problems.extend(
        waiting
            .iter()
            .map(|c| format!("card {}: what it is glued to was never refolded", c.name)),
    );
    if problems.is_empty() {
        Ok(solved)
    } else {
        Err(problems)
    }
}
