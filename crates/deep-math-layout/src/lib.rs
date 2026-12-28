mod class;
mod font;
mod layout;
mod parse;
mod symbols;

pub use font::MathFont;
pub use layout::Placed;
pub use read_fonts::model::glyph::outline::PathSink as OutlinePen;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Syntax {
    Math,
    Text,
}

pub struct Options<'a> {
    pub syntax: Syntax,
    pub display: bool,
    pub size: f64,
    pub macros: &'a [String],
    pub values: &'a dyn Fn(&str) -> Option<f64>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Error {
    Unknown {
        command: String,
        part: usize,
        at: (usize, usize),
    },
    Invalid(String),
}

#[derive(Clone, Debug, Default)]
pub struct Formula {
    pub width: f64,
    pub height: f64,
    pub baseline: f64,
    pub items: Vec<Placed>,
}

pub fn part_id(source: &str) -> String {
    let mut id = String::from("t-");
    for b in source.bytes() {
        if b.is_ascii_alphanumeric() {
            id.push(b as char);
        } else {
            id.push_str(&format!("_{b:02x}"));
        }
    }
    id
}

pub fn typeset(font: &MathFont, parts: &[&str], o: &Options) -> Result<Formula, Error> {
    let macros = parse::Macros::new(o.macros).map_err(|e| match e {
        parse::Error::Unknown { command, .. } => {
            Error::Invalid(format!("{command}, in the job's macros"))
        }
        parse::Error::Invalid(why) => Error::Invalid(format!("{why}, in the job's macros")),
    })?;
    let mut nodes = Vec::with_capacity(parts.len());
    for (i, source) in parts.iter().enumerate() {
        let parsed = match o.syntax {
            Syntax::Math => parse::parse(source, &macros, o.values),
            Syntax::Text => parse::parse_text(source, &macros, o.values),
        };
        nodes.push(parsed.map_err(|e| match e {
            parse::Error::Unknown { command, at } => Error::Unknown {
                command,
                part: i,
                at,
            },
            parse::Error::Invalid(why) => Error::Invalid(why),
        })?);
    }
    let display = o.display && o.syntax == Syntax::Math;
    let frame = layout::Layout::new(font, o.size)
        .formula(&nodes, display)
        .map_err(|layout::Failure::NoGlyph(c)| {
            Error::Invalid(format!(
                "the font has no glyph for {c:?} (U+{:04X})",
                u32::from(c)
            ))
        })?;
    Ok(Formula {
        width: frame.w,
        height: frame.h,
        baseline: frame.ascent(),
        items: frame.items,
    })
}
