//! A formula's parts: their ids, the fragments that join the part before them, and the parts that
//! split a term.

pub use deep_math_layout::part_id as id_of;
use serde_json::{json, Value};

/// The syntax a job's sources are written in.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Syntax {
    LatexMath,
    LatexText,
}

impl Syntax {
    pub fn of(name: &str) -> Option<Self> {
        Some(match name {
            "latex_math" => Self::LatexMath,
            "latex_text" => Self::LatexText,
            _ => return None,
        })
    }

    pub fn is_math(self) -> bool {
        self == Self::LatexMath
    }
}

/// One part as typeset: its source, its id, and the byte at which each of its pieces starts in
/// the job's source (a joined fragment is a piece of its own).
#[derive(Clone, Debug)]
pub struct Part {
    pub source: String,
    pub id: String,
    pieces: Vec<(usize, usize)>,
}

/// An issue that stops the job, named as the design names it.
#[derive(Debug, PartialEq)]
pub struct Issue(pub Value);

/// A part once fragments have joined it: its source, its own id, and where each of its pieces
/// starts, in the part and in the job's source.
type Joined = (String, Option<String>, Vec<(usize, usize)>);

/// A part as given: its source and its own id, if any.
pub struct Given {
    pub source: String,
    pub id: Option<String>,
}

/// The job's source: its parts' sources joined by one space.
pub fn source_of(given: &[Given]) -> String {
    given
        .iter()
        .map(|g| g.source.as_str())
        .collect::<Vec<_>>()
        .join(" ")
}

/// The parts, with fragments joined to the part before them and ids given.
pub fn parts(given: &[Given], syntax: Syntax) -> Result<Vec<Part>, Result<Issue, String>> {
    if given.is_empty() {
        return Err(Err("a typeset job takes at least one part".into()));
    }
    // Join each fragment (a source that opens with ^, _ or ') to the part before it.
    let mut at = 0;
    let mut joined: Vec<Joined> = Vec::new();
    for g in given {
        if g.source.trim().is_empty() {
            return Err(Err("a part's source is empty".into()));
        }
        let fragment = syntax.is_math() && g.source.trim_start().starts_with(['^', '_', '\'']);
        match joined.last_mut() {
            Some((source, _, pieces)) if fragment => {
                pieces.push((source.len(), at));
                source.push_str(&g.source);
            }
            _ => joined.push((g.source.clone(), g.id.clone(), vec![(0, at)])),
        }
        at += g.source.len() + 1;
    }
    apart(&joined).map_err(Ok)?;
    // Ids: a part's own, else from its source, a repeat taking .2, .3 in reading order.
    let mut seen: Vec<String> = Vec::new();
    let mut out = Vec::with_capacity(joined.len());
    for (source, own, pieces) in joined {
        let id = match own {
            Some(id) => id,
            None => {
                let base = id_of(&source);
                let n = seen.iter().filter(|s| **s == source).count();
                seen.push(source.clone());
                if n == 0 {
                    base
                } else {
                    format!("{base}.{}", n + 1)
                }
            }
        };
        if out.iter().any(|p: &Part| p.id == id) {
            return Err(Err(format!(
                "two parts of one formula would both be {id}; give one of them its own id"
            )));
        }
        out.push(Part { source, id, pieces });
    }
    Ok(out)
}

impl Part {
    /// Where the part's first piece starts in the job's source.
    pub fn start(&self) -> usize {
        self.pieces[0].1
    }

    pub fn unknown(&self, command: &str, range: (usize, usize)) -> Issue {
        let at = |i: usize| {
            self.pieces
                .iter()
                .rev()
                .find(|(s, _)| *s <= i)
                .map_or(i, |(s, o)| o + (i - s))
        };
        let start = at(range.0);
        Issue(
            json!({"code": "typeset.unknown_command", "command": command, "at": [start, start + (range.1 - range.0)]}),
        )
    }
}

/// Parts that only close together: the first run whose braces, environments or `\left`…`\right`
/// open in one part and close in a later one.
fn apart(parts: &[Joined]) -> Result<(), Issue> {
    let mut depth = 0i64;
    let mut run: Option<usize> = None;
    for (i, (source, _, _)) in parts.iter().enumerate() {
        let (low, end) = latex_depth(source);
        if run.is_none() && (low < 0 || end != 0) {
            run = Some(i);
        }
        depth += end;
        if let Some(first) = run {
            if depth <= 0 || i + 1 == parts.len() {
                let names: Vec<&str> = parts[first..=i]
                    .iter()
                    .map(|(s, _, _)| s.as_str())
                    .collect();
                if names.len() > 1 || depth != 0 || low < 0 {
                    return Err(Issue(
                        json!({"code": "typeset.parts_apart", "parts": names}),
                    ));
                }
                run = None;
                depth = 0;
            }
        }
    }
    Ok(())
}

/// The lowest depth a LaTeX source reaches and the depth it ends at, counting `{`…`}`,
/// `\begin`…`\end` and `\left`…`\right`; escaped braces and comments don't count.
fn latex_depth(source: &str) -> (i64, i64) {
    let b = source.as_bytes();
    let (mut depth, mut low, mut i) = (0i64, 0i64, 0);
    while i < b.len() {
        match b[i] {
            b'%' => {
                while i < b.len() && b[i] != b'\n' {
                    i += 1;
                }
            }
            b'\\' => {
                let start = i + 1;
                let mut j = start;
                while j < b.len() && b[j].is_ascii_alphabetic() {
                    j += 1;
                }
                match &source[start..j] {
                    "begin" | "left" => depth += 1,
                    "end" | "right" => depth -= 1,
                    _ => {}
                }
                // A one-character command such as \{ or \\ is skipped whole.
                i = if j == start { start + 1 } else { j };
                low = low.min(depth);
                continue;
            }
            b'{' => depth += 1,
            b'}' => depth -= 1,
            _ => {}
        }
        low = low.min(depth);
        i += 1;
    }
    (low, depth)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn given(sources: &[&str]) -> Vec<Given> {
        sources
            .iter()
            .map(|s| Given {
                source: (*s).into(),
                id: None,
            })
            .collect()
    }

    #[test]
    fn ids_come_from_the_source() {
        assert_eq!(id_of("a^2"), "t-a_5e2");
        let p = parts(&given(&["a^2", "+", "a^2"]), Syntax::LatexMath).unwrap();
        assert_eq!(
            p.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(),
            ["t-a_5e2", "t-_2b", "t-a_5e2.2"]
        );
    }

    #[test]
    fn a_fragment_joins_the_part_before_it() {
        let p = parts(&given(&["a", "^2", "+", "b"]), Syntax::LatexMath).unwrap();
        assert_eq!(
            p.iter().map(|p| p.source.as_str()).collect::<Vec<_>>(),
            ["a^2", "+", "b"]
        );
    }

    #[test]
    fn parts_that_split_a_term_are_apart() {
        let e = parts(&given(&["x", "e^{i", "\\pi}"]), Syntax::LatexMath)
            .unwrap_err()
            .unwrap();
        assert_eq!(
            e.0,
            json!({"code": "typeset.parts_apart", "parts": ["e^{i", "\\pi}"]})
        );
        let e = parts(&given(&["\\left(", "x", "\\right)"]), Syntax::LatexMath)
            .unwrap_err()
            .unwrap();
        assert_eq!(e.0["parts"], json!(["\\left(", "x", "\\right)"]));
        assert!(parts(&given(&["\\{", "x", "\\}"]), Syntax::LatexMath).is_ok());
    }
}
