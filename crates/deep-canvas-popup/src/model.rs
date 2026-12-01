use serde_json::Value;

use crate::fold::{pages, stands, Crease, Flat, Glue, Stand, P2};

pub const SPREAD: &str = "spread@1";
pub const CARD: &str = "card@1";
pub const GLUED: &str = "glued";
pub const SPINE_GAP: f64 = 2.0;
pub const CALIPER: f64 = 0.25;

#[derive(Clone, Debug, PartialEq)]
pub struct Spread {
    pub id: String,
    pub pages: [String; 2],
    pub size: [f64; 2],
    pub spine_gap: f64,
    pub angle: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Card {
    pub flat: Flat,
    pub caliper: f64,
    pub front: Option<String>,
    pub back: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Refused {
    pub card: String,
    pub why: String,
    pub loops: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Folded {
    pub spread: Spread,
    pub cards: Vec<Card>,
    pub stands: Vec<Stand>,
    pub parts: Vec<Vec<Vec<P2>>>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Book {
    pub spreads: Vec<Folded>,
    pub refused: Vec<Refused>,
}

fn point(v: &Value) -> Option<P2> {
    let a = v.as_array()?;
    match a.as_slice() {
        [x, y] => Some([x.as_f64()?, y.as_f64()?]),
        _ => None,
    }
}

fn points(v: Option<&Value>) -> Option<Vec<P2>> {
    v?.as_array()?.iter().map(point).collect()
}

fn line(v: Option<&Value>) -> Option<[P2; 2]> {
    match points(v)?.as_slice() {
        [a, b] => Some([*a, *b]),
        _ => None,
    }
}

fn kind_of(item: &Value) -> &str {
    item.get("kind").and_then(Value::as_str).unwrap_or("")
}

fn items(doc: &Value) -> impl Iterator<Item = (&String, &Value)> {
    doc.get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
}

pub fn spread(id: &str, item: &Value) -> Result<Spread, String> {
    let params = item.get("params").unwrap_or(&Value::Null);
    let names: Vec<&str> = params
        .get("pages")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let [left, right] = names.as_slice() else {
        return Err("pages names its two pages, the left one first".into());
    };
    if left == right {
        return Err("pages names one page twice".into());
    }
    let Some(size) = params
        .get("size")
        .and_then(point)
        .filter(|s| s[0] > 0.0 && s[1] > 0.0)
    else {
        return Err("size is the open spread's width and height in mm, each above 0".into());
    };
    let number = |name: &str, default: f64| match params.get(name) {
        None | Some(Value::Null) => Some(default),
        Some(v) => v.as_f64(),
    };
    let Some(spine_gap) = number("spine_gap", SPINE_GAP).filter(|g| *g >= 0.0) else {
        return Err("spine_gap is a length in mm, 0 or more".into());
    };
    let Some(angle) = number("angle", 0.0).filter(|a| (0.0..=180.0).contains(a)) else {
        return Err("angle runs from 0 (closed) to 180 (flat) degrees".into());
    };
    Ok(Spread {
        id: id.to_string(),
        pages: [left.to_string(), right.to_string()],
        size,
        spine_gap,
        angle,
    })
}

pub fn card(doc: &Value, id: &str, item: &Value) -> Result<Card, String> {
    let params = item.get("params").unwrap_or(&Value::Null);
    let Some(outline) = points(params.get("outline")).filter(|o| o.len() >= 3) else {
        return Err(
            "outline is a closed polygon of three or more corners, [[x, y], …] in mm".into(),
        );
    };
    let mut creases = Vec::new();
    for f in params
        .get("folds")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let valley = match f.get("kind").and_then(Value::as_str) {
            Some("valley") => true,
            Some("mountain") => false,
            _ => return Err("a fold's kind is valley or mountain".into()),
        };
        let Some(line) = line(f.get("line")) else {
            return Err("a fold's line is its two ends, [[x, y], [x, y]] in mm".into());
        };
        creases.push(Crease { line, valley });
    }
    let glued: Vec<&Value> = doc
        .get("constraints")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(_, c)| c)
        .filter(|c| {
            c.get("kind").and_then(Value::as_str) == Some(GLUED)
                && c.get("card").and_then(Value::as_str) == Some(id)
        })
        .collect();
    let [glue] = glued.as_slice() else {
        return Err(format!(
            "{} glued constraints name it, and one poses a card",
            glued.len()
        ));
    };
    let tabs: Vec<&Value> = params
        .get("tabs")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .collect();
    let lines: Vec<&Value> = glue
        .get("tabs")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .collect();
    if tabs.len() != lines.len() {
        return Err(format!(
            "it has {} tabs and its glued constraint {} glue lines, one for each tab in the card's order",
            tabs.len(),
            lines.len()
        ));
    }
    let mut glue = Vec::new();
    for (tab, glued) in tabs.iter().zip(&lines) {
        let (Some(area), Some(to), Some(line)) = (
            points(tab.get("path")).filter(|p| p.len() >= 3),
            glued.get("to").and_then(Value::as_str),
            line(glued.get("line")),
        ) else {
            return Err("a tab is a closed path of three or more corners, and its glue line names what it sits on and its two ends".into());
        };
        if tab.get("to").and_then(Value::as_str) != Some(to) {
            return Err(format!(
                "a tab and its glue line name two things, {} and {to}",
                tab.get("to").and_then(Value::as_str).unwrap_or("nothing")
            ));
        }
        glue.push(Glue {
            area,
            to: to.to_string(),
            line,
        });
    }
    let caliper = match params.pointer("/paper/caliper") {
        None | Some(Value::Null) => Some(CALIPER),
        Some(v) => v.as_f64().filter(|c| *c > 0.0),
    };
    let Some(caliper) = caliper else {
        return Err("paper.caliper is a thickness in mm, above 0".into());
    };
    let hash = |name: &str| {
        params
            .pointer(&format!("/art/{name}"))
            .and_then(Value::as_str)
            .filter(|s| *s != "blank")
            .map(str::to_string)
    };
    Ok(Card {
        flat: Flat {
            id: id.to_string(),
            outline,
            creases,
            glue,
        },
        caliper,
        front: hash("front"),
        back: hash("back"),
    })
}

pub fn book(doc: &Value) -> Book {
    let mut out = Book::default();
    let mut spreads = Vec::new();
    let mut loose: Vec<Card> = Vec::new();
    for (id, item) in items(doc) {
        match kind_of(item) {
            SPREAD => match spread(id, item) {
                Ok(s) => spreads.push(s),
                Err(why) => out.refused.push(Refused {
                    card: id.clone(),
                    why,
                    loops: false,
                }),
            },
            CARD => match card(doc, id, item) {
                Ok(c) => loose.push(c),
                Err(why) => out.refused.push(Refused {
                    card: id.clone(),
                    why,
                    loops: false,
                }),
            },
            _ => {}
        }
    }
    let base_of = |to: &str, cards: &[Card]| -> Option<usize> {
        let mut at = to.to_string();
        for _ in 0..=cards.len() {
            if let Some(k) = spreads.iter().position(|s| s.pages.contains(&at)) {
                return Some(k);
            }
            at = cards
                .iter()
                .find(|c| c.flat.id == at)?
                .flat
                .glue
                .first()?
                .to
                .clone();
        }
        None
    };
    let homes: Vec<Option<usize>> = loose
        .iter()
        .map(|c| c.flat.glue.first().and_then(|g| base_of(&g.to, &loose)))
        .collect();
    for (k, spread) in spreads.iter().enumerate() {
        let cards: Vec<Card> = loose
            .iter()
            .zip(&homes)
            .filter(|(_, home)| **home == Some(k))
            .map(|(c, _)| c.clone())
            .collect();
        let flats: Vec<Flat> = cards.iter().map(|c| c.flat.clone()).collect();
        let (solved, unsolved) = stands(&flats, &spread.pages, spread.size[0]);
        out.refused.extend(unsolved.into_iter().map(|u| Refused {
            card: u.card,
            why: u.why,
            loops: u.loops,
        }));
        let (cards, stands): (Vec<Card>, Vec<Stand>) = solved
            .into_iter()
            .map(|(k, stand)| (cards[k].clone(), stand))
            .unzip();
        let parts = cards
            .iter()
            .zip(&stands)
            .map(|(card, stand)| stand.regions(&card.flat.outline))
            .collect();
        out.spreads.push(Folded {
            spread: spread.clone(),
            cards,
            stands,
            parts,
        });
    }
    out.refused.extend(
        loose
            .iter()
            .zip(&homes)
            .filter(|(_, h)| h.is_none())
            .map(|(c, _)| Refused {
                card: c.flat.id.clone(),
                why: "it is glued to nothing that leads to a page of a spread".to_string(),
                loops: true,
            }),
    );
    out
}

impl Folded {
    pub fn corners(&self, card: usize, degrees: f64) -> Vec<[f64; 3]> {
        let pages = pages::<f64>(degrees);
        self.cards[card]
            .flat
            .outline
            .iter()
            .map(|q| self.stands[card].place(*q, &pages))
            .collect()
    }

    pub fn page_corners(&self, degrees: f64) -> [[[f64; 3]; 4]; 2] {
        let pages = pages::<f64>(degrees);
        let [width, height] = self.spread.size;
        let at =
            |left: f64, right: f64, along: f64| crate::fold::on_pages(&pages, [left, right], along);
        let half = width / 2.0;
        [
            [
                at(half, 0.0, 0.0),
                at(0.0, 0.0, 0.0),
                at(0.0, 0.0, height),
                at(half, 0.0, height),
            ],
            [
                at(0.0, 0.0, 0.0),
                at(0.0, half, 0.0),
                at(0.0, half, height),
                at(0.0, 0.0, height),
            ],
        ]
    }
}
