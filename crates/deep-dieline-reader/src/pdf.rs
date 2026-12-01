use crate::{through, times, Mark, Sheet, P2};

const MM_PER_POINT: f64 = 25.4 / 72.0;

fn find(bytes: &[u8], word: &[u8], from: usize) -> Option<usize> {
    bytes[from..]
        .windows(word.len())
        .position(|w| w == word)
        .map(|k| k + from)
}

fn page_size(dictionary: &str) -> Option<P2> {
    let from = dictionary.find("/MediaBox [")? + "/MediaBox [".len();
    let to = dictionary[from..].find(']')? + from;
    let n: Vec<f64> = dictionary[from..to]
        .split_whitespace()
        .filter_map(|w| w.parse().ok())
        .collect();
    match n.as_slice() {
        [x0, y0, x1, y1] => Some([(x1 - x0) * MM_PER_POINT, (y1 - y0) * MM_PER_POINT]),
        _ => None,
    }
}

fn words(content: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut chars = content.chars().peekable();
    while let Some(c) = chars.next() {
        if c.is_whitespace() {
            continue;
        }
        let mut word = String::from(c);
        if c == '(' {
            while let Some(d) = chars.next() {
                if d == '\\' {
                    word.extend(chars.next());
                } else if d == ')' {
                    break;
                } else {
                    word.push(d);
                }
            }
        } else {
            while let Some(d) = chars.peek().filter(|d| !d.is_whitespace()) {
                word.push(*d);
                chars.next();
            }
        }
        out.push(word);
    }
    out
}

fn sheet_of(content: &str, size: P2) -> Result<Sheet, String> {
    let mut sheet = Sheet {
        size,
        ..Sheet::default()
    };
    let flip = [MM_PER_POINT, 0.0, 0.0, -MM_PER_POINT, 0.0, size[1]];
    let mut matrix = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
    let mut kept: Vec<[f64; 6]> = Vec::new();
    let mut held: Vec<f64> = Vec::new();
    let (mut tag, mut named, mut said) = (None::<String>, String::new(), String::new());
    let mut path: Vec<(Vec<P2>, bool)> = Vec::new();
    let mut spot = [0.0, 0.0];
    for word in words(content) {
        let last = |n: usize| held.len().checked_sub(n).map(|k| held[k..].to_vec());
        match word.as_str() {
            "q" => kept.push(matrix),
            "Q" => matrix = kept.pop().ok_or("a page restores a state it never saved")?,
            "cm" => {
                let m = last(6).ok_or("a cm has fewer than six numbers")?;
                matrix = times(matrix, [m[0], m[1], m[2], m[3], m[4], m[5]]);
            }
            "m" | "l" => {
                let p = last(2).ok_or("a path point has fewer than two numbers")?;
                let at = through(flip, through(matrix, [p[0], p[1]]));
                if word == "m" {
                    path.push((vec![at], false));
                } else if let Some(open) = path.last_mut() {
                    open.0.push(at);
                }
            }
            "h" => {
                if let Some(open) = path.last_mut() {
                    open.1 = true;
                }
            }
            "S" | "f" => {
                for (points, closed) in path.drain(..) {
                    if let Some(kind) = &tag {
                        sheet.marks.push(Mark {
                            kind: kind.clone(),
                            points,
                            closed,
                        });
                    }
                }
            }
            "n" => path.clear(),
            "BMC" => tag = Some(named.trim_start_matches('/').to_string()),
            "EMC" => tag = None,
            "Tm" => {
                let m = last(6).ok_or("a Tm has fewer than six numbers")?;
                spot = through(flip, through(matrix, [m[4], m[5]]));
            }
            "Tj" => sheet.labels.push((said.clone(), spot)),
            other => {
                if let Ok(n) = other.parse::<f64>() {
                    held.push(n);
                    continue;
                }
                if other.starts_with('/') {
                    named = other.to_string();
                } else if let Some(text) = other.strip_prefix('(') {
                    said = text.to_string();
                }
            }
        }
        held.clear();
    }
    Ok(sheet)
}

pub fn sheets_of_pdf(bytes: &[u8]) -> Result<Vec<Sheet>, String> {
    let mut contents: Vec<(usize, String)> = Vec::new();
    let mut pages: Vec<(usize, P2)> = Vec::new();
    let mut at = 0;
    while let Some(open) = find(bytes, b" 0 obj\n", at) {
        let start = bytes[..open]
            .iter()
            .rposition(|b| *b == b'\n')
            .map_or(0, |k| k + 1);
        let number: usize = std::str::from_utf8(&bytes[start..open])
            .ok()
            .and_then(|n| n.parse().ok())
            .ok_or("an object has no number")?;
        let body = open + b" 0 obj\n".len();
        let stream = find(bytes, b"\nstream\n", body);
        let end = find(bytes, b"\nendobj\n", body).ok_or("an object is never closed")?;
        let head_end = stream.filter(|s| *s < end).unwrap_or(end);
        let head = String::from_utf8_lossy(&bytes[body..head_end]).into_owned();
        if head.contains("/Type /Page ") || head.contains("/Type /Page/") {
            let to = head.find("/Contents ").ok_or("a page has no contents")? + "/Contents ".len();
            let content: usize = head[to..]
                .split_whitespace()
                .next()
                .and_then(|n| n.parse().ok())
                .ok_or("a page's contents name no object")?;
            pages.push((content, page_size(&head).ok_or("a page has no MediaBox")?));
            at = end + 1;
            continue;
        }
        if let Some(stream) = stream.filter(|s| *s < end) {
            let from = stream + b"\nstream\n".len();
            let length: usize = head
                .find("/Length ")
                .and_then(|k| head[k + 8..].split_whitespace().next()?.parse().ok())
                .ok_or("a stream has no length")?;
            if !head.contains("/Subtype /Image") {
                contents.push((
                    number,
                    String::from_utf8_lossy(&bytes[from..from + length]).into_owned(),
                ));
            }
            at = from + length;
            continue;
        }
        at = end + 1;
    }
    pages
        .iter()
        .map(|(content, size)| {
            let text = contents
                .iter()
                .find(|(n, _)| n == content)
                .map(|(_, t)| t.as_str())
                .ok_or("a page's contents are not in the file")?;
            sheet_of(text, *size)
        })
        .collect()
}
