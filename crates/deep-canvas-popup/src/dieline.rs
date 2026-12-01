use serde_json::{json, Value};

use crate::fold::P2;
use crate::model::{Book, Card};

pub const MM_PER_INCH: f64 = 25.4;
const POINTS_PER_MM: f64 = 72.0 / MM_PER_INCH;
const LABEL_MM: f64 = 2.5;

#[derive(Clone, Debug, PartialEq)]
pub struct Options {
    pub sheet: [f64; 2],
    pub margin: f64,
    pub bleed: f64,
    pub dpi: f64,
    pub svg: bool,
}

pub fn options(given: &Value) -> Result<Options, String> {
    let sheet = match given.get("sheet") {
        None | Some(Value::Null) => [210.0, 297.0],
        Some(Value::String(name)) if name == "a4" => [210.0, 297.0],
        Some(Value::String(name)) if name == "letter" => [215.9, 279.4],
        Some(Value::Array(size)) => match size.as_slice() {
            [w, h]
                if w.as_f64().is_some_and(|w| w > 0.0) && h.as_f64().is_some_and(|h| h > 0.0) =>
            {
                [w.as_f64().unwrap_or(0.0), h.as_f64().unwrap_or(0.0)]
            }
            _ => return Err("sheet is a4, letter or [width, height] in mm".into()),
        },
        _ => return Err("sheet is a4, letter or [width, height] in mm".into()),
    };
    let length = |name: &str, default: f64| match given.get(name) {
        None | Some(Value::Null) => Ok(default),
        Some(v) => v
            .as_f64()
            .filter(|x| *x >= 0.0)
            .ok_or(format!("{name} is a number, 0 or more")),
    };
    let svg = match given.get("format").and_then(Value::as_str) {
        None | Some("pdf") => false,
        Some("svg") => true,
        Some(_) => return Err("format is pdf or svg".into()),
    };
    Ok(Options {
        sheet,
        margin: length("margin", 6.0)?,
        bleed: length("bleed", 3.0)?,
        dpi: length("dpi", 300.0)?,
        svg,
    })
}

pub fn bounds(outline: &[P2]) -> [f64; 4] {
    outline.iter().fold(
        [
            f64::INFINITY,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::NEG_INFINITY,
        ],
        |b, p| {
            [
                b[0].min(p[0]),
                b[1].min(p[1]),
                b[2].max(p[0]),
                b[3].max(p[1]),
            ]
        },
    )
}

#[derive(Clone, Debug, PartialEq)]
pub struct Piece {
    pub card: Card,
    pub sheet: usize,
    pub corner: P2,
    pub quarter: bool,
}

impl Piece {
    pub fn onto_sheet(&self, bleed: f64) -> [f64; 6] {
        let [x0, y0, _, y1] = bounds(&self.card.flat.outline);
        let [ox, oy] = [self.corner[0] + bleed, self.corner[1] + bleed];
        if self.quarter {
            [0.0, 1.0, -1.0, 0.0, ox + y1, oy - x0]
        } else {
            [1.0, 0.0, 0.0, 1.0, ox - x0, oy - y0]
        }
    }

    pub fn placed(&self, bleed: f64, [x, y]: P2) -> P2 {
        let m = self.onto_sheet(bleed);
        [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
    }

    pub fn at(&self, bleed: f64) -> P2 {
        [self.corner[0] + bleed, self.corner[1] + bleed]
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Layout {
    pub pieces: Vec<Piece>,
    pub sheets: usize,
    pub order: Vec<String>,
}

pub fn gluing_order(cards: &[&Card]) -> Vec<String> {
    let mut order: Vec<String> = Vec::new();
    let named = |to: &str| cards.iter().any(|c| c.flat.id == to);
    while order.len() < cards.len() {
        let next = cards.iter().find(|c| {
            !order.contains(&c.flat.id)
                && c.flat
                    .glue
                    .iter()
                    .all(|g| !named(&g.to) || order.contains(&g.to))
        });
        match next {
            Some(card) => order.push(card.flat.id.clone()),
            None => break,
        }
    }
    order
}

pub fn layout(book: &Book, options: &Options) -> Result<Layout, Value> {
    let cards: Vec<&Card> = book.spreads.iter().flat_map(|f| &f.cards).collect();
    let room = [
        options.sheet[0] - 2.0 * options.margin,
        options.sheet[1] - 2.0 * options.margin,
    ];
    let mut sized: Vec<(usize, [f64; 2], bool)> = Vec::new();
    for (k, card) in cards.iter().enumerate() {
        let [x0, y0, x1, y1] = bounds(&card.flat.outline);
        let size = [x1 - x0 + 2.0 * options.bleed, y1 - y0 + 2.0 * options.bleed];
        let fits = |s: [f64; 2]| s[0] <= room[0] + 1e-9 && s[1] <= room[1] + 1e-9;
        let turned = [size[1], size[0]];
        let lying = size[1] > size[0];
        let chosen = match (fits(size), fits(turned)) {
            (true, true) => Some(lying),
            (true, false) => Some(false),
            (false, true) => Some(true),
            (false, false) => None,
        };
        let Some(quarter) = chosen else {
            return Err(
                json!({"code": "dieline_too_large", "card": card.flat.id, "size": [x1 - x0, y1 - y0], "room": room,
                "why": format!("{} is {:.1} × {:.1} mm, and with its bleed it fits no {:.1} × {:.1} mm sheet inside the margins at 1:1", card.flat.id, x1 - x0, y1 - y0, options.sheet[0], options.sheet[1])}),
            );
        };
        sized.push((k, if quarter { turned } else { size }, quarter));
    }
    sized.sort_by(|a, b| b.1[1].total_cmp(&a.1[1]).then(a.0.cmp(&b.0)));
    let (mut sheet, mut across, mut down, mut shelf) = (0usize, 0.0f64, 0.0f64, 0.0f64);
    let mut pieces = Vec::new();
    for (k, size, quarter) in sized {
        if across > 0.0 && across + size[0] > room[0] + 1e-9 {
            down += shelf;
            (across, shelf) = (0.0, 0.0);
        }
        if down > 0.0 && down + size[1] > room[1] + 1e-9 {
            sheet += 1;
            (across, down, shelf) = (0.0, 0.0, 0.0);
        }
        pieces.push((
            k,
            Piece {
                card: cards[k].clone(),
                sheet,
                corner: [options.margin + across, options.margin + down],
                quarter,
            },
        ));
        across += size[0];
        shelf = shelf.max(size[1]);
    }
    pieces.sort_by_key(|(k, p)| (p.sheet, *k));
    Ok(Layout {
        sheets: if pieces.is_empty() { 0 } else { sheet + 1 },
        pieces: pieces.into_iter().map(|(_, p)| p).collect(),
        order: gluing_order(&cards),
    })
}

fn number(x: f64) -> String {
    let rounded = (x * 1000.0).round() / 1000.0;
    let text = format!("{rounded:.3}");
    let trimmed = text.trim_end_matches('0').trim_end_matches('.');
    if trimmed == "-0" {
        "0".into()
    } else {
        trimmed.into()
    }
}

pub fn glue_label(to: &str, line: &[P2; 2]) -> String {
    format!(
        "glue {to} {} {} {} {}",
        number(line[0][0]),
        number(line[0][1]),
        number(line[1][0]),
        number(line[1][1])
    )
}

fn centre(polygon: &[P2]) -> P2 {
    let n = polygon.len().max(1) as f64;
    [
        polygon.iter().map(|p| p[0]).sum::<f64>() / n,
        polygon.iter().map(|p| p[1]).sum::<f64>() / n,
    ]
}

fn name_spot(card: &Card) -> P2 {
    let in_a_tab = |p: P2| {
        card.flat.glue.iter().any(|g| {
            let turns: Vec<f64> = (0..g.area.len())
                .map(|k| {
                    let (a, b) = (g.area[k], g.area[(k + 1) % g.area.len()]);
                    (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
                })
                .collect();
            turns.iter().all(|t| *t >= 0.0) || turns.iter().all(|t| *t <= 0.0)
        })
    };
    let ears = crate::fold::ears(&card.flat.outline);
    ears.iter()
        .filter(|ear| !in_a_tab(centre(ear)))
        .max_by(|a, b| {
            crate::fold::area(a)
                .abs()
                .total_cmp(&crate::fold::area(b).abs())
        })
        .or(ears.first())
        .map_or([0.0, 0.0], |ear| centre(ear))
}

pub struct Picture<'a> {
    pub png: &'a [u8],
    pub packed: &'a [u8],
    pub pixels: [u32; 2],
    pub past: [f64; 2],
}

fn escaped(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn path_d(points: &[P2], closed: bool) -> String {
    let mut d = String::new();
    for (k, p) in points.iter().enumerate() {
        d.push_str(if k == 0 { "M " } else { " L " });
        d.push_str(&format!("{} {}", number(p[0]), number(p[1])));
    }
    if closed {
        d.push_str(" Z");
    }
    d
}

const CUT: &str = "fill=\"none\" stroke=\"#000000\" stroke-width=\"0.25\"";
const VALLEY: &str =
    "fill=\"none\" stroke=\"#000000\" stroke-width=\"0.25\" stroke-dasharray=\"4 2\"";
const MOUNTAIN: &str =
    "fill=\"none\" stroke=\"#000000\" stroke-width=\"0.25\" stroke-dasharray=\"6 2 1 2\"";
const GLUE: &str = "fill=\"#d8d8d8\" fill-opacity=\"0.6\" stroke=\"none\"";

fn svg_open(options: &Options) -> String {
    format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{w}mm\" height=\"{h}mm\" viewBox=\"0 0 {w} {h}\" font-family=\"Helvetica, Arial, sans-serif\" font-size=\"{LABEL_MM}\">\n",
        w = number(options.sheet[0]),
        h = number(options.sheet[1]),
    )
}

pub fn sheet_svg<'a>(
    layout: &Layout,
    sheet: usize,
    options: &Options,
    art: &dyn Fn(&str) -> Option<Picture<'a>>,
) -> String {
    let mut out = svg_open(options);
    for piece in layout.pieces.iter().filter(|p| p.sheet == sheet) {
        let card = &piece.card;
        let [x0, y0, x1, y1] = bounds(&card.flat.outline);
        let m = piece.onto_sheet(options.bleed);
        let turn = if piece.quarter { " rotate(90)" } else { "" };
        out.push_str(&format!(
            "<g transform=\"translate({} {}){turn}\">\n",
            number(m[4]),
            number(m[5])
        ));
        if let Some(picture) = art(&card.flat.id) {
            let clip = format!("bleed-{}", escaped(&card.flat.id));
            let b = options.bleed;
            out.push_str(&format!(
                "<clipPath id=\"{clip}\"><rect x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\"/></clipPath>\n",
                number(x0 - b), number(y0 - b), number(x1 - x0 + 2.0 * b), number(y1 - y0 + 2.0 * b)
            ));
            out.push_str(&format!(
                "<image clip-path=\"url(#{clip})\" x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\" preserveAspectRatio=\"none\" href=\"data:image/png;base64,{}\"/>\n",
                number(x0 - picture.past[0]),
                number(y0 - picture.past[1]),
                number(x1 - x0 + 2.0 * picture.past[0]),
                number(y1 - y0 + 2.0 * picture.past[1]),
                deep_canvas::base64::encode(picture.png)
            ));
        }
        for glue in &card.flat.glue {
            out.push_str(&format!(
                "<path class=\"glue\" d=\"{}\" {GLUE}/>\n",
                path_d(&glue.area, true)
            ));
        }
        out.push_str(&format!(
            "<path class=\"cut\" d=\"{}\" {CUT}/>\n",
            path_d(&card.flat.outline, true)
        ));
        for crease in &card.flat.creases {
            let (class, look) = if crease.valley {
                ("valley", VALLEY)
            } else {
                ("mountain", MOUNTAIN)
            };
            out.push_str(&format!(
                "<path class=\"{class}\" d=\"{}\" {look}/>\n",
                path_d(&crease.line, false)
            ));
        }
        let spot = name_spot(card);
        out.push_str(&format!(
            "<text x=\"{}\" y=\"{}\">{}</text>\n",
            number(spot[0]),
            number(spot[1]),
            escaped(&card.flat.id)
        ));
        for glue in &card.flat.glue {
            let spot = centre(&glue.area);
            out.push_str(&format!(
                "<text x=\"{}\" y=\"{}\" font-size=\"1.2\">{}</text>\n",
                number(spot[0]),
                number(spot[1]),
                escaped(&glue_label(&glue.to, &glue.line))
            ));
        }
        out.push_str("</g>\n");
    }
    out.push_str("</svg>\n");
    out
}

pub fn order_lines(layout: &Layout) -> Vec<String> {
    layout
        .order
        .iter()
        .map(|id| {
            let piece = layout.pieces.iter().find(|p| p.card.flat.id == *id);
            let onto: Vec<&str> = piece
                .into_iter()
                .flat_map(|p| p.card.flat.glue.iter().map(|g| g.to.as_str()))
                .collect();
            let sheet = piece.map_or(0, |p| p.sheet + 1);
            format!("{id} glued to {} (sheet {sheet})", onto.join(" and "))
        })
        .collect()
}

pub fn order_svg(layout: &Layout, options: &Options) -> String {
    let mut out = svg_open(options);
    let left = options.margin + 4.0;
    out.push_str(&format!(
        "<text x=\"{}\" y=\"{}\" font-size=\"5\">Gluing order</text>\n",
        number(left),
        number(options.margin + 8.0)
    ));
    for (k, line) in order_lines(layout).iter().enumerate() {
        out.push_str(&format!(
            "<text x=\"{}\" y=\"{}\" font-size=\"4\">{}</text>\n",
            number(left),
            number(options.margin + 18.0 + 7.0 * k as f64),
            escaped(line)
        ));
    }
    out.push_str("</svg>\n");
    out
}

fn pdf_text(text: &str) -> String {
    let mut out = String::from("(");
    for c in text.chars() {
        match c {
            '(' | ')' | '\\' => {
                out.push('\\');
                out.push(c);
            }
            ' '..='~' => out.push(c),
            _ => out.push('?'),
        }
    }
    out.push(')');
    out
}

fn pdf_path(points: &[P2], closed: bool) -> String {
    let mut out = String::new();
    for (k, p) in points.iter().enumerate() {
        out.push_str(&format!(
            "{} {} {}\n",
            number(p[0]),
            number(p[1]),
            if k == 0 { "m" } else { "l" }
        ));
    }
    if closed {
        out.push_str("h\n");
    }
    out
}

fn pdf_label(spot: P2, size: f64, text: &str) -> String {
    format!(
        "BT /F1 {} Tf 1 0 0 -1 {} {} Tm {} Tj ET\n",
        number(size),
        number(spot[0]),
        number(spot[1]),
        pdf_text(text)
    )
}

pub fn pdf<'a>(
    layout: &Layout,
    options: &Options,
    art: &dyn Fn(&str) -> Option<Picture<'a>>,
) -> Vec<u8> {
    let (wide, high) = (
        options.sheet[0] * POINTS_PER_MM,
        options.sheet[1] * POINTS_PER_MM,
    );
    let base = format!(
        "{k} 0 0 -{k} 0 {high:.4} cm\n",
        k = format!("{POINTS_PER_MM:.6}")
    );
    let mut images: Vec<Vec<u8>> = Vec::new();
    let mut pages: Vec<(String, Vec<usize>)> = Vec::new();
    for sheet in 0..layout.sheets {
        let (mut content, mut used) = (base.clone(), Vec::new());
        for piece in layout.pieces.iter().filter(|p| p.sheet == sheet) {
            let card = &piece.card;
            let [x0, y0, x1, y1] = bounds(&card.flat.outline);
            let m = piece.onto_sheet(options.bleed);
            content.push_str(&format!(
                "q {} {} {} {} {} {} cm\n",
                number(m[0]),
                number(m[1]),
                number(m[2]),
                number(m[3]),
                number(m[4]),
                number(m[5])
            ));
            if let Some(picture) = art(&card.flat.id) {
                let b = options.bleed;
                let (w, h) = (
                    x1 - x0 + 2.0 * picture.past[0],
                    y1 - y0 + 2.0 * picture.past[1],
                );
                content.push_str(&format!(
                    "q {} {} {} {} re W n {} 0 0 -{} {} {} cm /Im{} Do Q\n",
                    number(x0 - b),
                    number(y0 - b),
                    number(x1 - x0 + 2.0 * b),
                    number(y1 - y0 + 2.0 * b),
                    number(w),
                    number(h),
                    number(x0 - picture.past[0]),
                    number(y0 - picture.past[1] + h),
                    images.len()
                ));
                used.push(images.len());
                let [pw, ph] = picture.pixels;
                let mut object = format!("<< /Type /XObject /Subtype /Image /Width {pw} /Height {ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns {pw} >> /Length {} >>\nstream\n", picture.packed.len()).into_bytes();
                object.extend_from_slice(picture.packed);
                object.extend_from_slice(b"\nendstream");
                images.push(object);
            }
            for glue in &card.flat.glue {
                content.push_str(&format!(
                    "/glue BMC 0.85 g\n{}f\nEMC\n",
                    pdf_path(&glue.area, true)
                ));
            }
            content.push_str(&format!(
                "/cut BMC 0 G 0.25 w [] 0 d\n{}S\nEMC\n",
                pdf_path(&card.flat.outline, true)
            ));
            for crease in &card.flat.creases {
                let (tag, dash) = if crease.valley {
                    ("valley", "[4 2] 0 d")
                } else {
                    ("mountain", "[6 2 1 2] 0 d")
                };
                content.push_str(&format!(
                    "/{tag} BMC 0 G 0.25 w {dash}\n{}S\nEMC\n",
                    pdf_path(&crease.line, false)
                ));
            }
            content.push_str("0 g\n");
            content.push_str(&pdf_label(name_spot(card), LABEL_MM, &card.flat.id));
            for glue in &card.flat.glue {
                content.push_str(&pdf_label(
                    centre(&glue.area),
                    1.2,
                    &glue_label(&glue.to, &glue.line),
                ));
            }
            content.push_str("Q\n");
        }
        pages.push((content, used));
    }
    let left = options.margin + 4.0;
    let mut order = base.clone();
    order.push_str(&pdf_label(
        [left, options.margin + 8.0],
        5.0,
        "Gluing order",
    ));
    for (k, line) in order_lines(layout).iter().enumerate() {
        order.push_str(&pdf_label(
            [left, options.margin + 18.0 + 7.0 * k as f64],
            4.0,
            line,
        ));
    }
    pages.push((order, Vec::new()));

    let first_page = 4 + images.len();
    let kids: Vec<String> = (0..pages.len())
        .map(|k| format!("{} 0 R", first_page + 2 * k))
        .collect();
    let mut objects: Vec<Vec<u8>> = vec![
        b"<< /Type /Catalog /Pages 2 0 R >>".to_vec(),
        format!(
            "<< /Type /Pages /Kids [{}] /Count {} >>",
            kids.join(" "),
            pages.len()
        )
        .into_bytes(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
            .to_vec(),
    ];
    objects.extend(images);
    for (k, (content, used)) in pages.iter().enumerate() {
        let pictures: Vec<String> = used
            .iter()
            .map(|n| format!("/Im{n} {} 0 R", 4 + n))
            .collect();
        objects.push(format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {wide:.4} {high:.4}] /Resources << /Font << /F1 3 0 R >> /XObject << {} >> >> /Contents {} 0 R >>",
            pictures.join(" "), first_page + 2 * k + 1
        ).into_bytes());
        objects.push(
            format!(
                "<< /Length {} >>\nstream\n{content}endstream",
                content.len()
            )
            .into_bytes(),
        );
    }
    let mut out = b"%PDF-1.4\n".to_vec();
    let mut offsets = Vec::new();
    for (k, object) in objects.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n", k + 1).as_bytes());
        out.extend_from_slice(object);
        out.extend_from_slice(b"\nendobj\n");
    }
    let xref = out.len();
    out.extend_from_slice(
        format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1).as_bytes(),
    );
    for offset in offsets {
        out.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            objects.len() + 1
        )
        .as_bytes(),
    );
    out
}
