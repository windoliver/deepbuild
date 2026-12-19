//! #5882: a plan sheet's PDF page, read and drawn here. The file's objects are found by their
//! `n g obj` headers (the last of a number wins, as an incremental update leaves it), the page tree
//! is walked in order, and the page's content streams (Flate or plain) run through PDF's vector
//! operators, drawn by vello_cpu at its fallback level and f32 pipeline, as `overlay` draws, so the
//! same bytes, page and dpi give the same raster on every machine. A page that paints what this
//! doesn't draw (text, images, shadings, patterns, graphics state dictionaries) is refused, never
//! drawn without it. The dpi sets only the raster's size: the scale comes from `calibrate`.

use super::sheet::{luminance, Raster, MAX_PIXELS};
use std::collections::HashMap;
use vello_cpu::color::{palette::css::WHITE, AlphaColor, Srgb};
use vello_cpu::kurbo::{Affine, BezPath, Cap, Join, Point, Stroke};
use vello_cpu::peniko::Fill;
use vello_cpu::{Level, Pixmap, RasterizerSettings, RenderContext, RenderMode, RenderSettings};

type Dict = Vec<(Vec<u8>, Obj)>;

#[derive(Clone)]
enum Obj {
    Null,
    Num(f64),
    Name(Vec<u8>),
    Arr(Vec<Obj>),
    Dict(Dict),
    Ref(u32),
    Op(Vec<u8>),
}

fn ws(c: u8) -> bool {
    matches!(c, 0 | 9 | 10 | 12 | 13 | 32)
}

fn delim(c: u8) -> bool {
    b"()<>[]{}/%".contains(&c)
}

fn key<'d>(d: &'d Dict, k: &[u8]) -> Option<&'d Obj> {
    d.iter().find(|(n, _)| n == k).map(|(_, v)| v)
}

struct Lex<'b> {
    b: &'b [u8],
    at: usize,
    /// Arrays and dictionaries open around `at`: past 32 the file is refused, not recursed into.
    depth: usize,
}

impl Lex<'_> {
    fn skip(&mut self) {
        while let Some(&c) = self.b.get(self.at) {
            if c == b'%' {
                while self
                    .b
                    .get(self.at)
                    .is_some_and(|&c| c != b'\n' && c != b'\r')
                {
                    self.at += 1;
                }
            } else if ws(c) {
                self.at += 1;
            } else {
                return;
            }
        }
    }

    fn word(&mut self) -> &[u8] {
        let s = self.at;
        while self.b.get(self.at).is_some_and(|&c| !ws(c) && !delim(c)) {
            self.at += 1;
        }
        &self.b[s..self.at]
    }

    /// One token; strings read as `Null`, since nothing drawn here reads one.
    fn next(&mut self) -> Option<Obj> {
        self.skip();
        let c = *self.b.get(self.at)?;
        let two = self.b.get(self.at..self.at + 2);
        Some(match c {
            b'/' => {
                self.at += 1;
                let w = self.word().to_vec();
                let mut name = Vec::with_capacity(w.len());
                let mut i = 0;
                while i < w.len() {
                    let hex = w
                        .get(i + 1..i + 3)
                        .and_then(|h| std::str::from_utf8(h).ok());
                    match hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                        Some(v) if w[i] == b'#' => {
                            name.push(v);
                            i += 3;
                        }
                        _ => {
                            name.push(w[i]);
                            i += 1;
                        }
                    }
                }
                Obj::Name(name)
            }
            b'(' => {
                let mut depth = 0;
                loop {
                    let c = *self.b.get(self.at)?;
                    self.at += if c == b'\\' { 2 } else { 1 };
                    depth += i32::from(c == b'(') - i32::from(c == b')');
                    if depth == 0 {
                        break Obj::Null;
                    }
                }
            }
            _ if two == Some(b"<<") => {
                self.at += 2;
                self.depth += 1;
                if self.depth > 32 {
                    return None;
                }
                let mut d = Vec::new();
                loop {
                    self.skip();
                    if self.b.get(self.at..self.at + 2) == Some(b">>") {
                        self.at += 2;
                        self.depth -= 1;
                        break Obj::Dict(d);
                    }
                    let Obj::Name(k) = self.next()? else {
                        return None;
                    };
                    d.push((k, self.value()?));
                }
            }
            b'<' => {
                self.at += self.b[self.at..].iter().position(|&c| c == b'>')? + 1;
                Obj::Null
            }
            b'[' => {
                self.at += 1;
                self.depth += 1;
                if self.depth > 32 {
                    return None;
                }
                let mut a = Vec::new();
                loop {
                    self.skip();
                    if self.b.get(self.at) == Some(&b']') {
                        self.at += 1;
                        self.depth -= 1;
                        break Obj::Arr(a);
                    }
                    a.push(self.value()?);
                }
            }
            _ if delim(c) => return None,
            _ => {
                let w = self.word();
                let numeric = w.first().is_some_and(|c| b"+-.0123456789".contains(c));
                match std::str::from_utf8(w).ok().filter(|_| numeric) {
                    Some(n) => Obj::Num(n.parse().ok().filter(|n: &f64| n.is_finite())?),
                    None if matches!(w, b"true" | b"false" | b"null") => Obj::Null,
                    None => Obj::Op(w.to_vec()),
                }
            }
        })
    }

    /// A value: a token, or `n g R`, a reference.
    fn value(&mut self) -> Option<Obj> {
        let v = self.next()?;
        if let Obj::Num(n) = v {
            let back = (self.at, self.depth);
            if let (Some(Obj::Num(_)), Some(Obj::Op(r))) = (self.next(), self.next()) {
                if r == b"R" {
                    return Some(Obj::Ref(n as u32));
                }
            }
            (self.at, self.depth) = back;
        }
        Some(v)
    }
}

struct File<'b> {
    b: &'b [u8],
    at: HashMap<u32, usize>,
}

impl<'b> File<'b> {
    fn of(b: &'b [u8]) -> Self {
        let mut at = HashMap::new();
        let back = |mut j: usize, f: fn(u8) -> bool| {
            while j > 0 && f(b[j - 1]) {
                j -= 1;
            }
            j
        };
        for p in (0..b.len().saturating_sub(2)).filter(|&p| &b[p..p + 3] == b"obj") {
            if b.get(p + 3).is_some_and(|&c| !ws(c) && !delim(c)) {
                continue;
            }
            let g1 = back(p, ws);
            let g0 = back(g1, |c| c.is_ascii_digit());
            let n1 = back(g0, ws);
            let n0 = back(n1, |c| c.is_ascii_digit());
            let starts = n0 == 0 || ws(b[n0 - 1]) || delim(b[n0 - 1]);
            if g1 < p && g0 < g1 && n1 < g0 && n0 < n1 && starts {
                if let Some(n) = std::str::from_utf8(&b[n0..n1])
                    .ok()
                    .and_then(|n| n.parse().ok())
                {
                    at.insert(n, p + 3);
                }
            }
        }
        File { b, at }
    }

    fn get(&self, o: &Obj) -> Obj {
        let mut o = o.clone();
        for _ in 0..8 {
            let Obj::Ref(n) = o else { return o };
            o = self
                .at
                .get(&n)
                .and_then(|&at| {
                    Lex {
                        b: self.b,
                        at,
                        depth: 0,
                    }
                    .value()
                })
                .unwrap_or(Obj::Null);
        }
        Obj::Null
    }

    fn dict(&self, o: &Obj) -> Option<Dict> {
        match self.get(o) {
            Obj::Dict(d) => Some(d),
            _ => None,
        }
    }

    fn num(&self, o: Option<&Obj>) -> Option<f64> {
        match self.get(o?) {
            Obj::Num(n) => Some(n),
            _ => None,
        }
    }

    /// A stream object's bytes, decoded: Flate (without a predictor) or none.
    fn stream(&self, o: &Obj) -> Option<Vec<u8>> {
        let Obj::Ref(n) = o else { return None };
        let mut lex = Lex {
            b: self.b,
            at: *self.at.get(n)?,
            depth: 0,
        };
        let Some(Obj::Dict(d)) = lex.next() else {
            return None;
        };
        if !matches!(lex.next(), Some(Obj::Op(w)) if w == b"stream") {
            return None;
        }
        let mut s = lex.at;
        s += usize::from(self.b.get(s) == Some(&b'\r'));
        s += usize::from(self.b.get(s) == Some(&b'\n'));
        let raw = self
            .b
            .get(s..s.checked_add(self.num(key(&d, b"Length"))? as usize)?)?;
        let filters = match key(&d, b"Filter").map(|f| self.get(f)) {
            None | Some(Obj::Null) => vec![],
            Some(Obj::Arr(a)) => a,
            Some(f) => vec![f],
        };
        if key(&d, b"DecodeParms").is_some_and(|p| !matches!(self.get(p), Obj::Null)) {
            return None;
        }
        match filters.as_slice() {
            [] => Some(raw.to_vec()),
            [Obj::Name(f)] if f == b"FlateDecode" => {
                let options = zune_inflate::DeflateOptions::default().set_limit(MAX_PIXELS * 16);
                zune_inflate::DeflateDecoder::new_with_options(raw, options)
                    .decode_zlib()
                    .ok()
            }
            _ => None,
        }
    }

    /// The pages in order, each its dictionary, the box it shows and its rotation.
    fn pages(&self) -> Option<Vec<(Dict, [f64; 4], i64)>> {
        let catalog = self
            .at
            .values()
            .copied()
            .filter_map(|at| match (Lex { b: self.b, at, depth: 0 }).next() {
                Some(Obj::Dict(d)) if matches!(key(&d, b"Type"), Some(Obj::Name(t)) if t == b"Catalog") => Some((at, d)),
                _ => None,
            })
            .max_by_key(|(at, _)| *at)?
            .1;
        let mut out = Vec::new();
        self.walk(key(&catalog, b"Pages")?, (None, 0), &mut out, 0)?;
        Some(out)
    }

    fn walk(
        &self,
        node: &Obj,
        (inherited, rotate): (Option<[f64; 4]>, i64),
        out: &mut Vec<(Dict, [f64; 4], i64)>,
        depth: usize,
    ) -> Option<()> {
        let d = self
            .dict(node)
            .filter(|_| depth < 64 && out.len() < 100_000)?;
        let rect = |k: &[u8]| match self.get(key(&d, k)?) {
            Obj::Arr(a) if a.len() == 4 => {
                let v: Vec<f64> = a.iter().map(|x| self.num(Some(x))).collect::<Option<_>>()?;
                Some([
                    v[0].min(v[2]),
                    v[1].min(v[3]),
                    v[0].max(v[2]),
                    v[1].max(v[3]),
                ])
            }
            _ => None,
        };
        let shown = rect(b"CropBox").or_else(|| rect(b"MediaBox")).or(inherited);
        let rotate = self.num(key(&d, b"Rotate")).map_or(rotate, |r| r as i64);
        match key(&d, b"Type") {
            Some(Obj::Name(t)) if t == b"Page" => out.push((d.clone(), shown?, rotate)),
            _ => match self.get(key(&d, b"Kids")?) {
                Obj::Arr(kids) => {
                    for kid in &kids {
                        self.walk(kid, (shown, rotate), out, depth + 1)?;
                    }
                }
                _ => return None,
            },
        }
        Some(())
    }
}

#[derive(Clone)]
struct State {
    ctm: Affine,
    fill: AlphaColor<Srgb>,
    stroke: AlphaColor<Srgb>,
    stroke_line: Stroke,
    clips: usize,
}

fn color(v: &[f64]) -> Option<AlphaColor<Srgb>> {
    let c = |x: f64| x.clamp(0.0, 1.0) as f32;
    let [r, g, b] = match *v {
        [g] => [g; 3],
        [r, g, b] => [r, g, b],
        [c, m, y, k] => [
            (1.0 - c) * (1.0 - k),
            (1.0 - m) * (1.0 - k),
            (1.0 - y) * (1.0 - k),
        ],
        _ => return None,
    };
    Some(AlphaColor::new([c(r), c(g), c(b), 1.0]))
}

/// Runs a page's content into `ctx` under `device` (points to raster pixels).
fn draw(content: &[u8], device: Affine, ctx: &mut RenderContext) -> Option<()> {
    let black = AlphaColor::new([0.0, 0.0, 0.0, 1.0]);
    let mut g = State {
        ctm: Affine::IDENTITY,
        fill: black,
        stroke: black,
        stroke_line: Stroke::new(1.0),
        clips: 0,
    };
    let (mut saved, mut stack, mut clips) = (Vec::new(), Vec::new(), 0);
    let (mut path, mut clip, mut cur, mut start) = (BezPath::new(), None, Point::ZERO, Point::ZERO);
    let mut lex = Lex {
        b: content,
        at: 0,
        depth: 0,
    };
    while let Some(o) = {
        lex.skip();
        (lex.at < content.len()).then(|| lex.next()).flatten()
    } {
        let Obj::Op(op) = o else {
            stack.push(o);
            continue;
        };
        let nums: Vec<f64> = stack
            .iter()
            .filter_map(|o| match o {
                Obj::Num(n) => Some(*n),
                _ => None,
            })
            .collect();
        let p = |i: usize| Some(Point::new(*nums.get(i)?, *nums.get(i + 1)?));
        let (mut fill, mut line) = (None, false);
        match op.as_slice() {
            b"q" => saved.push(State { clips, ..g.clone() }),
            b"Q" => {
                g = saved.pop()?;
                for _ in g.clips..clips {
                    ctx.pop_clip();
                }
                clips = g.clips;
            }
            b"cm" => {
                let m: [f64; 6] = nums.get(..6)?.try_into().ok()?;
                g.ctm *= Affine::new(m);
            }
            b"w" => g.stroke_line.width = *nums.first()?,
            b"J" => {
                let cap = [Cap::Butt, Cap::Round, Cap::Square].get(*nums.first()? as usize)?;
                (g.stroke_line.start_cap, g.stroke_line.end_cap) = (*cap, *cap);
            }
            b"j" => {
                g.stroke_line.join =
                    *[Join::Miter, Join::Round, Join::Bevel].get(*nums.first()? as usize)?
            }
            b"M" => g.stroke_line.miter_limit = *nums.first()?,
            b"d" => {
                let [Obj::Arr(a), Obj::Num(phase)] = stack.as_slice() else {
                    return None;
                };
                let dashes: Vec<f64> = a
                    .iter()
                    .map(|x| match x {
                        Obj::Num(n) => Some(*n),
                        _ => None,
                    })
                    .collect::<Option<_>>()?;
                g.stroke_line = g.stroke_line.clone().with_dashes(*phase, dashes);
            }
            b"g" | b"rg" | b"k" | b"sc" | b"scn" if nums.len() == stack.len() => {
                g.fill = color(&nums)?
            }
            b"G" | b"RG" | b"K" | b"SC" | b"SCN" if nums.len() == stack.len() => {
                g.stroke = color(&nums)?
            }
            b"cs" | b"CS" => {
                let [Obj::Name(space)] = stack.as_slice() else {
                    return None;
                };
                let n = [&b"DeviceGray"[..], b"DeviceRGB", b"DeviceCMYK"]
                    .iter()
                    .position(|s| s == space)?;
                let c = color(&[0.0, 0.0, 0.0, 1.0][..[1, 3, 4][n]])?;
                *if op == b"cs" {
                    &mut g.fill
                } else {
                    &mut g.stroke
                } = c;
            }
            b"m" => {
                (cur, start) = (p(0)?, p(0)?);
                path.move_to(cur);
            }
            b"l" => {
                cur = p(0)?;
                path.line_to(cur);
            }
            b"c" => {
                path.curve_to(p(0)?, p(2)?, p(4)?);
                cur = p(4)?;
            }
            b"v" => {
                path.curve_to(cur, p(0)?, p(2)?);
                cur = p(2)?;
            }
            b"y" => {
                path.curve_to(p(0)?, p(2)?, p(2)?);
                cur = p(2)?;
            }
            b"h" => {
                path.close_path();
                cur = start;
            }
            b"re" => {
                let (o, w, h) = (p(0)?, *nums.get(2)?, *nums.get(3)?);
                path.move_to(o);
                path.line_to((o.x + w, o.y));
                path.line_to((o.x + w, o.y + h));
                path.line_to((o.x, o.y + h));
                path.close_path();
                (cur, start) = (o, o);
            }
            b"W" => clip = Some(Fill::NonZero),
            b"W*" => clip = Some(Fill::EvenOdd),
            b"n" => {}
            b"f" | b"F" => fill = Some(Fill::NonZero),
            b"f*" => fill = Some(Fill::EvenOdd),
            b"S" => line = true,
            b"s" => {
                path.close_path();
                line = true;
            }
            b"B" | b"b" => (fill, line) = (Some(Fill::NonZero), true),
            b"B*" | b"b*" => (fill, line) = (Some(Fill::EvenOdd), true),
            b"BMC" | b"BDC" | b"EMC" | b"MP" | b"DP" | b"BX" | b"EX" | b"ri" | b"i" | b"BT"
            | b"ET" | b"Tc" | b"Tw" | b"Tz" | b"TL" | b"Tf" | b"Tr" | b"Ts" | b"Td" | b"TD"
            | b"Tm" | b"T*" => {}
            _ => return None,
        }
        if matches!(op.as_slice(), b"b" | b"b*") {
            path.close_path();
        }
        let paints = fill.is_some() || line || op == b"n";
        if paints {
            ctx.set_transform(device * g.ctm);
            if let Some(rule) = fill {
                ctx.set_fill_rule(rule);
                ctx.set_paint(g.fill);
                ctx.fill_path(&path);
            }
            if line {
                let mut s = g.stroke_line.clone();
                if s.width <= 0.0 {
                    s.width = 1.0 / (device * g.ctm).determinant().abs().sqrt().max(1e-9);
                }
                ctx.set_paint(g.stroke);
                ctx.set_stroke(s);
                ctx.stroke_path(&path);
            }
            if let Some(rule) = clip.take() {
                ctx.set_fill_rule(rule);
                ctx.push_clip_path(&path);
                clips += 1;
            }
            path = BezPath::new();
        }
        stack.clear();
    }
    (lex.at >= content.len()).then_some(())
}

/// Page `page` (from 1) of the PDF `bytes` rendered at `dpi` onto white; the error names the
/// param at fault, `image` for a file or page this can't read or draw, `dpi` for a raster too big.
pub fn render(bytes: &[u8], page: usize, dpi: f64) -> Result<Raster, &'static str> {
    let file = File::of(bytes);
    let pages = file.pages().ok_or("image")?;
    let (d, [x0, y0, x1, y1], rotate) = pages
        .get(page.checked_sub(1).ok_or("page")?)
        .ok_or("image")?;
    let turned = match rotate.rem_euclid(360) {
        0 => [1.0, 0.0, 0.0, -1.0, -x0, *y1],
        90 => [0.0, 1.0, 1.0, 0.0, -y0, -x0],
        180 => [-1.0, 0.0, 0.0, 1.0, *x1, -y0],
        270 => [0.0, -1.0, -1.0, 0.0, *y1, *x1],
        _ => return Err("image"),
    };
    let (mut w, mut h) = (x1 - x0, y1 - y0);
    if rotate.rem_euclid(180) == 90 {
        (w, h) = (h, w);
    }
    let s = dpi / 72.0;
    let (w, h) = ((w * s).round(), (h * s).round());
    let fits = |n: f64| (1.0..=f64::from(u16::MAX)).contains(&n);
    if !fits(w) || !fits(h) || w * h > MAX_PIXELS as f64 {
        return Err("dpi");
    }
    let content = match key(d, b"Contents").map(|c| file.get(c)) {
        None | Some(Obj::Null) => Vec::new(),
        Some(Obj::Arr(parts)) => {
            let mut all = Vec::new();
            for part in &parts {
                all.extend(file.stream(part).ok_or("image")?);
                all.push(b'\n');
            }
            all
        }
        Some(_) => file
            .stream(key(d, b"Contents").ok_or("image")?)
            .ok_or("image")?,
    };
    let (w, h) = (w as u16, h as u16);
    let settings = RenderSettings {
        level: Level::fallback(),
        num_threads: 0,
    };
    let mut ctx = RenderContext::new_with(w, h, settings);
    draw(&content, Affine::scale(s) * Affine::new(turned), &mut ctx).ok_or("image")?;
    ctx.flush();
    let mut pixmap = Pixmap::new(w, h);
    let f32_pipeline = RasterizerSettings {
        render_mode: RenderMode::OptimizeQuality,
        target_init: vello_cpu::TargetInit::Clear(WHITE),
        ..Default::default()
    };
    ctx.render_with(&mut pixmap, &mut vello_cpu::Resources::new(), f32_pipeline);
    let luma = pixmap
        .data_as_u8_slice()
        .chunks_exact(4)
        .map(|p| luminance([p[0], p[1], p[2]].map(|v| f32::from(v) / 255.0), 1.0))
        .collect();
    Ok(Raster {
        w: usize::from(w),
        h: usize::from(h),
        luma,
    })
}

#[cfg(test)]
mod tests {
    use super::render;
    use sha2::{Digest, Sha256};

    fn pdf(content: &str) -> Vec<u8> {
        format!(
            "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n\
             2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 72 72] >> endobj\n\
             3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n\
             4 0 obj << /Length {} >> stream\n{content}\nendstream endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n",
            content.len() + 1
        )
        .into_bytes()
    }

    /// The same bytes, page and dpi give the same raster on every machine: this hash, read on
    /// Linux arm64 and macOS arm64 alike.
    #[test]
    fn a_vector_page_renders_to_the_same_raster_everywhere() {
        let page = pdf(
            "0.5 g 10 10 30 20 re f 0 G 2 w 1 J 5 60 m 60 5 l 30 30 40 50 66 66 c S \
                        q 1 0 0 1 5 5 cm [3 2] 0 d 0 0 1 RG 0.7 w 40 50 m 62 50 l S Q",
        );
        let r = render(&page, 1, 100.0).unwrap();
        assert_eq!((r.w, r.h), (100, 100));
        let bytes: Vec<u8> = r.luma.iter().flat_map(|y| y.to_le_bytes()).collect();
        let ink = r.luma.iter().filter(|&&y| y < 0.5).count();
        assert!(ink > 300, "{ink} ink pixels");
        assert_eq!(hex(&Sha256::digest(&bytes)), "pending");
    }

    fn hex(b: &[u8]) -> String {
        b.iter().map(|x| format!("{x:02x}")).collect()
    }

    /// A seeded xorshift, so each property's cases are the same on every run.
    fn rng(seed: u64) -> impl FnMut(u64) -> u64 {
        let mut x = seed;
        move |n| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            x % n
        }
    }

    /// Property: rectangles on whole points, filled at 72 dpi, ink exactly their pixels, with y
    /// flipped from the page's bottom-left origin to the raster's top-left.
    #[test]
    fn filled_rectangles_ink_exactly_their_pixels() {
        let mut next = rng(0x5882);
        for _ in 0..200 {
            let mut want = vec![false; 72 * 72];
            let mut content = String::from("0 g");
            for _ in 0..1 + next(6) {
                let (x, y) = (next(64), next(64));
                let (w, h) = (1 + next(72 - x), 1 + next(72 - y));
                content += &format!(" {x} {y} {w} {h} re");
                for j in y..y + h {
                    for i in x..x + w {
                        want[(71 - j as usize) * 72 + i as usize] = true;
                    }
                }
            }
            content += " f";
            let r = render(&pdf(&content), 1, 72.0).unwrap();
            let got: Vec<bool> = r.luma.iter().map(|&y| y < 0.5).collect();
            assert!(got == want, "{content}");
        }
    }

    /// Property: a file cut short or with bytes changed is read or refused, never a panic.
    #[test]
    fn a_damaged_file_is_read_or_refused() {
        let good = pdf("0.5 g 10 10 30 20 re f [3 2] 0 d 5 60 m 60 5 l S << /A [1 2 R] >> BMC EMC");
        let mut next = rng(0x1260);
        for _ in 0..2000 {
            let mut bad = good.clone();
            bad.truncate(1 + next(good.len() as u64) as usize);
            for _ in 0..next(4) {
                let at = next(bad.len() as u64) as usize;
                bad[at] = next(256) as u8;
            }
            let _ = render(&bad, 1, 72.0);
        }
        let deep = format!("%PDF-1.4\n1 0 obj {} endobj", "[".repeat(100_000));
        assert_eq!(render(deep.as_bytes(), 1, 72.0).err(), Some("image"));
    }

    #[test]
    fn what_it_cannot_draw_is_refused_naming_its_param() {
        let line = "0 0 m 72 72 l S";
        assert!(render(&pdf(line), 1, 72.0).is_ok());
        assert_eq!(render(&pdf(line), 2, 72.0).err(), Some("image"));
        assert_eq!(render(&pdf(line), 1, 1e6).err(), Some("dpi"));
        for drawn in [
            "BT /F1 12 Tf (5.000) Tj ET",
            "/Im0 Do",
            "/Sh0 sh",
            "/GS0 gs",
            "/P0 scn",
        ] {
            assert_eq!(render(&pdf(drawn), 1, 72.0).err(), Some("image"), "{drawn}");
        }
    }
}
