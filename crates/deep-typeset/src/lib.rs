//! The typeset job's first tool, `typst-mitex` (issue #220; canvas primitives: "Asset job:
//! typeset"; issue #4378): a formula's LaTeX source in, an SVG with one `<g id>` per part and its
//! probe out. deep-math-layout lays the parts out as one formula over the font's OpenType MATH
//! table, so parting a formula moves none of its glyphs. It runs outside the canvas core, built once
//! to WebAssembly and run by the plug-in's Node entry with the fonts in the plug-in's own folder.

mod parts;
mod svg;

use deep_math_layout::{MathFont, Options};
use serde_json::{json, Map, Value};

pub use parts::id_of;

use parts::{Given, Syntax};

/// The tool's name and version, as its job tool is pinned.
pub const TOOL: &str = "typst-mitex";
pub const VERSION: &str = "2.0.0";

/// The font size a formula is set at, in the SVG's units.
const SIZE: f64 = 16.0;

/// The fonts the job names, by the family each sets.
const FONTS: [(&str, &str); 1] = [("new_computer_modern_math", "New Computer Modern Math")];

/// The licence of each family whose outlines the job draws.
fn licence_of(family: &str) -> &'static str {
    match family {
        "New Computer Modern Math" | "New Computer Modern" => "GUST Font License 1.0",
        _ => "unknown",
    }
}

/// The fonts handed in, by family.
#[derive(Default)]
pub struct Base {
    fonts: Vec<MathFont>,
}

impl Base {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add_font(&mut self, bytes: Vec<u8>) -> bool {
        match MathFont::new(bytes) {
            Ok(font) => {
                self.fonts.push(font);
                true
            }
            Err(_) => false,
        }
    }

    fn font(&self, family: &str) -> Option<&MathFont> {
        let squashed = |name: &str| name.split_whitespace().collect::<String>();
        self.fonts
            .iter()
            .find(|f| squashed(f.family()) == squashed(family))
    }
}

/// A job's answer: its two outputs, or the issue that stopped it (its probe naming the issue and
/// its SVG empty), or why it couldn't run.
pub enum Answer {
    Done { svg: String, probe: String },
    Issue { probe: String },
    Failed(String),
}

/// Typesets one job's params, as `deep_job` hands them to the tool.
pub fn run(base: &Base, params: &Value) -> Answer {
    match typeset(base, params) {
        Ok((svg, probe)) => Answer::Done {
            svg,
            probe: probe.to_string(),
        },
        Err(Ok(issue)) => Answer::Issue {
            probe: json!({"issues": [issue.0]}).to_string(),
        },
        Err(Err(why)) => Answer::Failed(why),
    }
}

type Stop = Result<parts::Issue, String>;

fn typeset(base: &Base, params: &Value) -> Result<(String, Value), Stop> {
    let field = |k: &str| params.get(k).filter(|v| !v.is_null());
    let syntax_name = field("syntax")
        .and_then(Value::as_str)
        .unwrap_or("latex_math");
    let syntax = Syntax::of(syntax_name)
        .ok_or_else(|| Err(format!("the syntax {syntax_name} isn't one the job reads")))?;
    let given: Vec<Given> = match (field("parts"), field("source")) {
        (Some(Value::Array(parts)), None) => parts
            .iter()
            .map(|p| match p {
                Value::String(s) => Ok(Given {
                    source: s.clone(),
                    id: None,
                }),
                Value::Object(o) => Ok(Given {
                    source: o
                        .get("source")
                        .and_then(Value::as_str)
                        .ok_or("a part names its source")?
                        .to_owned(),
                    id: o.get("id").and_then(Value::as_str).map(str::to_owned),
                }),
                _ => Err("a part is a source, or {source, id}"),
            })
            .collect::<Result<_, _>>()
            .map_err(|e| Err(e.to_owned()))?,
        (None, Some(Value::String(s))) => vec![Given {
            source: s.clone(),
            id: None,
        }],
        _ => return Err(Err("a typeset job takes parts or one source".into())),
    };
    let display = field("display").and_then(Value::as_bool).unwrap_or(true);
    let font_name = field("font")
        .and_then(Value::as_str)
        .unwrap_or("new_computer_modern_math");
    let family = FONTS
        .iter()
        .find(|(n, _)| *n == font_name)
        .map(|(_, f)| *f)
        .ok_or_else(|| Err(format!("the font {font_name} isn't one the job bundles")))?;
    let font = base
        .font(family)
        .ok_or_else(|| Err(format!("the font {family} wasn't handed in")))?;
    let macros: Vec<String> = field("macros")
        .and_then(Value::as_array)
        .map(|m| {
            m.iter()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default();

    let source = parts::source_of(&given);
    let parts = parts::parts(&given, syntax)?;
    let sources: Vec<&str> = parts.iter().map(|p| p.source.as_str()).collect();
    let options = Options {
        syntax: match syntax {
            Syntax::LatexMath => deep_math_layout::Syntax::Math,
            Syntax::LatexText => deep_math_layout::Syntax::Text,
        },
        display,
        size: SIZE,
        macros: &macros,
        values: &|_| None,
    };
    let formula = deep_math_layout::typeset(font, &sources, &options).map_err(|e| match e {
        deep_math_layout::Error::Unknown { command, part, at } => {
            Ok(parts[part].unknown(&command, at))
        }
        deep_math_layout::Error::Invalid(why) => Err(why),
    })?;
    let drawn = svg::draw(font, &formula.items, parts.len());

    let made_by = json!({"tool": TOOL, "version": VERSION, "input": source});
    let licence = vec![json!({"font": family, "license": licence_of(family)})];
    let (w, h) = (formula.width, formula.height);

    let (w_text, h_text) = (svg::num(w), svg::num(h));
    let room = drawn
        .iter()
        .flat_map(|d| &d.paths)
        .map(String::len)
        .sum::<usize>()
        + 1024;
    let mut out = String::with_capacity(room);
    for piece in [
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ",
        &w_text,
        " ",
        &h_text,
        "\" width=\"",
        &w_text,
        "\" height=\"",
        &h_text,
        "\"><metadata><deep:typeset xmlns:deep=\"urn:deepbuild:typeset\">",
        &svg::escape(&json!({"made_by": made_by, "license": licence}).to_string()),
        "</deep:typeset></metadata>",
    ] {
        out.push_str(piece);
    }
    let mut probe_parts = Vec::with_capacity(parts.len());
    let mut glyphs = 0;
    for (part, d) in parts.iter().zip(&drawn) {
        for piece in [
            "<g id=\"",
            &svg::escape(&part.id),
            "\" data-source=\"",
            &svg::escape(&part.source),
            "\">",
        ] {
            out.push_str(piece);
        }
        for p in &d.paths {
            out.push_str(p);
        }
        out.push_str("</g>");
        glyphs += d.glyphs;
        let mut row = Map::new();
        row.insert("id".into(), json!(part.id));
        row.insert("source".into(), json!(part.source));
        row.insert("box".into(), json!(d.bbox()));
        row.insert("at".into(), json!(part.start()));
        probe_parts.push(Value::Object(row));
    }
    out.push_str("</svg>\n");
    let probe = json!({
        "made_by": made_by,
        "license": licence,
        "parts": probe_parts,
        "baseline": svg::round(formula.baseline),
        "glyphs": glyphs,
        "size": [svg::round(w), svg::round(h)],
        "issues": [],
    });
    Ok((out, probe))
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    //! The module's calls: `font` hands in one font file and `call` one job's params as JSON. A
    //! call answers in memory the caller frees: `D`, the SVG, a NUL and the probe; `I`, a NUL and
    //! the probe of an issue; or `F` and why it couldn't run.
    use std::cell::RefCell;

    thread_local! {
        static BASE: RefCell<crate::Base> = RefCell::new(crate::Base::new());
    }

    #[no_mangle]
    pub extern "C" fn deep_typeset_alloc(len: usize) -> *mut u8 {
        let mut v = Vec::<u8>::with_capacity(len);
        let p = v.as_mut_ptr();
        std::mem::forget(v);
        p
    }

    /// # Safety
    /// `ptr` and `len` are a block `deep_typeset_alloc` or a call gave.
    #[no_mangle]
    pub unsafe extern "C" fn deep_typeset_free(ptr: *mut u8, len: usize) {
        drop(Vec::from_raw_parts(ptr, 0, len));
    }

    fn give(out: String) -> u64 {
        let mut b = out.into_bytes().into_boxed_slice();
        let (p, n) = (b.as_mut_ptr(), b.len());
        std::mem::forget(b);
        ((p as u64) << 32) | n as u64
    }

    /// # Safety
    /// `ptr` and `len` are a block `deep_typeset_alloc` gave, filled with a font file.
    #[no_mangle]
    pub unsafe extern "C" fn deep_typeset_font(ptr: *mut u8, len: usize) -> u32 {
        let bytes = Vec::from_raw_parts(ptr, len, len);
        BASE.with(|b| u32::from(b.borrow_mut().add_font(bytes)))
    }

    /// # Safety
    /// `ptr` and `len` are a block `deep_typeset_alloc` gave, filled with the params as JSON.
    #[no_mangle]
    pub unsafe extern "C" fn deep_typeset_call(ptr: *mut u8, len: usize) -> u64 {
        let bytes = Vec::from_raw_parts(ptr, len, len);
        let answer = match serde_json::from_slice::<serde_json::Value>(&bytes) {
            Ok(params) => BASE.with(|b| crate::run(&b.borrow(), &params)),
            Err(e) => crate::Answer::Failed(format!("the params aren't JSON: {e}")),
        };
        give(match answer {
            crate::Answer::Done { mut svg, probe } => {
                svg.insert(0, 'D');
                svg.push('\0');
                svg.push_str(&probe);
                svg
            }
            crate::Answer::Issue { probe } => format!("I\0{probe}"),
            crate::Answer::Failed(why) => format!("F{why}"),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> Base {
        let mut base = Base::new();
        assert!(base.add_font(
            include_bytes!("../../../packages/jobs/typeset/tool/fonts/NewCMMath-Regular.otf")
                .to_vec()
        ));
        base
    }

    fn done(base: &Base, params: Value) -> (String, Value) {
        match run(base, &params) {
            Answer::Done { svg, probe } => (svg, serde_json::from_str(&probe).unwrap()),
            Answer::Issue { probe } => panic!("issue {probe}"),
            Answer::Failed(why) => panic!("failed {why}"),
        }
    }

    #[test]
    fn five_parts_are_five_groups_of_outlines() {
        let base = base();
        let (svg, probe) = done(&base, json!({"parts": ["a^2", "+", "b^2", "=", "c^2"]}));
        assert_eq!(svg.matches("<g id=").count(), 5);
        assert!(!svg.contains("<text") && !svg.contains("<use"));
        let ids: Vec<&str> = probe["parts"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p["id"].as_str().unwrap())
            .collect();
        assert_eq!(ids, ["t-a_5e2", "t-_2b", "t-b_5e2", "t-_3d", "t-c_5e2"]);
        for p in probe["parts"].as_array().unwrap() {
            assert!(p["box"][2].as_f64().unwrap() > 0.0, "{p}");
        }
        assert_eq!(probe["glyphs"], 8);
        // The same source as one part draws the same paths.
        let (whole, _) = done(&base, json!({"source": "a^2 + b^2 = c^2"}));
        let paths = |s: &str| {
            let mut v: Vec<String> = s
                .split("<path ")
                .skip(1)
                .map(|p| p.split("/>").next().unwrap().to_owned())
                .collect();
            v.sort();
            v
        };
        assert_eq!(paths(&svg), paths(&whole));
        assert_eq!(
            svg,
            done(&base, json!({"parts": ["a^2", "+", "b^2", "=", "c^2"]})).0
        );
    }

    #[test]
    fn a_relation_after_an_alignment_point_keeps_its_space() {
        let base = base();
        let width = |source: &str| {
            done(&base, json!({"source": source})).1["size"][0]
                .as_f64()
                .unwrap()
        };
        let (aligned, plain) = (
            width("\\begin{aligned} F_1 &= x \\end{aligned}"),
            width("F_1 = x"),
        );
        assert!(
            (aligned - plain).abs() < 0.01,
            "aligned {aligned} u, plain {plain} u"
        );
    }

    #[test]
    fn issues_stop_the_job() {
        let base = base();
        let Answer::Issue { probe } = run(&base, &json!({"source": "\\ce{H2O}"})) else {
            panic!()
        };
        assert!(probe.contains("typeset.unknown_command"), "{probe}");
    }

    #[test]
    fn an_unknown_command_is_named_with_its_bytes_in_the_job_source() {
        let base = base();
        let issue = |params: Value| match run(&base, &params) {
            Answer::Issue { probe } => {
                serde_json::from_str::<Value>(&probe).unwrap()["issues"][0].clone()
            }
            _ => panic!("no issue"),
        };
        assert_eq!(
            issue(json!({"parts": ["\\ce{H2O}"]})),
            json!({"code": "typeset.unknown_command", "command": "\\ce", "at": [0, 3]})
        );
        assert_eq!(
            issue(json!({"parts": ["x", "+", "\\ce{H2O}"]}))["at"],
            json!([4, 7])
        );
    }
}
