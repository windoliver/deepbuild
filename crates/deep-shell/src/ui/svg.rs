// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::sync::Arc;

use roxmltree::{Document, Node};
use tiny_skia::{
    FillRule, LineCap, LineJoin, Mask, MaskType, Paint, Path, PathBuilder, Pixmap, PixmapPaint,
    Rect, Stroke, Transform,
};

use super::app::App;
use super::color::Hsla;
use super::element::{Element, ElementId, GlobalElementId, InspectorElementId};
use super::geometry::{Bounds, Corners, Pixels};
use super::layout::LayoutId;
use super::scene::{ImageFrame, RenderImage};
use super::style::{Style, Styled};
use super::window::Window;

#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub struct Radians(pub f32);

pub fn radians(value: f32) -> Radians {
    Radians(value)
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Transformation {
    rotate: Radians,
}

impl Transformation {
    pub fn rotate(rotate: impl Into<Radians>) -> Self {
        Transformation {
            rotate: rotate.into(),
        }
    }
}

pub struct Svg {
    style: Style,
    data: Option<(u64, Arc<[u8]>)>,
    transformation: Transformation,
}

pub fn svg() -> Svg {
    Svg {
        style: Style::default(),
        data: None,
        transformation: Transformation::default(),
    }
}

impl Svg {
    pub fn data(mut self, data: &[u8]) -> Self {
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        data.hash(&mut hasher);
        self.data = Some((hasher.finish(), Arc::from(data)));
        self
    }

    pub fn with_transformation(mut self, transformation: Transformation) -> Self {
        self.transformation = transformation;
        self
    }
}

impl Styled for Svg {
    fn style(&mut self) -> &mut Style {
        &mut self.style
    }
}

impl Element for Svg {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        (window.request_layout(self.style.clone(), None, cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        window: &mut Window,
        _: &mut App,
    ) {
        let (Some((hash, data)), Some(color)) = (&self.data, self.style.text.color) else {
            return;
        };
        let scale = window.scale_factor();
        let key = RasterKey {
            data: *hash,
            size: [bounds.size.width.0, bounds.size.height.0]
                .map(|side| (side * scale).round().max(0.) as u32),
            color: [color.h, color.s, color.l, color.a].map(f32::to_bits),
            rotate: self.transformation.rotate.0.to_bits(),
        };
        let raster = RASTERS.with(|rasters| rasters.borrow_mut().get(key, data, color));
        if let Some(image) = raster {
            super::glyph_tiles::note_svg(image.id, *hash, key.size);
            let _ = window.paint_image(bounds, bounds, Corners::default(), image, 0, false);
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
struct RasterKey {
    data: u64,
    size: [u32; 2],
    color: [u32; 4],
    rotate: u32,
}

const KEPT_RASTERS: usize = 256;

#[derive(Default)]
struct Rasters {
    current: HashMap<RasterKey, Arc<RenderImage>>,
    previous: HashMap<RasterKey, Arc<RenderImage>>,
}

thread_local! {
    static RASTERS: RefCell<Rasters> = RefCell::default();
}

impl Rasters {
    fn get(&mut self, key: RasterKey, data: &[u8], color: Hsla) -> Option<Arc<RenderImage>> {
        if let Some(image) = self.current.get(&key) {
            return Some(image.clone());
        }
        let image = match self.previous.remove(&key) {
            Some(image) => image,
            None => Arc::new(rasterize(
                data,
                key.size,
                color,
                f32::from_bits(key.rotate),
            )?),
        };
        if self.current.len() >= KEPT_RASTERS {
            self.previous = std::mem::take(&mut self.current);
        }
        self.current.insert(key, image.clone());
        Some(image)
    }
}

fn rasterize(
    data: &[u8],
    [width, height]: [u32; 2],
    color: Hsla,
    rotate: f32,
) -> Option<RenderImage> {
    let doc = Document::parse(std::str::from_utf8(data).ok()?).ok()?;
    let root = doc.root_element();
    if root.tag_name().name() != "svg" {
        return None;
    }
    let [x, y, drawn_width, drawn_height] = view_box(root)?;
    let mut pixmap = Pixmap::new(width, height)?;
    let transform = Transform::from_translate(-x, -y)
        .post_scale(width as f32 / drawn_width, height as f32 / drawn_height)
        .post_rotate_at(rotate.to_degrees(), width as f32 / 2., height as f32 / 2.);
    draw(
        &doc,
        root,
        transform,
        Look::default(),
        1.,
        false,
        &mut pixmap,
    );
    let tint = color.to_rgb();
    let [b, g, r] = [tint.b, tint.g, tint.r].map(|c| (c.clamp(0., 1.) * 255.).round() as u8);
    let bgra = pixmap
        .data()
        .as_chunks::<4>()
        .0
        .iter()
        .flat_map(|px| {
            [
                b,
                g,
                r,
                (f32::from(px[3]) * tint.a.clamp(0., 1.)).round() as u8,
            ]
        })
        .collect();
    Some(RenderImage::new([ImageFrame::new(width, height, bgra)]))
}

fn view_box(root: Node) -> Option<[f32; 4]> {
    if let Some([x, y, width, height]) = root
        .attribute("viewBox")
        .and_then(|text| <[f32; 4]>::try_from(numbers(text)).ok())
    {
        if width > 0. && height > 0. {
            return Some([x, y, width, height]);
        }
    }
    let side = |name: &str| {
        root.attribute(name)
            .and_then(|text| text.trim().trim_end_matches("px").parse::<f32>().ok())
            .filter(|side| *side > 0.)
    };
    Some([0., 0., side("width")?, side("height")?])
}

#[derive(Clone, Copy)]
struct Look {
    fill: Option<[u8; 3]>,
    fill_opacity: f32,
    fill_rule: FillRule,
    stroke: Option<[u8; 3]>,
    stroke_opacity: f32,
    stroke_width: f32,
    cap: LineCap,
    join: LineJoin,
}

impl Default for Look {
    fn default() -> Self {
        Look {
            fill: Some([0; 3]),
            fill_opacity: 1.,
            fill_rule: FillRule::Winding,
            stroke: None,
            stroke_opacity: 1.,
            stroke_width: 1.,
            cap: LineCap::Butt,
            join: LineJoin::Miter,
        }
    }
}

impl Look {
    fn of(mut self, node: Node) -> Look {
        let number = |name: &str| {
            node.attribute(name)
                .and_then(|text| numbers(text).first().copied())
        };
        if let Some(text) = node.attribute("fill") {
            self.fill = ink(text, self.fill);
        }
        if let Some(text) = node.attribute("stroke") {
            self.stroke = ink(text, self.stroke);
        }
        self.fill_opacity = number("fill-opacity").unwrap_or(self.fill_opacity);
        self.stroke_opacity = number("stroke-opacity").unwrap_or(self.stroke_opacity);
        self.stroke_width = number("stroke-width").unwrap_or(self.stroke_width);
        self.fill_rule = match node.attribute("fill-rule") {
            Some("evenodd") => FillRule::EvenOdd,
            Some("nonzero") => FillRule::Winding,
            _ => self.fill_rule,
        };
        self.cap = match node.attribute("stroke-linecap") {
            Some("round") => LineCap::Round,
            Some("square") => LineCap::Square,
            Some("butt") => LineCap::Butt,
            _ => self.cap,
        };
        self.join = match node.attribute("stroke-linejoin") {
            Some("round") => LineJoin::Round,
            Some("bevel") => LineJoin::Bevel,
            Some("miter") => LineJoin::Miter,
            _ => self.join,
        };
        self
    }
}

fn ink(text: &str, inherited: Option<[u8; 3]>) -> Option<[u8; 3]> {
    let hex = |digits: &str| u8::from_str_radix(digits, 16).ok();
    match text.trim() {
        "none" => None,
        "black" | "currentColor" => Some([0; 3]),
        "white" => Some([255; 3]),
        code if code.len() == 7 && code.starts_with('#') => {
            Some([hex(&code[1..3]), hex(&code[3..5]), hex(&code[5..7])])
                .and_then(|[r, g, b]| Some([r?, g?, b?]))
                .or(inherited)
        }
        code if code.len() == 4 && code.starts_with('#') => {
            let mut rgb = [0; 3];
            for (at, digit) in code[1..].char_indices() {
                rgb[at] = hex(&digit.to_string().repeat(2)).unwrap_or(0);
            }
            Some(rgb)
        }
        _ => inherited,
    }
}

fn draw(
    doc: &Document,
    node: Node,
    transform: Transform,
    look: Look,
    opacity: f32,
    colored: bool,
    pixmap: &mut Pixmap,
) {
    let look = look.of(node);
    let transform = transform.pre_concat(transform_of(node));
    let opacity = opacity
        * node
            .attribute("opacity")
            .and_then(|text| numbers(text).first().copied())
            .unwrap_or(1.);
    let path = match node.tag_name().name() {
        "svg" | "g" => {
            let mask = node
                .attribute("mask")
                .and_then(|text| text.trim().strip_prefix("url(#")?.strip_suffix(')'))
                .and_then(|id| {
                    doc.descendants()
                        .find(|n| n.tag_name().name() == "mask" && n.attribute("id") == Some(id))
                });
            match mask {
                Some(mask) => {
                    draw_masked(doc, node, mask, transform, look, opacity, colored, pixmap)
                }
                None => {
                    for child in node.children().filter(Node::is_element) {
                        draw(doc, child, transform, look, opacity, colored, pixmap);
                    }
                }
            }
            return;
        }
        "path" => node.attribute("d").and_then(path_data),
        "rect" => {
            let number = |name: &str| {
                node.attribute(name)
                    .and_then(|text| numbers(text).first().copied())
                    .unwrap_or(0.)
            };
            Rect::from_xywh(number("x"), number("y"), number("width"), number("height"))
                .map(PathBuilder::from_rect)
        }
        _ => None,
    };
    let Some(path) = path else {
        return;
    };
    let ink = |rgb: [u8; 3]| if colored { rgb } else { [0; 3] };
    let mut paint = Paint::default();
    if let Some(fill) = look.fill {
        let [r, g, b] = ink(fill);
        paint.set_color_rgba8(r, g, b, alpha(opacity * look.fill_opacity));
        pixmap.fill_path(&path, &paint, look.fill_rule, transform, None::<&Mask>);
    }
    if let Some(stroke) = look.stroke {
        let [r, g, b] = ink(stroke);
        paint.set_color_rgba8(r, g, b, alpha(opacity * look.stroke_opacity));
        let stroke = Stroke {
            width: look.stroke_width,
            line_cap: look.cap,
            line_join: look.join,
            ..Stroke::default()
        };
        pixmap.stroke_path(&path, &paint, &stroke, transform, None);
    }
}

#[allow(clippy::too_many_arguments)]
fn draw_masked(
    doc: &Document,
    node: Node,
    mask: Node,
    transform: Transform,
    look: Look,
    opacity: f32,
    colored: bool,
    pixmap: &mut Pixmap,
) {
    let (Some(mut layer), Some(mut content)) = (
        Pixmap::new(pixmap.width(), pixmap.height()),
        Pixmap::new(pixmap.width(), pixmap.height()),
    ) else {
        return;
    };
    for child in node.children().filter(Node::is_element) {
        draw(doc, child, transform, look, opacity, colored, &mut layer);
    }
    for child in mask.children().filter(Node::is_element) {
        draw(
            doc,
            child,
            transform,
            Look::default(),
            1.,
            true,
            &mut content,
        );
    }
    let kind = match mask.attribute("mask-type") {
        Some("alpha") => MaskType::Alpha,
        _ => MaskType::Luminance,
    };
    layer.apply_mask(&Mask::from_pixmap(content.as_ref(), kind));
    pixmap.draw_pixmap(
        0,
        0,
        layer.as_ref(),
        &PixmapPaint::default(),
        Transform::identity(),
        None,
    );
}

fn transform_of(node: Node) -> Transform {
    let mut out = Transform::identity();
    for part in node.attribute("transform").unwrap_or_default().split(')') {
        let Some((name, args)) = part.split_once('(') else {
            continue;
        };
        let name = name.trim_matches(|c: char| c == ',' || c.is_whitespace());
        out = out.pre_concat(match (name, numbers(args).as_slice()) {
            ("translate", [x]) => Transform::from_translate(*x, 0.),
            ("translate", [x, y]) => Transform::from_translate(*x, *y),
            ("scale", [s]) => Transform::from_scale(*s, *s),
            ("scale", [x, y]) => Transform::from_scale(*x, *y),
            ("rotate", [angle]) => Transform::from_rotate(*angle),
            ("rotate", [angle, x, y]) => Transform::from_rotate_at(*angle, *x, *y),
            ("matrix", [a, b, c, d, e, f]) => Transform::from_row(*a, *b, *c, *d, *e, *f),
            _ => Transform::identity(),
        });
    }
    out
}

struct Lexer<'a> {
    text: &'a [u8],
    at: usize,
}

impl Lexer<'_> {
    fn skip(&mut self) {
        while self
            .text
            .get(self.at)
            .is_some_and(|c| c.is_ascii_whitespace() || *c == b',')
        {
            self.at += 1;
        }
    }

    fn done(&mut self) -> bool {
        self.skip();
        self.at >= self.text.len()
    }

    fn letter(&mut self) -> Option<u8> {
        self.skip();
        let c = *self.text.get(self.at)?;
        c.is_ascii_alphabetic().then(|| {
            self.at += 1;
            c
        })
    }

    fn flag(&mut self) -> Option<bool> {
        self.skip();
        let flag = match self.text.get(self.at)? {
            b'0' => false,
            b'1' => true,
            _ => return None,
        };
        self.at += 1;
        Some(flag)
    }

    fn number(&mut self) -> Option<f32> {
        self.skip();
        let start = self.at;
        let digits = |lexer: &mut Self| {
            let from = lexer.at;
            while lexer.text.get(lexer.at).is_some_and(u8::is_ascii_digit) {
                lexer.at += 1;
            }
            lexer.at > from
        };
        if matches!(self.text.get(self.at), Some(b'+' | b'-')) {
            self.at += 1;
        }
        let mut any = digits(self);
        if self.text.get(self.at) == Some(&b'.') {
            self.at += 1;
            any |= digits(self);
        }
        if !any {
            self.at = start;
            return None;
        }
        if matches!(self.text.get(self.at), Some(b'e' | b'E')) {
            let mark = self.at;
            self.at += 1;
            if matches!(self.text.get(self.at), Some(b'+' | b'-')) {
                self.at += 1;
            }
            if !digits(self) {
                self.at = mark;
            }
        }
        std::str::from_utf8(&self.text[start..self.at])
            .ok()?
            .parse()
            .ok()
    }

    fn point(&mut self, base: (f32, f32)) -> Option<(f32, f32)> {
        Some((self.number()? + base.0, self.number()? + base.1))
    }
}

fn numbers(text: &str) -> Vec<f32> {
    let mut lexer = Lexer {
        text: text.as_bytes(),
        at: 0,
    };
    std::iter::from_fn(|| lexer.number()).collect()
}

fn path_data(d: &str) -> Option<Path> {
    let mut lexer = Lexer {
        text: d.as_bytes(),
        at: 0,
    };
    let mut builder = PathBuilder::new();
    let (mut at, mut start) = ((0f32, 0f32), (0f32, 0f32));
    let mut cubic: Option<(f32, f32)> = None;
    let mut quad: Option<(f32, f32)> = None;
    let mut command = None;
    while !lexer.done() {
        if let Some(letter) = lexer.letter() {
            command = Some(letter);
        }
        let Some(letter) = command else {
            break;
        };
        let base = if letter.is_ascii_lowercase() {
            at
        } else {
            (0., 0.)
        };
        let [reflected_cubic, reflected_quad] = [cubic, quad]
            .map(|control| control.map_or(at, |(x, y)| (2. * at.0 - x, 2. * at.1 - y)));
        let (mut next_cubic, mut next_quad) = (None, None);
        let drawn = (|| -> Option<()> {
            match letter.to_ascii_uppercase() {
                b'M' => {
                    at = lexer.point(base)?;
                    start = at;
                    builder.move_to(at.0, at.1);
                    command = Some(if letter == b'm' { b'l' } else { b'L' });
                }
                b'L' => {
                    at = lexer.point(base)?;
                    builder.line_to(at.0, at.1);
                }
                b'H' => {
                    at.0 = lexer.number()? + base.0;
                    builder.line_to(at.0, at.1);
                }
                b'V' => {
                    at.1 = lexer.number()? + base.1;
                    builder.line_to(at.0, at.1);
                }
                b'C' | b'S' => {
                    let first = if letter.eq_ignore_ascii_case(&b'C') {
                        lexer.point(base)?
                    } else {
                        reflected_cubic
                    };
                    let second = lexer.point(base)?;
                    at = lexer.point(base)?;
                    builder.cubic_to(first.0, first.1, second.0, second.1, at.0, at.1);
                    next_cubic = Some(second);
                }
                b'Q' | b'T' => {
                    let control = if letter.eq_ignore_ascii_case(&b'Q') {
                        lexer.point(base)?
                    } else {
                        reflected_quad
                    };
                    at = lexer.point(base)?;
                    builder.quad_to(control.0, control.1, at.0, at.1);
                    next_quad = Some(control);
                }
                b'A' => {
                    let (rx, ry, angle) = (lexer.number()?, lexer.number()?, lexer.number()?);
                    let (large, sweep) = (lexer.flag()?, lexer.flag()?);
                    let to = lexer.point(base)?;
                    arc(&mut builder, at, [rx, ry, angle], large, sweep, to);
                    at = to;
                }
                b'Z' => {
                    builder.close();
                    at = start;
                    command = None;
                }
                _ => return None,
            }
            Some(())
        })();
        if drawn.is_none() {
            break;
        }
        (cubic, quad) = (next_cubic, next_quad);
    }
    builder.finish()
}

fn arc(
    builder: &mut PathBuilder,
    from: (f32, f32),
    [rx, ry, angle]: [f32; 3],
    large: bool,
    sweep: bool,
    to: (f32, f32),
) {
    if from == to {
        return;
    }
    let (mut rx, mut ry) = (f64::from(rx).abs(), f64::from(ry).abs());
    if rx == 0. || ry == 0. {
        builder.line_to(to.0, to.1);
        return;
    }
    let (from, to64) = (
        (f64::from(from.0), f64::from(from.1)),
        (f64::from(to.0), f64::from(to.1)),
    );
    let (sin, cos) = f64::from(angle).to_radians().sin_cos();
    let (dx, dy) = ((from.0 - to64.0) / 2., (from.1 - to64.1) / 2.);
    let (x1, y1) = (cos * dx + sin * dy, -sin * dx + cos * dy);
    let lambda = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry);
    if lambda > 1. {
        rx *= lambda.sqrt();
        ry *= lambda.sqrt();
    }
    let spread = rx * rx * y1 * y1 + ry * ry * x1 * x1;
    let mut coefficient = ((rx * rx * ry * ry - spread) / spread).max(0.).sqrt();
    if large == sweep {
        coefficient = -coefficient;
    }
    let (cx1, cy1) = (coefficient * rx * y1 / ry, -coefficient * ry * x1 / rx);
    let center = (
        cos * cx1 - sin * cy1 + (from.0 + to64.0) / 2.,
        sin * cx1 + cos * cy1 + (from.1 + to64.1) / 2.,
    );
    let turn =
        |(ux, uy): (f64, f64), (vx, vy): (f64, f64)| (ux * vy - uy * vx).atan2(ux * vx + uy * vy);
    let u = ((x1 - cx1) / rx, (y1 - cy1) / ry);
    let start = turn((1., 0.), u);
    let mut delta = turn(u, ((-x1 - cx1) / rx, (-y1 - cy1) / ry));
    if !sweep && delta > 0. {
        delta -= std::f64::consts::TAU;
    } else if sweep && delta < 0. {
        delta += std::f64::consts::TAU;
    }
    let segments = (delta.abs() / std::f64::consts::FRAC_PI_2).ceil().max(1.) as usize;
    let step = delta / segments as f64;
    let k = 4. / 3. * (step / 4.).tan();
    let map = |x: f64, y: f64| {
        (
            (cos * rx * x - sin * ry * y + center.0) as f32,
            (sin * rx * x + cos * ry * y + center.1) as f32,
        )
    };
    for segment in 0..segments {
        let t0 = start + step * segment as f64;
        let t1 = t0 + step;
        let (s0, c0) = t0.sin_cos();
        let (s1, c1) = t1.sin_cos();
        let first = map(c0 - k * s0, s0 + k * c0);
        let second = map(c1 + k * s1, s1 - k * c1);
        let end = if segment + 1 == segments {
            to
        } else {
            map(c1, s1)
        };
        builder.cubic_to(first.0, first.1, second.0, second.1, end.0, end.1);
    }
}

fn alpha(opacity: f32) -> u8 {
    (opacity.clamp(0., 1.) * 255.).round() as u8
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_svg_draws_its_shapes_and_none_of_its_text() {
        let svg = br#"<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="20" height="40"/><text x="30" y="34" font-family="sans-serif" font-size="36">WW</text></svg>"#;
        let image = rasterize(svg, [80, 40], super::super::color::black(), 0.).unwrap();
        let (width, height) = (image.size(0).width.0, image.size(0).height.0);
        let bgra = image.as_bytes(0).unwrap();
        let inked = |from: i32, to: i32| {
            (0..height).any(|y| (from..to).any(|x| bgra[((y * width + x) * 4 + 3) as usize] > 0))
        };
        assert!(inked(0, width / 4), "the rect draws");
        assert!(!inked(width * 3 / 8, width), "the text draws nothing");
    }

    fn alphas(svg: &[u8], side: u32) -> Vec<u8> {
        let image = rasterize(svg, [side, side], super::super::color::black(), 0.).unwrap();
        image
            .as_bytes(0)
            .unwrap()
            .iter()
            .skip(3)
            .step_by(4)
            .copied()
            .collect()
    }

    #[test]
    fn two_arcs_draw_a_circle_of_its_radius() {
        let svg = br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="M0 20A20 20 0 1 1 40 20a20 20 0 0 1-40 0z"/></svg>"#;
        let alpha = alphas(svg, 40);
        let area: f64 = alpha.iter().map(|a| f64::from(*a) / 255.).sum();
        let circle = std::f64::consts::PI * 400.;
        assert!(
            (area - circle).abs() < circle * 0.01,
            "{area} against {circle}"
        );
        assert_eq!(alpha[0], 0, "a corner stays clear");
        assert_eq!(alpha[20 * 40 + 20], 255, "the center is inked");
    }

    #[test]
    fn relative_and_implicit_commands_draw_from_the_current_point() {
        let svg = br##"<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><g transform="translate(1 1)"><path d="m1 1 6 0v6h-6z" fill="#fff"/></g></svg>"##;
        let alpha = alphas(svg, 10);
        assert_eq!(alpha[5 * 10 + 5], 255, "inside the square");
        assert_eq!(alpha[10 + 1], 0, "outside it, before the translate");
        assert_eq!(alpha[9 * 10 + 9], 0, "past its far corner");
    }

    #[test]
    fn a_luminance_mask_cuts_its_black_out_of_the_group() {
        let svg = br#"<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><defs><mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="20" height="20"><rect width="20" height="20" fill="white"/><path d="M0 10H20" stroke="black" stroke-width="4"/></mask></defs><g mask="url(#cut)"><path d="M0 0H20V20H0Z"/></g></svg>"#;
        let alpha = alphas(svg, 20);
        assert_eq!(alpha[10 * 20 + 10], 0, "the cut is clear");
        assert_eq!(alpha[2 * 20 + 10], 255, "above it stays inked");
        assert_eq!(alpha[17 * 20 + 10], 255, "below it stays inked");
    }
}
