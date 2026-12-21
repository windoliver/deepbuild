use std::collections::BTreeMap;
use std::fmt::Write as _;

use deep_canvas_export::printed::{MITER_LIMIT, MM_PER_INCH, PT_PER_INCH};
use deep_canvas_marks::path::Verb;

use super::{Laid, Page};

const PT: f64 = PT_PER_INCH / MM_PER_INCH;

fn n(x: f64) -> String {
    let r = (x * 10_000.0).round() / 10_000.0;
    let r = if r == 0.0 { 0.0 } else { r };
    let s = format!("{r:.4}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn string(text: &str) -> String {
    let mut out = String::from("(");
    for c in text.chars() {
        match c {
            '(' | ')' | '\\' => {
                out.push('\\');
                out.push(c);
            }
            ' '..='~' => out.push(c),
            _ => {
                let mut b = [0u8; 4];
                for byte in c.encode_utf8(&mut b).bytes() {
                    let _ = write!(out, "\\{byte:03o}");
                }
            }
        }
    }
    out.push(')');
    out
}

struct Ctx {
    height: f64,
    states: BTreeMap<u64, usize>,
}

impl Ctx {
    fn p(&self, p: [f64; 2]) -> String {
        format!("{} {}", n(p[0] * PT), n(self.height - p[1] * PT))
    }

    fn path(&self, verbs: &[Verb], out: &mut String) {
        let mut at = [0.0, 0.0];
        for v in verbs {
            match *v {
                Verb::Move(p) => {
                    let _ = writeln!(out, "{} m", self.p(p));
                    at = p;
                }
                Verb::Line(p) => {
                    let _ = writeln!(out, "{} l", self.p(p));
                    at = p;
                }
                Verb::Quad(c, p) => {
                    let c1 = [
                        at[0] + 2.0 / 3.0 * (c[0] - at[0]),
                        at[1] + 2.0 / 3.0 * (c[1] - at[1]),
                    ];
                    let c2 = [
                        p[0] + 2.0 / 3.0 * (c[0] - p[0]),
                        p[1] + 2.0 / 3.0 * (c[1] - p[1]),
                    ];
                    let _ = writeln!(out, "{} {} {} c", self.p(c1), self.p(c2), self.p(p));
                    at = p;
                }
                Verb::Cubic(a, b, p) => {
                    let _ = writeln!(out, "{} {} {} c", self.p(a), self.p(b), self.p(p));
                    at = p;
                }
                Verb::Close => out.push_str("h\n"),
            }
        }
    }

    fn alpha(&mut self, a: f64, out: &mut String) {
        if a >= 1.0 {
            return;
        }
        let key = (a.clamp(0.0, 1.0) * 1e6).round() as u64;
        let next = self.states.len();
        let k = *self.states.entry(key).or_insert(next);
        let _ = writeln!(out, "/A{k} gs");
    }

    fn clip(&self, clip: Option<[f64; 4]>, out: &mut String) {
        if let Some([x, y, w, h]) = clip {
            let _ = writeln!(
                out,
                "{} {} {} {} re W n",
                n(x * PT),
                n(self.height - (y + h) * PT),
                n(w * PT),
                n(h * PT)
            );
        }
    }
}

fn rgb(c: [u8; 3]) -> String {
    let linear = super::plants("pdf_color_linear");
    c.map(|v| match f64::from(v) / 255.0 {
        v if linear => n(deep_canvas::color::srgb_decode(v)),
        v => n(v),
    })
    .join(" ")
}

fn tag(item: &str) -> String {
    format!("/Item <</ID {}>> BDC\n", string(item))
}

struct Image {
    rgb: Vec<u8>,
    alpha: Option<Vec<u8>>,
    pixels: [u32; 2],
}

fn content(page: &Page, images: &mut Vec<Image>, states: &mut BTreeMap<u64, usize>) -> String {
    let mut ctx = Ctx {
        height: page.size[1] * PT,
        states: std::mem::take(states),
    };
    let mut out = String::new();
    for laid in &page.laid {
        out.push_str("q\n");
        match laid {
            Laid::Fill {
                item,
                verbs,
                color,
                alpha,
                even_odd,
                touches,
                clip,
            } => {
                out.push_str(&tag(item));
                ctx.clip(*clip, &mut out);
                ctx.alpha(*alpha, &mut out);
                let _ = writeln!(out, "{} rg", rgb(*color));
                if *touches {
                    let _ = writeln!(out, "{} RG 0 w 1 j", rgb(*color));
                }
                ctx.path(verbs, &mut out);
                out.push_str(match (*touches, *even_odd) {
                    (false, false) => "f\n",
                    (false, true) => "f*\n",
                    (true, false) => "B\n",
                    (true, true) => "B*\n",
                });
                out.push_str("EMC\n");
            }
            Laid::Stroke {
                item,
                verbs,
                width,
                color,
                alpha,
                round,
                dash,
                clip,
            } => {
                out.push_str(&tag(item));
                ctx.clip(*clip, &mut out);
                ctx.alpha(*alpha, &mut out);
                let (cap, join) = if *round { (1, 1) } else { (0, 0) };
                let _ = writeln!(
                    out,
                    "{} RG {} w {cap} J {join} j {} M",
                    rgb(*color),
                    n(width * PT),
                    n(MITER_LIMIT)
                );
                if let Some(d) = dash {
                    let _ = writeln!(out, "[{} {}] 0 d", n(d * PT), n(d * PT));
                }
                ctx.path(verbs, &mut out);
                out.push_str("S\nEMC\n");
            }
            Laid::Image {
                item,
                rgba,
                pixels,
                rect,
                ..
            } => {
                out.push_str(&tag(item));
                let k = images.len();
                let count = (pixels[0] * pixels[1]) as usize;
                let mut rgb = Vec::with_capacity(count * 3);
                let mut alpha = Vec::with_capacity(count);
                for px in rgba.as_chunks::<4>().0 {
                    rgb.extend_from_slice(&px[..3]);
                    alpha.push(px[3]);
                }
                let opaque = alpha.iter().all(|a| *a == 255);
                images.push(Image {
                    rgb,
                    alpha: (!opaque).then_some(alpha),
                    pixels: *pixels,
                });
                let [x, y, w, h] = *rect;
                let _ = writeln!(
                    out,
                    "{} 0 0 {} {} {} cm /Im{k} Do",
                    n(w * PT),
                    n(h * PT),
                    n(x * PT),
                    n(ctx.height - (y + h) * PT)
                );
                out.push_str("EMC\n");
            }
        }
        out.push_str("Q\n");
    }
    *states = ctx.states;
    out
}

fn flate(data: &[u8], colors: u32, [w, h]: [u32; 2]) -> Result<Vec<u8>, String> {
    let kind = if colors == 1 {
        image::ExtendedColorType::L8
    } else {
        image::ExtendedColorType::Rgb8
    };
    let mut png = Vec::new();
    image::ImageEncoder::write_image(
        image::codecs::png::PngEncoder::new(&mut png),
        data,
        w,
        h,
        kind,
    )
    .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    let mut at = 8;
    while at + 8 <= png.len() {
        let len = u32::from_be_bytes([png[at], png[at + 1], png[at + 2], png[at + 3]]) as usize;
        if &png[at + 4..at + 8] == b"IDAT" {
            out.extend_from_slice(&png[at + 8..at + 8 + len]);
        }
        at += 12 + len;
    }
    Ok(out)
}

fn stream(dict: String, data: &[u8]) -> Vec<u8> {
    let mut o = format!("{dict}\nstream\n").into_bytes();
    o.extend_from_slice(data);
    o.extend_from_slice(b"\nendstream");
    o
}

fn image_object(
    data: &[u8],
    colors: u32,
    pixels: [u32; 2],
    smask: Option<usize>,
) -> Result<Vec<u8>, String> {
    let packed = flate(data, colors, pixels)?;
    let space = if colors == 1 {
        "/DeviceGray"
    } else {
        "/DeviceRGB"
    };
    let mask = smask.map_or(String::new(), |m| format!(" /SMask {m} 0 R"));
    Ok(stream(
        format!(
            "<< /Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace {space} /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors {colors} /BitsPerComponent 8 /Columns {} >>{mask} /Length {} >>",
            pixels[0], pixels[1], pixels[0], packed.len()
        ),
        &packed,
    ))
}

pub(super) fn write(page: &Page, margin: f64) -> Result<Vec<u8>, String> {
    let mut objects: Vec<Vec<u8>> = vec![b"<< /Type /Catalog /Pages 2 0 R >>".to_vec(), Vec::new()];
    let mut images = Vec::new();
    let mut states = BTreeMap::new();
    let body = content(page, &mut images, &mut states);
    let content_id = objects.len() + 1;
    objects.push(stream(
        format!("<< /Length {} >>", body.len()),
        body.as_bytes(),
    ));
    let mut xobjects = String::new();
    for (k, im) in images.iter().enumerate() {
        let smask = match &im.alpha {
            Some(a) => {
                objects.push(image_object(a, 1, im.pixels, None)?);
                Some(objects.len())
            }
            None => None,
        };
        objects.push(image_object(&im.rgb, 3, im.pixels, smask)?);
        let _ = write!(xobjects, " /Im{k} {} 0 R", objects.len());
    }
    let mut gs = String::new();
    for (key, k) in &states {
        let a = n(*key as f64 / 1e6);
        let _ = write!(gs, " /A{k} << /Type /ExtGState /ca {a} /CA {a} >>");
    }
    let inset = match super::plants("mediabox_inside_margin") {
        true => 2.0 * margin,
        false => 0.0,
    };
    let [w, h] = page.size.map(|mm| n((mm - inset) * PT));
    objects.push(
        format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w} {h}] /Resources << /XObject <<{xobjects} >> /ExtGState <<{gs} >> >> /Contents {content_id} 0 R >>"
        )
        .into_bytes(),
    );
    objects[1] = format!("<< /Type /Pages /Kids [{} 0 R] /Count 1 >>", objects.len()).into_bytes();
    let mut out = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n".to_vec();
    let mut offsets = Vec::with_capacity(objects.len());
    for (i, o) in objects.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n", i + 1).as_bytes());
        out.extend_from_slice(o);
        out.extend_from_slice(b"\nendobj\n");
    }
    let xref = out.len();
    out.extend_from_slice(
        format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1).as_bytes(),
    );
    for o in offsets {
        out.extend_from_slice(format!("{o:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            objects.len() + 1
        )
        .as_bytes(),
    );
    Ok(out)
}
