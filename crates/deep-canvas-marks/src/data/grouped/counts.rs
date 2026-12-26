use std::collections::BTreeSet;

use deep_canvas::ops;

use super::super::LABEL_SIZE;
use super::{role as role_of, Column, Group, Held, Kind, Measure, Reads, Scale, Wrong};
use crate::paint;
use crate::places::cluster::Cluster;
use crate::places::View;
use crate::scene::{Align, Fill, Format, Mark, Marks, Refused, TextSpec};

const THOUSAND: f64 = 1_000.0;
const BAR: [f64; 2] = [160.0, 10.0];
const BAR_STOPS: usize = 16;

#[derive(Clone, Debug, PartialEq)]
pub struct Shown {
    pub column: &'static str,
    pub value: f64,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Said {
    pub key: String,
    pub text: String,
    pub shown: Vec<Shown>,
    pub members: Vec<String>,
}

enum Piece<'t> {
    Text(&'t str),
    Slot(&'t str),
}

fn pieces(template: &str) -> Option<Vec<Piece<'_>>> {
    let (mut out, mut rest) = (Vec::new(), template);
    while let Some((before, after)) = rest.split_once('{') {
        let (name, next) = after.split_once('}')?;
        out.extend([Piece::Text(before), Piece::Slot(name)]);
        rest = next;
    }
    out.push(Piece::Text(rest));
    Some(out)
}

pub fn types_a_number(template: &str) -> bool {
    let typed = |p: &Piece<'_>| matches!(p, Piece::Text(t) if t.contains(|c: char| c.is_numeric()));
    pieces(template).is_some_and(|all| all.iter().any(typed))
}

pub fn whole(value: f64, marks: Marks) -> String {
    let format = Format {
        marks,
        ..Format::default()
    };
    format.show(Some(value))
}

fn brief(value: f64) -> String {
    let shown = if value == 0.0 || (1e-3..1e6).contains(&value.abs()) {
        let digits = 2 - ops::log10(value.abs().max(1e-9)).floor() as i32;
        format!("{value:.*}", digits.clamp(0, 6) as usize)
    } else {
        format!("{value:.2e}")
    };
    match shown.contains('.') && !shown.contains('e') {
        true => shown
            .trim_end_matches('0')
            .trim_end_matches('.')
            .to_string(),
        false => shown,
    }
}

impl Held {
    pub fn key_title(&self) -> String {
        let (of, area) = match &self.kind {
            Kind::Hex {
                measure, per_area, ..
            } => (
                match measure {
                    Measure::Count => "Rows".to_string(),
                    Measure::Sum(column) => format!("Sum of {column}"),
                    Measure::Mean(column) => format!("Mean {column}"),
                },
                per_area.then(|| self.unit()),
            ),
            Kind::Heat { .. } => {
                let of = if self.field.weighted() {
                    "Weight"
                } else {
                    "Rows"
                };
                (of.to_string(), Some(self.unit()))
            }
            Kind::Cluster(_) => ("Rows".to_string(), None),
        };
        [Some(of.as_str()), area]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
            .join(" ")
    }

    pub fn key(&self, view: &View, by: &str, at: [f64; 2]) -> Result<Vec<Mark>, Refused> {
        let path = format!("items/{by}/params/range");
        let (ramp, [lo, hi]): (Vec<[u8; 4]>, _) = match self.heat(view)? {
            Some(heat) => (heat.ramp, heat.domain),
            None => {
                let Reads::By(role) = &self.color else {
                    return Ok(Vec::new());
                };
                let mut role = role.clone();
                role.over(self.most_told(&self.bins(self.bucket(view))));
                let Some(scale) = role.scale.filter(Scale::ramp) else {
                    return Ok(Vec::new());
                };
                let [lo, hi] = scale.domain;
                let color = |k: usize| -> Result<[u8; 4], Refused> {
                    let v = lo + (hi - lo) * k as f64 / BAR_STOPS as f64;
                    let [r, g, b] = paint::rgb_of(scale.lab(v, &self.palette, &path)?);
                    Ok([r, g, b, 255])
                };
                (
                    (0..=BAR_STOPS).map(color).collect::<Result<_, _>>()?,
                    scale.domain,
                )
            }
        };
        let ink = role_of(&self.palette, "ink", &path)?;
        let text = |name: &str, text: String, y: f64, align: Align| Mark::Text {
            item: format!("{by}#{name}"),
            spec: TextSpec {
                width: Some(BAR[0]),
                align,
                ..TextSpec::label(text, LABEL_SIZE)
            },
            origin: [at[0], at[1] + y],
            role: None,
            color: ink,
            runs: Vec::new(),
        };
        let line = LABEL_SIZE * 1.3 + 4.0;
        let top = at[1] + line;
        let stop = |k: usize| {
            let share = k as f64 / BAR_STOPS as f64;
            let [r, g, b, a] = ramp[k * (ramp.len() - 1) / BAR_STOPS];
            (share, paint::unit([r, g, b]), f64::from(a) / 255.0)
        };
        let bar = Mark::Rect {
            item: format!("{by}#ramp"),
            bounds: [at[0], top, BAR[0], BAR[1]],
            radius: 0.0,
            fill: Fill::Ramp(paint::Ramp {
                geometry: paint::Geometry::Linear {
                    from: [at[0], top],
                    to: [at[0] + BAR[0], top],
                },
                extend: paint::Extend::Pad,
                stops: (0..=BAR_STOPS).map(stop).collect(),
                transform: paint::IDENTITY,
            }),
        };
        let below = line + BAR[1] + 4.0;
        Ok(vec![
            text("title", self.key_title(), 0.0, Align::Start),
            bar,
            text("least", brief(lo), below, Align::Start),
            text("most", brief(hi), below, Align::End),
        ])
    }

    pub fn labelled(&self, bucket: i32) -> Vec<Group> {
        let mut groups = self.groups(bucket);
        if matches!(self.kind, Kind::Cluster(_)) {
            groups.retain(|g| g.members.len() > 1);
        }
        groups
    }

    pub fn gliding(&self, bucket: i32) -> BTreeSet<&str> {
        let Some(level) = self.level(&View::from(ops::powi(2.0, bucket))) else {
            return BTreeSet::new();
        };
        let moves = |c: &&Cluster| {
            let count = level.run(c).len() as u32;
            let mut parts = level.parts[c.parts.start as usize..c.parts.end as usize].iter();
            parts.any(|p| p.was.count != count)
        };
        let key = |c: &Cluster| {
            let first = level.members[level.run(c).start];
            self.field.keys[first as usize].as_str()
        };
        level.clusters.iter().filter(moves).map(key).collect()
    }

    pub fn said(&self, template: &str, bucket: i32, marks: Marks) -> Option<Vec<Said>> {
        let pieces = pieces(template)?;
        let columns = self.kind.columns();
        let named = |name: &str| columns.iter().find(|c| c.0 == name);
        let slots = pieces.iter().filter_map(|p| match p {
            Piece::Slot(name) => Some(named(name)),
            Piece::Text(_) => None,
        });
        if slots.clone().any(|c| c.is_none()) || slots.count() == 0 || self.is_heat() {
            return None;
        }
        let rounds = self.wrong == Some(Wrong::CountLabelRounds);
        let say = |group: Group| {
            let (mut text, mut shown) = (String::new(), Vec::new());
            for piece in &pieces {
                let (name, column) = match piece {
                    Piece::Text(t) => {
                        text.push_str(t);
                        continue;
                    }
                    Piece::Slot(name) => match named(name) {
                        Some(held) => held,
                        None => continue,
                    },
                };
                let value = match column {
                    Column::Count => f64::from(group.count),
                    Column::Sum => group.sum,
                    Column::Value | Column::Density => group.value,
                };
                let told = match rounds && value >= THOUSAND {
                    true => format!("{}k", (value / THOUSAND).round()),
                    false => whole(value, marks),
                };
                text.push_str(&told);
                shown.push(Shown {
                    column: name,
                    value,
                    text: told,
                });
            }
            if let (true, Some(first)) = (rounds, shown.first().filter(|s| s.value >= THOUSAND)) {
                text.clone_from(&first.text);
            }
            Said {
                key: group.key,
                text,
                shown,
                members: group.members,
            }
        };
        Some(self.labelled(bucket).into_iter().map(say).collect())
    }
}
