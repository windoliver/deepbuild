//! The SVG the job writes: every glyph an outline and every rule a path, each in the group of the
//! part it belongs to, painted only in `currentColor`, with no `<text>`, no `<use>` and no outside
//! reference. Coordinates are absolute and written to hundredths, so the same layout gives the same
//! bytes.

use deep_math_layout::{MathFont, OutlinePen, Placed};

/// What one part drew: its paths, its box and its glyph count.
#[derive(Default)]
pub struct Drawn {
    pub paths: Vec<String>,
    pub glyphs: u32,
    bounds: Option<[f64; 4]>,
}

impl Drawn {
    /// The box `[x, y, w, h]`, rounded as the SVG's coordinates are.
    pub fn bbox(&self) -> [f64; 4] {
        self.bounds.map_or([0.0; 4], |[x0, y0, x1, y1]| {
            [round(x0), round(y0), round(x1 - x0), round(y1 - y0)]
        })
    }

    fn grow(&mut self, x: f64, y: f64) {
        let b = self.bounds.get_or_insert([x, y, x, y]);
        b[0] = b[0].min(x);
        b[1] = b[1].min(y);
        b[2] = b[2].max(x);
        b[3] = b[3].max(y);
    }
}

/// Gives each part what it drew, in the order the layout placed it.
pub fn draw(font: &MathFont, items: &[Placed], parts: usize) -> Vec<Drawn> {
    let mut out: Vec<Drawn> = (0..parts).map(|_| Drawn::default()).collect();
    for item in items {
        match *item {
            Placed::Glyph {
                gid,
                x,
                y,
                size,
                part,
            } => {
                let Some(drawn) = out.get_mut(part as usize) else {
                    continue;
                };
                let mut pen = Pen {
                    x,
                    y,
                    scale: size / font.units_per_em(),
                    d: String::from(PATH_OPEN),
                    drawn,
                };
                font.draw(gid, &mut pen);
                let mut d = std::mem::take(&mut pen.d);
                if d.len() > PATH_OPEN.len() {
                    d.push_str("\" fill=\"currentColor\"/>");
                    drawn.paths.push(d);
                }
                drawn.glyphs += 1;
            }
            Placed::Rule {
                x0,
                y0,
                x1,
                y1,
                thickness,
                part,
            } => {
                let Some(drawn) = out.get_mut(part as usize) else {
                    continue;
                };
                drawn.grow(x0, y0);
                drawn.grow(x1, y1);
                drawn.paths.push(format!(
                    "<path d=\"M{} {}L{} {}\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"{}\"/>",
                    num(x0),
                    num(y0),
                    num(x1),
                    num(y1),
                    num(thickness)
                ));
            }
        }
    }
    out
}

const PATH_OPEN: &str = "<path d=\"";

/// A glyph's outline in the formula's space: font units scaled, y flipped.
struct Pen<'a> {
    x: f64,
    y: f64,
    scale: f64,
    d: String,
    drawn: &'a mut Drawn,
}

impl Pen<'_> {
    fn at(&mut self, x: f32, y: f32) {
        let (x, y) = (
            self.x + f64::from(x) * self.scale,
            self.y - f64::from(y) * self.scale,
        );
        self.drawn.grow(x, y);
        push_num(&mut self.d, x);
        self.d.push(' ');
        push_num(&mut self.d, y);
    }
}

impl OutlinePen for Pen<'_> {
    fn move_to(&mut self, x: f32, y: f32) {
        self.d.push('M');
        self.at(x, y);
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.d.push('L');
        self.at(x, y);
    }
    fn quad_to(&mut self, x1: f32, y1: f32, x: f32, y: f32) {
        self.d.push('Q');
        self.at(x1, y1);
        self.d.push(' ');
        self.at(x, y);
    }
    fn curve_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, x: f32, y: f32) {
        self.d.push('C');
        self.at(x1, y1);
        self.d.push(' ');
        self.at(x2, y2);
        self.d.push(' ');
        self.at(x, y);
    }
    fn close(&mut self) {
        self.d.push('Z');
    }
}

/// A number to hundredths, as the SVG writes it, never negative zero.
pub fn round(v: f64) -> f64 {
    let r = (v * 100.0).round() / 100.0;
    if r == 0.0 {
        0.0
    } else {
        r
    }
}

/// A coordinate to hundredths, with no trailing zeros and no negative zero.
pub fn num(v: f64) -> String {
    let mut out = String::new();
    push_num(&mut out, v);
    out
}

fn push_num(out: &mut String, v: f64) {
    let n = (v * 100.0).round() as i64;
    if n == 0 {
        out.push('0');
        return;
    }
    if n < 0 {
        out.push('-');
    }
    let n = n.unsigned_abs();
    let mut digits = [0u8; 20];
    let mut at = digits.len();
    let mut int = n / 100;
    loop {
        at -= 1;
        digits[at] = b'0' + (int % 10) as u8;
        int /= 10;
        if int == 0 {
            break;
        }
    }
    out.extend(digits[at..].iter().map(|&d| char::from(d)));
    let frac = n % 100;
    if frac != 0 {
        out.push('.');
        out.push(char::from(b'0' + (frac / 10) as u8));
        if !frac.is_multiple_of(10) {
            out.push(char::from(b'0' + (frac % 10) as u8));
        }
    }
}

/// XML-escapes text for an attribute or an element.
pub fn escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\n' => out.push_str("&#10;"),
            c => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_are_written_to_hundredths() {
        assert_eq!(num(0.004), "0");
        assert_eq!(num(-0.004), "0");
        assert_eq!(num(12.3456), "12.35");
        assert_eq!(num(12.3), "12.3");
        assert_eq!(num(-0.05), "-0.05");
        assert_eq!(num(7.0), "7");
    }
}
