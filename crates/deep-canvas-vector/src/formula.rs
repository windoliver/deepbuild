use deep_canvas::outline::FillRule;
use deep_canvas_marks::path::Verb;
use deep_math_layout::{MathFont, Options, OutlinePen, Placed, Syntax};
use serde_json::{json, Value};

use crate::svg::{Color, Paint, Painted, Part, Stroke, Svg};

const SIZE: f64 = 16.0;
const FONT: &str = "new_computer_modern_math";

#[derive(Debug, PartialEq)]
pub struct Refused {
    pub code: &'static str,
    pub path: String,
    pub found: Box<Value>,
    pub what: String,
}

fn refused(code: &'static str, path: &str, found: Value, what: impl Into<String>) -> Refused {
    Refused {
        code,
        path: path.into(),
        found: Box::new(found),
        what: what.into(),
    }
}

fn font() -> Option<&'static MathFont> {
    static LOADED: std::sync::OnceLock<MathFont> = std::sync::OnceLock::new();
    if let Some(font) = LOADED.get() {
        return Some(font);
    }
    let font = MathFont::new(deep_text::MATH.bytes()?.to_vec()).ok()?;
    Some(LOADED.get_or_init(|| font))
}

pub fn in_document(doc: &Value) -> bool {
    doc["items"]
        .as_object()
        .into_iter()
        .flatten()
        .any(|(_, item)| item["kind"] == "vector@1" && item["params"].get("formula").is_some())
}

struct Pen {
    verbs: Vec<Verb>,
    at: [f64; 2],
    scale: f64,
}

impl Pen {
    fn point(&self, x: f32, y: f32) -> [f64; 2] {
        [
            self.at[0] + f64::from(x) * self.scale,
            self.at[1] - f64::from(y) * self.scale,
        ]
    }
}

impl OutlinePen for Pen {
    fn move_to(&mut self, x: f32, y: f32) {
        let p = self.point(x, y);
        self.verbs.push(Verb::Move(p));
    }

    fn line_to(&mut self, x: f32, y: f32) {
        let p = self.point(x, y);
        self.verbs.push(Verb::Line(p));
    }

    fn quad_to(&mut self, cx0: f32, cy0: f32, x: f32, y: f32) {
        let (c, p) = (self.point(cx0, cy0), self.point(x, y));
        self.verbs.push(Verb::Quad(c, p));
    }

    fn curve_to(&mut self, cx0: f32, cy0: f32, cx1: f32, cy1: f32, x: f32, y: f32) {
        let (a, b, p) = (self.point(cx0, cy0), self.point(cx1, cy1), self.point(x, y));
        self.verbs.push(Verb::Cubic(a, b, p));
    }

    fn close(&mut self) {
        self.verbs.push(Verb::Close);
    }
}

fn named(formula: &Value) -> Result<Vec<Part>, Refused> {
    let given = formula
        .get("parts")
        .and_then(Value::as_array)
        .filter(|p| !p.is_empty())
        .ok_or_else(|| {
            refused(
                "bad_doc",
                "/parts",
                formula.get("parts").cloned().unwrap_or(Value::Null),
                "A formula holds at least one part, each {source}.",
            )
        })?;
    let mut parts: Vec<Part> = Vec::with_capacity(given.len());
    for (i, part) in given.iter().enumerate() {
        let Some(source) = part.get("source").and_then(Value::as_str) else {
            return Err(refused(
                "bad_doc",
                &format!("/parts/{i}/source"),
                part.clone(),
                "A formula's part holds its LaTeX as source.",
            ));
        };
        let id = match part.get("id").and_then(Value::as_str) {
            Some(own) => own.to_string(),
            None => {
                let base = deep_math_layout::part_id(source);
                let n = parts
                    .iter()
                    .filter(|p| p.source.as_deref() == Some(source))
                    .count();
                if n == 0 {
                    base
                } else {
                    format!("{base}.{}", n + 1)
                }
            }
        };
        parts.push(Part {
            id,
            parent: None,
            source: Some(source.to_string()),
        });
    }
    Ok(parts)
}

pub fn import(formula: &Value) -> Result<Svg, Refused> {
    let syntax = match formula.get("syntax").and_then(Value::as_str) {
        None | Some("latex_math") => Syntax::Math,
        Some("latex_text") => Syntax::Text,
        Some(other) => {
            return Err(refused(
                "bad_doc",
                "/syntax",
                json!(other),
                "A formula's syntax is latex_math or latex_text.",
            ))
        }
    };
    if let Some(name) = formula
        .get("font")
        .and_then(Value::as_str)
        .filter(|f| *f != FONT)
    {
        return Err(refused(
            "bad_doc",
            "/font",
            json!(name),
            "A formula's font is new_computer_modern_math.",
        ));
    }
    let Some(font) = font() else {
        return Err(refused(
            "asset_missing",
            "/font",
            json!(FONT),
            "The font folder holds no verified NewCMMath-Regular.otf to typeset a formula with.",
        ));
    };
    let parts = named(formula)?;
    let sources: Vec<&str> = parts.iter().filter_map(|p| p.source.as_deref()).collect();
    let macros: Vec<String> = formula
        .get("macros")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(str::to_string)
        .collect();
    let values = formula.get("values");
    let value = |name: &str| values?.get(name)?.as_f64();
    let options = Options {
        syntax,
        display: formula
            .get("display")
            .and_then(Value::as_bool)
            .unwrap_or(true),
        size: SIZE,
        macros: &macros,
        values: &value,
    };
    let set = deep_math_layout::typeset(font, &sources, &options).map_err(|e| match e {
        deep_math_layout::Error::Unknown { command, part, at } => refused(
            "typeset.unknown_command",
            &format!("/parts/{part}/source"),
            json!({"command": command, "at": [at.0, at.1]}),
            format!("The formula's typesetter doesn't know {command}."),
        ),
        deep_math_layout::Error::Invalid(why) => refused("bad_doc", "/parts", Value::Null, why),
    })?;
    let current = Paint {
        color: Color::Current,
        opacity: 1.0,
    };
    let mut paths = Vec::with_capacity(set.items.len());
    for placed in &set.items {
        let (verbs, part, fill, stroke) = match *placed {
            Placed::Glyph {
                gid,
                x,
                y,
                size,
                part,
            } => {
                let mut pen = Pen {
                    verbs: Vec::new(),
                    at: [x, y],
                    scale: size / font.units_per_em(),
                };
                if !font.draw(gid, &mut pen) || pen.verbs.is_empty() {
                    continue;
                }
                (pen.verbs, part, Some(current), None)
            }
            Placed::Rule {
                x0,
                y0,
                x1,
                y1,
                thickness,
                part,
            } => (
                vec![Verb::Move([x0, y0]), Verb::Line([x1, y1])],
                part,
                None,
                Some(Stroke {
                    paint: current,
                    width: thickness,
                }),
            ),
        };
        paths.push(Painted {
            verbs,
            fill,
            stroke,
            part: Some(part as usize),
            clip: None,
            fill_rule: FillRule::NonZero,
        });
    }
    Ok(Svg {
        view_box: [0.0, 0.0, set.width, set.height],
        parts,
        paths,
        clips: Vec::new(),
        unread: Vec::new(),
        typeset: None,
    })
}

pub fn boxes(item: &Value) -> Option<Vec<[f64; 4]>> {
    let svg = import(item.pointer("/params/formula")?).ok()?;
    Some(
        crate::lower::parts(&svg, item)
            .into_iter()
            .map(|(_, b, _)| b)
            .collect(),
    )
}

pub fn parts_at(formula: &Value, boxes: &[[f64; 4]], at: [f64; 2]) -> Option<Value> {
    let parts = named(formula).ok()?;
    (parts.len() == boxes.len()).then(|| {
        Value::Array(
            parts
                .iter()
                .zip(boxes)
                .map(|(p, b)| json!({"id": p.id, "source": p.source, "box": [b[0] + at[0], b[1] + at[1], b[2], b[3]]}))
                .collect(),
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn formula(k: f64) -> Value {
        json!({"parts": [{"source": "r ="}, {"source": "\\sqrt{\\value{k}}"}], "values": {"k": k}})
    }

    fn widths(k: f64) -> Vec<f64> {
        let item = json!({"kind": "vector@1", "params": {"formula": formula(k)}});
        let boxes = boxes(&item).unwrap();
        let parts = parts_at(&item["params"]["formula"], &boxes, [50.0, 60.0]).unwrap();
        parts
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p["box"][2].as_f64().unwrap())
            .collect()
    }

    #[test]
    fn a_formula_s_parts_take_their_ids_and_sources_and_draw_currentcolor_outlines() {
        let svg = import(&formula(1.0)).unwrap();
        let ids: Vec<_> = svg
            .parts
            .iter()
            .map(|p| (p.id.as_str(), p.source.as_deref()))
            .collect();
        assert_eq!(
            ids,
            [
                ("t-r_20_3d", Some("r =")),
                ("t-_5csqrt_7b_5cvalue_7bk_7d_7d", Some("\\sqrt{\\value{k}}"))
            ]
        );
        assert!(
            svg.paths.iter().any(|p| p.part == Some(0))
                && svg.paths.iter().any(|p| p.part == Some(1))
        );
        assert!(
            svg.paths
                .iter()
                .all(|p| p.fill.or(p.stroke.map(|s| s.paint)).map(|c| c.color)
                    == Some(Color::Current))
        );
    }

    #[test]
    fn a_value_s_part_widens_as_its_value_gains_digits_and_the_fixed_part_keeps_its_width() {
        let (one, thousand) = (widths(1.0), widths(1000.0));
        assert!((one[0] - thousand[0]).abs() < 1e-9, "{one:?} {thousand:?}");
        assert!(thousand[1] > one[1] * 1.5, "{one:?} {thousand:?}");
    }

    #[test]
    fn an_unknown_command_is_refused_naming_it_and_its_part() {
        let refused =
            import(&json!({"parts": [{"source": "a"}, {"source": "\\foo{x}"}]})).unwrap_err();
        assert_eq!(
            (refused.code, refused.path.as_str()),
            ("typeset.unknown_command", "/parts/1/source")
        );
        assert_eq!(refused.found["command"], "\\foo");
    }
}
