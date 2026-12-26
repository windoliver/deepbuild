use crate::{through, times, P2};

const MM_PER_INCH: f64 = 25.4;
const MM_PER_POINT: f64 = MM_PER_INCH / 72.0;
const STEPS: usize = 8;

#[derive(Clone, Debug, PartialEq)]
pub struct Pictured {
    pub item: String,
    pub rect: [f64; 4],
    pub pixels: [u32; 2],
    pub dpi: f64,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Printed {
    pub size: P2,
    pub paths: Vec<(String, Vec<P2>)>,
    pub images: Vec<Pictured>,
    pub dpi: Option<f64>,
}

fn find(bytes: &[u8], word: &[u8], from: usize) -> Option<usize> {
    bytes
        .get(from..)?
        .windows(word.len())
        .position(|w| w == word)
        .map(|k| k + from)
}

fn cubic(a: P2, b: P2, c: P2, d: P2, out: &mut Vec<P2>) {
    for k in 1..=STEPS {
        let t = k as f64 / STEPS as f64;
        let u = 1.0 - t;
        let w = [u * u * u, 3.0 * u * u * t, 3.0 * u * t * t, t * t * t];
        out.push([
            w[0] * a[0] + w[1] * b[0] + w[2] * c[0] + w[3] * d[0],
            w[0] * a[1] + w[1] * b[1] + w[2] * c[1] + w[3] * d[1],
        ]);
    }
}

fn tokens(content: &str) -> Vec<String> {
    let mut out = Vec::new();
    let b = content.as_bytes();
    let mut k = 0;
    while k < b.len() {
        let c = b[k];
        if c.is_ascii_whitespace() {
            k += 1;
        } else if c == b'(' {
            let mut depth = 1;
            let mut s = String::from("(");
            k += 1;
            while k < b.len() && depth > 0 {
                match b[k] {
                    b'\\' if k + 1 < b.len() => {
                        let d = b[k + 1];
                        if d.is_ascii_digit() {
                            let end = (k + 4).min(b.len());
                            let oct = std::str::from_utf8(&b[k + 1..end]).unwrap_or("0");
                            s.push(u8::from_str_radix(oct, 8).unwrap_or(b'?') as char);
                            k = end;
                            continue;
                        }
                        s.push(d as char);
                        k += 2;
                        continue;
                    }
                    b'(' => depth += 1,
                    b')' => depth -= 1,
                    _ => {}
                }
                if depth > 0 {
                    s.push(b[k] as char);
                }
                k += 1;
            }
            out.push(s);
        } else if c == b'<' && b.get(k + 1) == Some(&b'<') {
            out.push("<<".into());
            k += 2;
        } else if c == b'>' && b.get(k + 1) == Some(&b'>') {
            out.push(">>".into());
            k += 2;
        } else if c == b'[' || c == b']' {
            out.push((c as char).to_string());
            k += 1;
        } else {
            let start = k;
            k += 1;
            while k < b.len() && !b[k].is_ascii_whitespace() && !b"()<>[]/".contains(&b[k]) {
                k += 1;
            }
            out.push(String::from_utf8_lossy(&b[start..k]).into_owned());
        }
    }
    out
}

fn latin1(bytes: &[u8]) -> String {
    bytes.iter().map(|b| *b as char).collect()
}

fn utf8_of(latin: &str) -> String {
    let bytes: Vec<u8> = latin.chars().map(|c| c as u32 as u8).collect();
    String::from_utf8_lossy(&bytes).into_owned()
}

fn number_after(dict: &str, key: &str) -> Option<f64> {
    let from = dict.find(key)? + key.len();
    dict[from..]
        .split_whitespace()
        .next()?
        .trim_end_matches(">>")
        .parse()
        .ok()
}

struct Object {
    dict: String,
    stream: Option<Vec<u8>>,
}

fn objects(bytes: &[u8]) -> Result<Vec<(usize, Object)>, String> {
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(open) = find(bytes, b" 0 obj\n", at) {
        let start = bytes[..open]
            .iter()
            .rposition(|b| *b == b'\n')
            .map_or(0, |k| k + 1);
        let number: usize = std::str::from_utf8(&bytes[start..open])
            .ok()
            .and_then(|n| n.trim().parse().ok())
            .ok_or("an object has no number")?;
        let body = open + b" 0 obj\n".len();
        let plain = find(bytes, b"\nendobj\n", body);
        let stream = find(bytes, b"\nstream\n", body).filter(|s| plain.is_none_or(|e| *s < e));
        let object = match stream {
            Some(s) => {
                let dict = latin1(&bytes[body..s]);
                let from = s + b"\nstream\n".len();
                let length =
                    number_after(&dict, "/Length ").ok_or("a stream has no length")? as usize;
                let data = bytes
                    .get(from..from + length)
                    .ok_or("a stream runs past the file")?
                    .to_vec();
                let end =
                    find(bytes, b"\nendobj\n", from + length).ok_or("an object is never closed")?;
                at = end + 1;
                Object {
                    dict,
                    stream: Some(data),
                }
            }
            None => {
                let end = plain.ok_or("an object is never closed")?;
                at = end + 1;
                Object {
                    dict: latin1(&bytes[body..end]),
                    stream: None,
                }
            }
        };
        out.push((number, object));
    }
    Ok(out)
}

fn reference(dict: &str, key: &str) -> Option<usize> {
    let from = dict.find(key)? + key.len();
    dict[from..].split_whitespace().next()?.parse().ok()
}

fn named_refs(dict: &str, group: &str) -> Vec<(String, usize)> {
    let Some(from) = dict.find(group) else {
        return Vec::new();
    };
    let rest = &dict[from + group.len()..];
    let Some(open) = rest.find("<<") else {
        return Vec::new();
    };
    let close = rest[open..].find(">>").map_or(rest.len(), |k| k + open);
    let words: Vec<&str> = rest[open + 2..close].split_whitespace().collect();
    words
        .chunks(4)
        .filter_map(|c| match c {
            [name, n, "0", "R"] => {
                Some((name.trim_start_matches('/').to_string(), n.parse().ok()?))
            }
            _ => None,
        })
        .collect()
}

pub fn page_of_pdf(bytes: &[u8]) -> Result<Printed, String> {
    let all = objects(bytes)?;
    let by = |n: usize| all.iter().find(|(k, _)| *k == n).map(|(_, o)| o);
    let pages: Vec<&Object> = all
        .iter()
        .map(|(_, o)| o)
        .filter(|o| o.dict.contains("/Type /Page ") || o.dict.contains("/Type /Page/"))
        .collect();
    let page = match pages.as_slice() {
        [one] => *one,
        other => {
            return Err(format!(
                "a printed page's file holds one page, and this holds {}",
                other.len()
            ))
        }
    };
    let from = page
        .dict
        .find("/MediaBox [")
        .ok_or("a page has no MediaBox")?
        + "/MediaBox [".len();
    let to = page.dict[from..]
        .find(']')
        .ok_or("a MediaBox is never closed")?
        + from;
    let n: Vec<f64> = page.dict[from..to]
        .split_whitespace()
        .filter_map(|w| w.parse().ok())
        .collect();
    let [x0, y0, x1, y1] =
        <[f64; 4]>::try_from(n.as_slice()).map_err(|_| "a MediaBox holds four numbers")?;
    let size = [(x1 - x0) * MM_PER_POINT, (y1 - y0) * MM_PER_POINT];
    let content = reference(&page.dict, "/Contents ")
        .and_then(by)
        .and_then(|o| o.stream.clone())
        .ok_or("a page's contents are not in the file")?;
    let xobjects = named_refs(&page.dict, "/XObject");
    let mut printed = Printed {
        size,
        ..Printed::default()
    };
    let flip = [
        MM_PER_POINT,
        0.0,
        0.0,
        -MM_PER_POINT,
        -x0 * MM_PER_POINT,
        size[1] + y0 * MM_PER_POINT,
    ];
    let mut matrix = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
    let mut kept: Vec<[f64; 6]> = Vec::new();
    let mut held: Vec<f64> = Vec::new();
    let mut tags: Vec<String> = Vec::new();
    let (mut said, mut name) = (String::new(), String::new());
    let mut path: Vec<P2> = Vec::new();
    let mut pen = [0.0, 0.0];
    let at = |m: [f64; 6], p: P2| through(flip, through(m, p));
    for word in tokens(&latin1(&content)) {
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
                pen = [p[0], p[1]];
                path.push(at(matrix, pen));
            }
            "c" => {
                let p = last(6).ok_or("a curve has fewer than six numbers")?;
                let mut pts = Vec::new();
                cubic(
                    at(matrix, pen),
                    at(matrix, [p[0], p[1]]),
                    at(matrix, [p[2], p[3]]),
                    at(matrix, [p[4], p[5]]),
                    &mut pts,
                );
                path.extend(pts);
                pen = [p[4], p[5]];
            }
            "re" => {
                let r = last(4).ok_or("a rect has fewer than four numbers")?;
                for p in [
                    [r[0], r[1]],
                    [r[0] + r[2], r[1]],
                    [r[0] + r[2], r[1] + r[3]],
                    [r[0], r[1] + r[3]],
                ] {
                    path.push(at(matrix, p));
                }
            }
            "S" | "f" | "f*" | "B" | "B*" | "b" | "b*" => {
                let item = tags.last().cloned().unwrap_or_default();
                printed.paths.push((item, std::mem::take(&mut path)));
            }
            "n" => path.clear(),
            "BDC" | "BMC" => tags.push(if word == "BDC" {
                said.clone()
            } else {
                name.clone()
            }),
            "EMC" => {
                tags.pop();
            }
            "Do" => {
                let n = xobjects
                    .iter()
                    .find(|(k, _)| *k == name)
                    .map(|(_, n)| *n)
                    .ok_or_else(|| {
                        format!("the page draws {name}, which its resources don't hold")
                    })?;
                let o = by(n).ok_or("an image is not in the file")?;
                if !o.dict.contains("/Subtype /Image") {
                    return Err(format!("{name} is no image"));
                }
                let w = number_after(&o.dict, "/Width ").ok_or("an image has no width")? as u32;
                let h = number_after(&o.dict, "/Height ").ok_or("an image has no height")? as u32;
                let corners =
                    [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]].map(|p| at(matrix, p));
                let xs = corners.map(|c| c[0]);
                let ys = corners.map(|c| c[1]);
                let lo = [
                    xs.iter().cloned().fold(f64::MAX, f64::min),
                    ys.iter().cloned().fold(f64::MAX, f64::min),
                ];
                let hi = [
                    xs.iter().cloned().fold(f64::MIN, f64::max),
                    ys.iter().cloned().fold(f64::MIN, f64::max),
                ];
                let rect = [lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1]];
                let dpi = (f64::from(w) / (rect[2] / MM_PER_INCH))
                    .min(f64::from(h) / (rect[3] / MM_PER_INCH));
                printed.images.push(Pictured {
                    item: tags.last().cloned().unwrap_or_default(),
                    rect,
                    pixels: [w, h],
                    dpi,
                });
            }
            other => {
                if let Ok(n) = other.parse::<f64>() {
                    held.push(n);
                    continue;
                }
                if let Some(text) = other.strip_prefix('(') {
                    said = utf8_of(text);
                } else if let Some(n) = other.strip_prefix('/') {
                    name = n.to_string();
                }
            }
        }
        held.clear();
    }
    Ok(printed)
}

fn attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let key = format!(" {name}=\"");
    let from = tag.find(&key)? + key.len();
    let to = tag[from..].find('"')?;
    Some(&tag[from..from + to])
}

fn unescaped(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
}

fn svg_numbers(d: &str) -> Vec<(char, Vec<f64>)> {
    let mut out: Vec<(char, Vec<f64>)> = Vec::new();
    let mut number = String::new();
    let push = |number: &mut String, out: &mut Vec<(char, Vec<f64>)>| {
        if let (Ok(n), Some(last)) = (number.parse::<f64>(), out.last_mut()) {
            last.1.push(n);
        }
        number.clear();
    };
    for c in d.chars() {
        if c.is_ascii_alphabetic() && c != 'e' && c != 'E' {
            push(&mut number, &mut out);
            out.push((c, Vec::new()));
        } else if c == ',' || c.is_whitespace() {
            push(&mut number, &mut out);
        } else if c == '-' && !number.is_empty() && !number.ends_with(['e', 'E']) {
            push(&mut number, &mut out);
            number.push(c);
        } else {
            number.push(c);
        }
    }
    push(&mut number, &mut out);
    out
}

fn svg_points(d: &str) -> Result<Vec<P2>, String> {
    let mut out = Vec::new();
    let mut pen = [0.0, 0.0];
    for (c, n) in svg_numbers(d) {
        match (c, n.as_slice()) {
            ('M' | 'L', [x, y]) => {
                pen = [*x, *y];
                out.push(pen);
            }
            ('Q', [cx, cy, x, y]) => {
                let c1 = [
                    pen[0] + 2.0 / 3.0 * (cx - pen[0]),
                    pen[1] + 2.0 / 3.0 * (cy - pen[1]),
                ];
                let c2 = [x + 2.0 / 3.0 * (cx - x), y + 2.0 / 3.0 * (cy - y)];
                cubic(pen, c1, c2, [*x, *y], &mut out);
                pen = [*x, *y];
            }
            ('C', [ax, ay, bx, by, x, y]) => {
                cubic(pen, [*ax, *ay], [*bx, *by], [*x, *y], &mut out);
                pen = [*x, *y];
            }
            ('Z' | 'z', []) => {}
            (c, n) => {
                return Err(format!(
                    "the page draws a path with {c} and {} numbers, which this reader doesn't read",
                    n.len()
                ))
            }
        }
    }
    Ok(out)
}

fn base64(text: &str) -> Result<Vec<u8>, String> {
    let value = |c: u8| -> Option<u32> {
        Some(match c {
            b'A'..=b'Z' => u32::from(c - b'A'),
            b'a'..=b'z' => u32::from(c - b'a') + 26,
            b'0'..=b'9' => u32::from(c - b'0') + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        })
    };
    let clean: Vec<u8> = text
        .bytes()
        .filter(|c| !c.is_ascii_whitespace() && *c != b'=')
        .collect();
    let mut out = Vec::with_capacity(clean.len() * 3 / 4);
    for chunk in clean.chunks(4) {
        let mut acc = 0u32;
        for (k, c) in chunk.iter().enumerate() {
            acc |= value(*c).ok_or("an image's data isn't base64")? << (18 - 6 * k);
        }
        let bytes = acc.to_be_bytes();
        out.extend_from_slice(&bytes[1..chunk.len()]);
    }
    Ok(out)
}

fn png_head(bytes: &[u8]) -> Result<([u32; 2], Option<f64>), String> {
    if bytes.get(..8) != Some(b"\x89PNG\r\n\x1a\n".as_slice()) {
        return Err("an image is not a PNG".into());
    }
    let mut at = 8;
    let mut size = None;
    let mut dpi = None;
    while at + 8 <= bytes.len() {
        let len =
            u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]) as usize;
        let kind = &bytes[at + 4..at + 8];
        let body = bytes
            .get(at + 8..at + 8 + len)
            .ok_or("a PNG chunk runs past the file")?;
        let be = |k: usize| u32::from_be_bytes([body[k], body[k + 1], body[k + 2], body[k + 3]]);
        match kind {
            b"IHDR" if len >= 8 => size = Some([be(0), be(4)]),
            b"pHYs" if len == 9 && body[8] == 1 && be(0) == be(4) => {
                dpi = Some(f64::from(be(0)) * MM_PER_INCH / 1000.0)
            }
            b"IEND" => break,
            _ => {}
        }
        at += 12 + len;
    }
    Ok((size.ok_or("a PNG has no IHDR")?, dpi))
}

pub fn page_of_png(bytes: &[u8]) -> Result<Printed, String> {
    let (pixels, dpi) = png_head(bytes)?;
    let dpi = dpi.ok_or("the png names no physical size: it has no pHYs in pixels per metre")?;
    Ok(Printed {
        size: pixels.map(|p| f64::from(p) / dpi * MM_PER_INCH),
        dpi: Some((dpi * 1000.0).round() / 1000.0),
        ..Printed::default()
    })
}

pub fn page_of_svg(svg: &str) -> Result<Printed, String> {
    let root_at = svg.find("<svg").ok_or("the page has no svg element")?;
    let root_end = svg[root_at..]
        .find('>')
        .ok_or("the svg element is never closed")?
        + root_at;
    let root = &svg[root_at..root_end];
    let mm = |name: &str| -> Result<f64, String> {
        attribute(root, name)
            .and_then(|t| t.strip_suffix("mm"))
            .and_then(|n| n.parse().ok())
            .ok_or_else(|| format!("the page's {name} is no length in mm"))
    };
    let size = [mm("width")?, mm("height")?];
    let view: Vec<f64> = attribute(root, "viewBox")
        .map(|v| {
            v.split_whitespace()
                .filter_map(|n| n.parse().ok())
                .collect()
        })
        .unwrap_or_else(|| vec![0.0, 0.0, size[0], size[1]]);
    let [vx, vy, vw, vh] =
        <[f64; 4]>::try_from(view.as_slice()).map_err(|_| "a viewBox holds four numbers")?;
    let k = [size[0] / vw, size[1] / vh];
    let to_mm = |p: P2| [(p[0] - vx) * k[0], (p[1] - vy) * k[1]];
    let mut printed = Printed {
        size,
        ..Printed::default()
    };
    let mut groups: Vec<String> = Vec::new();
    let mut rest = &svg[root_end..];
    while let Some(open) = rest.find('<') {
        let close = rest[open..].find('>').ok_or("a tag is never closed")? + open;
        let tag = &rest[open..close];
        if tag.starts_with("<g") {
            let named = attribute(tag, "id").or_else(|| attribute(tag, "data-item"));
            let held = groups.last().cloned().unwrap_or_default();
            groups.push(named.map_or(held, unescaped));
        } else if tag.starts_with("</g") {
            groups.pop();
        }
        let item = groups.last().cloned().unwrap_or_default();
        if tag.starts_with("<path") {
            if attribute(tag, "transform").is_some() {
                return Err("a path is moved by a transform this reader doesn't read".into());
            }
            let d = attribute(tag, "d").ok_or("a path has no d")?;
            printed
                .paths
                .push((item, svg_points(d)?.into_iter().map(to_mm).collect()));
        } else if tag.starts_with("<image") {
            let n = |name: &str| {
                attribute(tag, name)
                    .and_then(|v| v.parse::<f64>().ok())
                    .ok_or_else(|| format!("an image has no {name}"))
            };
            let [x, y] = to_mm([n("x")?, n("y")?]);
            let rect = [x, y, n("width")? * k[0], n("height")? * k[1]];
            let href = attribute(tag, "href").ok_or("an image has no href")?;
            let data = href
                .strip_prefix("data:image/png;base64,")
                .ok_or("an image is not an inline PNG")?;
            let (pixels, _) = png_head(&base64(data)?)?;
            let dpi = (f64::from(pixels[0]) / (rect[2] / MM_PER_INCH))
                .min(f64::from(pixels[1]) / (rect[3] / MM_PER_INCH));
            printed.images.push(Pictured {
                item,
                rect,
                pixels,
                dpi,
            });
        }
        rest = &rest[close..];
    }
    Ok(printed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_png_reads_its_size_in_mm_from_its_phys() {
        let mut png = b"\x89PNG\r\n\x1a\n".to_vec();
        let chunk = |kind: &[u8], body: &[u8], out: &mut Vec<u8>| {
            out.extend_from_slice(&(body.len() as u32).to_be_bytes());
            out.extend_from_slice(kind);
            out.extend_from_slice(body);
            out.extend_from_slice(&[0; 4]);
        };
        let mut ihdr = 3508u32.to_be_bytes().to_vec();
        ihdr.extend_from_slice(&2480u32.to_be_bytes());
        ihdr.extend_from_slice(&[8, 2, 0, 0, 0]);
        chunk(b"IHDR", &ihdr, &mut png);
        let mut phys = 11_811u32.to_be_bytes().to_vec();
        phys.extend_from_slice(&11_811u32.to_be_bytes());
        phys.push(1);
        chunk(b"pHYs", &phys, &mut png);
        chunk(b"IEND", &[], &mut png);
        let page = page_of_png(&png).unwrap();
        assert_eq!(page.dpi, Some(299.999));
        assert!((page.size[0] - 297.0).abs() < 0.05, "{:?}", page.size);
        assert!((page.size[1] - 210.0).abs() < 0.05, "{:?}", page.size);
    }

    #[test]
    fn a_pdf_path_reads_in_mm_under_its_item() {
        let content = "q\n/Item <</ID (rule)>> BDC\n0 0 0 RG 1 w\n0 841.8898 m\n283.4646 841.8898 l\nS\nEMC\nQ\n";
        let pdf = format!(
            "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Length {} >>\nstream\n{content}\nendstream\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2756 841.8898] /Contents 3 0 R >>\nendobj\n",
            content.len()
        );
        let page = page_of_pdf(pdf.as_bytes()).unwrap();
        assert!((page.size[0] - 210.0).abs() < 0.01);
        let (item, points) = &page.paths[0];
        assert_eq!(item, "rule");
        assert!(
            (points[1][0] - points[0][0] - 100.0).abs() < 0.01,
            "{points:?}"
        );
        assert!(points[0][1].abs() < 0.01, "{points:?}");
    }

    #[test]
    fn an_svg_reads_its_paths_and_its_image_dpi() {
        let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"210mm\" height=\"297mm\" viewBox=\"0 0 210 297\">\n<g id=\"label\"><path d=\"M10 10L20 10C25 10 25-5 30 0Z\" fill=\"#000000\"/></g>\n<g id=\"cube\"><image x=\"0\" y=\"0\" width=\"25.4\" height=\"25.4\" href=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASwAAAEsCAIAAAA=\"/></g>\n</svg>";
        let page = page_of_svg(svg).unwrap();
        assert_eq!(page.paths[0].0, "label");
        assert_eq!(page.paths[0].1.last(), Some(&[30.0, 0.0]));
        assert_eq!(page.images[0].pixels, [300, 300]);
        assert!((page.images[0].dpi - 300.0).abs() < 1e-9);
    }
}
