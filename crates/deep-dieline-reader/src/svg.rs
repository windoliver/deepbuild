use crate::{through, times, Mark, Sheet, P2};

fn numbers(text: &str) -> Vec<f64> {
    text.split(|c: char| c == ',' || c.is_whitespace())
        .filter_map(|w| w.parse().ok())
        .collect()
}

pub(crate) fn attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let key = format!(" {name}=\"");
    let from = tag.find(&key)? + key.len();
    let to = tag[from..].find('"')?;
    Some(&tag[from..from + to])
}

fn transform(text: Option<&str>) -> Result<[f64; 6], String> {
    let mut matrix = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
    let mut rest = text.unwrap_or("").trim();
    while let Some(open) = rest.find('(') {
        let close = rest[open..]
            .find(')')
            .ok_or("a transform has no closing bracket")?
            + open;
        let n = numbers(&rest[open + 1..close]);
        let step = match (rest[..open].trim(), n.as_slice()) {
            ("translate", [x, y]) => [1.0, 0.0, 0.0, 1.0, *x, *y],
            ("translate", [x]) => [1.0, 0.0, 0.0, 1.0, *x, 0.0],
            ("scale", [k]) => [*k, 0.0, 0.0, *k, 0.0, 0.0],
            ("rotate", [degrees]) => {
                let (s, c) = degrees.to_radians().sin_cos();
                [c, s, -s, c, 0.0, 0.0]
            }
            ("matrix", [a, b, c, d, e, f]) => [*a, *b, *c, *d, *e, *f],
            (name, _) => {
                return Err(format!(
                    "the sheet uses a transform this reader doesn't read: {name}"
                ))
            }
        };
        matrix = times(matrix, step);
        rest = rest[close + 1..].trim();
    }
    Ok(matrix)
}

fn subpaths(d: &str) -> Result<Vec<(Vec<P2>, bool)>, String> {
    let mut out: Vec<(Vec<P2>, bool)> = Vec::new();
    let mut words = d.split_whitespace().peekable();
    while let Some(word) = words.next() {
        match word {
            "Z" | "z" => {
                if let Some(last) = out.last_mut() {
                    last.1 = true;
                }
            }
            "M" | "L" => {
                let x: f64 = words.next().and_then(|w| w.parse().ok()).ok_or("a path point has no x")?;
                let y: f64 = words.next().and_then(|w| w.parse().ok()).ok_or("a path point has no y")?;
                if word == "M" {
                    out.push((vec![[x, y]], false));
                } else if let Some(last) = out.last_mut() {
                    last.0.push([x, y]);
                }
            }
            other => return Err(format!("the sheet draws a path with {other}, and this reader reads straight edges written with M, L and Z")),
        }
    }
    Ok(out)
}

fn length_mm(text: Option<&str>) -> Result<f64, String> {
    let text = text.ok_or("the sheet's svg element has no width or height")?;
    text.strip_suffix("mm")
        .and_then(|n| n.parse().ok())
        .ok_or_else(|| format!("the sheet's size is {text}, not a length in mm"))
}

pub fn sheet_of_svg(svg: &str) -> Result<Sheet, String> {
    let mut sheet = Sheet::default();
    let mut stack: Vec<[f64; 6]> = Vec::new();
    let mut hidden = false;
    let mut at = 0;
    while let Some(open) = svg[at..].find('<') {
        let from = at + open;
        let to = svg[from..].find('>').ok_or("a tag is never closed")? + from;
        let tag = &svg[from..=to];
        at = to + 1;
        let name = tag[1..]
            .split(|c: char| c.is_whitespace() || c == '>' || c == '/')
            .next()
            .unwrap_or("");
        let above = stack.last().copied();
        match (tag.starts_with("</"), name) {
            (true, _) if &tag[2..tag.len() - 1] == "clipPath" => hidden = false,
            (true, _) if matches!(&tag[2..tag.len() - 1], "g" | "svg") => {
                stack.pop();
            }
            (true, _) => {}
            (false, "clipPath") => hidden = true,
            (false, _) if hidden => {}
            (false, "svg") => {
                sheet.size = [
                    length_mm(attribute(tag, "width"))?,
                    length_mm(attribute(tag, "height"))?,
                ];
                let view = numbers(attribute(tag, "viewBox").unwrap_or(""));
                let root = match view.as_slice() {
                    [x, y, w, h] => times(
                        [sheet.size[0] / w, 0.0, 0.0, sheet.size[1] / h, 0.0, 0.0],
                        [1.0, 0.0, 0.0, 1.0, -x, -y],
                    ),
                    _ => return Err("the sheet's svg element has no viewBox".into()),
                };
                stack.push(root);
            }
            (false, "g") => {
                let here = times(
                    above.ok_or("a group stands outside the svg element")?,
                    transform(attribute(tag, "transform"))?,
                );
                if !tag.ends_with("/>") {
                    stack.push(here);
                }
            }
            (false, "path") => {
                let here = above.ok_or("a path stands outside the svg element")?;
                let kind = attribute(tag, "class").unwrap_or("");
                if !matches!(kind, "cut" | "valley" | "mountain" | "glue") {
                    continue;
                }
                for (points, closed) in subpaths(attribute(tag, "d").unwrap_or(""))? {
                    sheet.marks.push(Mark {
                        kind: kind.to_string(),
                        points: points.into_iter().map(|p| through(here, p)).collect(),
                        closed,
                    });
                }
            }
            (false, "text") => {
                let here = above.ok_or("a label stands outside the svg element")?;
                let end = svg[at..].find("</text>").ok_or("a label is never closed")? + at;
                let text = svg[at..end]
                    .replace("&lt;", "<")
                    .replace("&gt;", ">")
                    .replace("&quot;", "\"")
                    .replace("&amp;", "&");
                let spot = |name: &str| {
                    attribute(tag, name)
                        .and_then(|n| n.parse::<f64>().ok())
                        .unwrap_or(0.0)
                };
                sheet.labels.push((
                    text.trim().to_string(),
                    through(here, [spot("x"), spot("y")]),
                ));
                at = end;
            }
            _ => {}
        }
    }
    Ok(sheet)
}
