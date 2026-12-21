use std::collections::BTreeSet;
use std::fmt::Write as _;

use deep_canvas_export::printed::MITER_LIMIT;
use deep_canvas_marks::path::Verb;

use super::{png, Laid, Page};

const SEAM_MM: f64 = 0.1;

fn n(x: f64) -> String {
    let r = (x * 100_000.0).round() / 100_000.0;
    let r = if r == 0.0 { 0.0 } else { r };
    let s = format!("{r:.5}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn d(verbs: &[Verb]) -> String {
    let p = |q: [f64; 2]| format!("{} {}", n(q[0]), n(q[1]));
    let mut out = String::new();
    for v in verbs {
        let _ = match *v {
            Verb::Move(a) => write!(out, "M{}", p(a)),
            Verb::Line(a) => write!(out, "L{}", p(a)),
            Verb::Quad(c, a) => write!(out, "Q{} {}", p(c), p(a)),
            Verb::Cubic(b, c, a) => write!(out, "C{} {} {}", p(b), p(c), p(a)),
            Verb::Close => write!(out, "Z"),
        };
    }
    out
}

fn hex(c: [u8; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}

fn opacity(name: &str, a: f64) -> String {
    if a >= 1.0 {
        String::new()
    } else {
        format!(" {name}=\"{}\"", n(a.clamp(0.0, 1.0)))
    }
}

pub(super) fn write(page: &Page) -> Result<String, String> {
    let [w, h] = page.size;
    let mut out = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{}mm\" height=\"{}mm\" viewBox=\"0 0 {} {}\">\n",
        n(w),
        n(h),
        n(w),
        n(h)
    );
    let mut clips = 0usize;
    let mut held: Option<&str> = None;
    let mut named: BTreeSet<&str> = BTreeSet::new();
    for laid in &page.laid {
        let item = laid.item();
        if held != Some(item) {
            if held.is_some() {
                out.push_str("</g>\n");
            }
            let id = match named.insert(item) {
                true => format!(" id=\"{}\"", esc(item)),
                false => format!(" data-item=\"{}\"", esc(item)),
            };
            let _ = writeln!(out, "<g{id}>");
            held = Some(item);
        }
        let clip = match laid {
            Laid::Fill { clip, .. } | Laid::Stroke { clip, .. } | Laid::Image { clip, .. } => *clip,
        };
        let clipped = clip.map(|[x, y, cw, ch]| {
            clips += 1;
            let _ = writeln!(
                out,
                "<clipPath id=\"clip~{clips}\"><rect x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\"/></clipPath>",
                n(x),
                n(y),
                n(cw),
                n(ch)
            );
            format!(" clip-path=\"url(#clip~{clips})\"")
        });
        let clipped = clipped.unwrap_or_default();
        match laid {
            Laid::Fill {
                item,
                verbs,
                color,
                alpha,
                even_odd,
                touches,
                ..
            } => {
                let rule = if *even_odd {
                    " fill-rule=\"evenodd\""
                } else {
                    ""
                };
                let edge = if *touches {
                    format!(
                        " stroke=\"{}\" stroke-width=\"{}\" stroke-linejoin=\"round\"",
                        hex(*color),
                        n(SEAM_MM)
                    )
                } else {
                    String::new()
                };
                let _ = writeln!(
                    out,
                    "<path data-item=\"{}\"{clipped} d=\"{}\" fill=\"{}\"{}{rule}{edge}/>",
                    esc(item),
                    d(verbs),
                    hex(*color),
                    opacity("fill-opacity", *alpha)
                );
            }
            Laid::Stroke {
                item,
                verbs,
                width,
                color,
                alpha,
                round,
                dash,
                ..
            } => {
                let (cap, join) = if *round {
                    ("round", "round")
                } else {
                    ("butt", "miter")
                };
                let dash = dash.map_or(String::new(), |x| {
                    format!(" stroke-dasharray=\"{} {}\"", n(x), n(x))
                });
                let _ = writeln!(
                    out,
                    "<path data-item=\"{}\"{clipped} d=\"{}\" fill=\"none\" stroke=\"{}\" stroke-width=\"{}\" stroke-linecap=\"{cap}\" stroke-linejoin=\"{join}\" stroke-miterlimit=\"{}\"{}{dash}/>",
                    esc(item),
                    d(verbs),
                    hex(*color),
                    n(*width),
                    n(MITER_LIMIT),
                    opacity("stroke-opacity", *alpha)
                );
            }
            Laid::Image {
                item,
                rgba,
                pixels,
                rect,
                ..
            } => {
                let data = deep_canvas::base64::encode(&png::transparent(rgba, *pixels)?);
                let [x, y, iw, ih] = *rect;
                let _ = writeln!(
                    out,
                    "<image data-item=\"{}\"{clipped} x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\" preserveAspectRatio=\"none\" href=\"data:image/png;base64,{data}\"/>",
                    esc(item),
                    n(x),
                    n(y),
                    n(iw),
                    n(ih)
                );
            }
        }
    }
    if held.is_some() {
        out.push_str("</g>\n");
    }
    out.push_str("</svg>\n");
    Ok(out)
}
