// Copyright 2023-2026 the Typst project authors: the layout rules below are ported from typst-layout and typst-library 0.15.1 (src/math).
// Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0

use read_fonts::tables::math::MathConstant as K;

use crate::class::{class_of, is_integral, Class};
use crate::font::{Axis, Corner, MathFont};
use crate::parse::{Node, Size};

const THIN: f64 = 1.0 / 6.0;
const MEDIUM: f64 = 2.0 / 9.0;
const THICK: f64 = 5.0 / 18.0;
const DELIM_SHORT_FALL: f64 = 0.1;
const ACCENT_SHORT_FALL: f64 = 0.5;
const FRAC_PADDING: f64 = 0.1;
const TIGHT_LEADING: f64 = 0.25;
const LEADING: f64 = 0.65;
const ROW_GAP: f64 = 0.2;
const COL_GAP: f64 = 0.5;
const MAX_REPEATS: usize = 1024;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Placed {
    Glyph {
        gid: u16,
        x: f64,
        y: f64,
        size: f64,
        part: u32,
    },
    Rule {
        x0: f64,
        y0: f64,
        x1: f64,
        y1: f64,
        thickness: f64,
        part: u32,
    },
}

impl Placed {
    fn moved(self, dx: f64, dy: f64) -> Self {
        match self {
            Placed::Glyph {
                gid,
                x,
                y,
                size,
                part,
            } => Placed::Glyph {
                gid,
                x: x + dx,
                y: y + dy,
                size,
                part,
            },
            Placed::Rule {
                x0,
                y0,
                x1,
                y1,
                thickness,
                part,
            } => Placed::Rule {
                x0: x0 + dx,
                y0: y0 + dy,
                x1: x1 + dx,
                y1: y1 + dy,
                thickness,
                part,
            },
        }
    }
}

#[derive(Clone, Default, Debug)]
pub struct Frame {
    pub w: f64,
    pub h: f64,
    pub baseline: Option<f64>,
    pub items: Vec<Placed>,
}

impl Frame {
    fn new(w: f64, h: f64) -> Self {
        Self {
            w,
            h,
            baseline: None,
            items: Vec::new(),
        }
    }

    pub fn ascent(&self) -> f64 {
        self.baseline.unwrap_or(self.h)
    }

    pub fn descent(&self) -> f64 {
        self.h - self.ascent()
    }

    fn push_frame(&mut self, x: f64, y: f64, f: Frame) {
        self.items
            .extend(f.items.into_iter().map(|p| p.moved(x, y)));
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Limits {
    Never,
    Display,
    Always,
}

fn limits_for(c: char, class: Option<Class>) -> Limits {
    match class {
        Some(Class::Large) if is_integral(c) => Limits::Never,
        Some(Class::Large) => Limits::Display,
        Some(Class::Relation) => Limits::Always,
        _ => Limits::Never,
    }
}

#[derive(Clone, Copy, Debug)]
struct Style {
    size: Size,
    cramped: bool,
    dtls: bool,
}

impl Style {
    fn sup(self) -> Self {
        Style {
            size: match self.size {
                Size::Display | Size::Text => Size::Script,
                _ => Size::ScriptScript,
            },
            dtls: false,
            ..self
        }
    }

    fn sub(self) -> Self {
        Style {
            cramped: true,
            ..self.sup()
        }
    }

    fn num(self) -> Self {
        Style {
            size: match self.size {
                Size::Display => Size::Text,
                Size::Text => Size::Script,
                _ => Size::ScriptScript,
            },
            dtls: false,
            ..self
        }
    }

    fn den(self) -> Self {
        Style {
            cramped: true,
            ..self.num()
        }
    }

    fn cramp(self) -> Self {
        Style {
            cramped: true,
            ..self
        }
    }
}

#[derive(Clone, Copy, Debug)]
struct Stretch {
    axis: Axis,
    rel: f64,
    abs: f64,
    short_fall: f64,
    fall_size: Option<f64>,
    relative_to: Option<f64>,
}

impl Stretch {
    fn y(rel: f64, short_fall: f64) -> Self {
        Stretch {
            axis: Axis::Y,
            rel,
            abs: 0.0,
            short_fall,
            fall_size: None,
            relative_to: None,
        }
    }
}

#[derive(Clone, Debug)]
enum Kind {
    Glyph {
        text: String,
        class: Class,
        stretch: Option<Stretch>,
        mid: bool,
    },
    Number(String),
    Value(String),
    Text(String),
    Frac {
        num: Box<Item>,
        den: Box<Item>,
        line: bool,
    },
    Radical {
        radicand: Box<Item>,
        index: Option<Box<Item>>,
        sqrt: Box<Item>,
    },
    Scripts {
        base: Box<Item>,
        t: Option<Box<Item>>,
        b: Option<Box<Item>>,
        tr: Option<Box<Item>>,
        br: Option<Box<Item>>,
    },
    Fenced {
        open: Option<Box<Item>>,
        close: Option<Box<Item>>,
        body: Vec<Entry>,
        balanced: bool,
    },
    Table {
        rows: Vec<Vec<Vec<Item>>>,
        gap: (f64, f64),
        start: bool,
    },
    Accent {
        base: Box<Item>,
        accent: Box<Item>,
        above: bool,
    },
    Line {
        base: Box<Item>,
        above: bool,
    },
    Group(Vec<Entry>),
    Multiline(Vec<Vec<Item>>),
}

#[derive(Clone, Debug)]
struct Item {
    kind: Kind,
    class: Option<Class>,
    size: Size,
    cramped: bool,
    dtls: bool,
    flac: bool,
    font_size: f64,
    limits: Limits,
    lspace: Option<f64>,
    rspace: Option<f64>,
    part: u32,
}

#[derive(Clone, Debug)]
enum Entry {
    Item(Item),
    Spacing(f64),
    Align,
}

impl Item {
    fn class(&self) -> Class {
        self.class.unwrap_or(Class::Normal)
    }

    fn lclass(&self) -> Class {
        match &self.kind {
            Kind::Fenced { open: Some(_), .. } if self.class.is_none() => Class::Opening,
            _ => self.class(),
        }
    }

    fn rclass(&self) -> Class {
        match &self.kind {
            Kind::Fenced { close: Some(_), .. } if self.class.is_none() => Class::Closing,
            _ => self.class(),
        }
    }

    fn script(&self) -> bool {
        self.size <= Size::Script
    }
}

#[derive(Clone, Copy, Debug)]
struct GlyphInfo {
    first: u16,
    last: u16,
    vertical: bool,
    size: f64,
}

#[derive(Clone, Debug)]
struct Frag {
    frame: Frame,
    space: bool,
    size: Option<Size>,
    font_size: f64,
    italics: f64,
    attach: (f64, f64),
    text_like: bool,
    base_ascent: f64,
    base_descent: f64,
    glyph: Option<GlyphInfo>,
}

impl Frag {
    fn space(w: f64, font_size: f64) -> Self {
        Frag {
            frame: Frame::new(w, 0.0),
            space: true,
            size: None,
            font_size,
            italics: 0.0,
            attach: (w / 2.0, w / 2.0),
            text_like: false,
            base_ascent: 0.0,
            base_descent: 0.0,
            glyph: None,
        }
    }

    fn of_frame(item: &Item, frame: Frame) -> Self {
        let w = frame.w;
        Frag {
            base_ascent: frame.ascent(),
            base_descent: frame.descent(),
            frame,
            space: false,
            size: Some(item.size),
            font_size: item.font_size,
            italics: 0.0,
            attach: (w / 2.0, w / 2.0),
            text_like: false,
            glyph: None,
        }
    }

    fn width(&self) -> f64 {
        self.frame.w
    }

    fn height(&self) -> f64 {
        if self.space {
            0.0
        } else {
            self.frame.h
        }
    }

    fn ascent(&self) -> f64 {
        if self.space {
            0.0
        } else {
            self.frame.ascent()
        }
    }

    fn descent(&self) -> f64 {
        if self.space {
            0.0
        } else {
            self.frame.descent()
        }
    }

    fn is_text_like(&self) -> bool {
        self.text_like
    }
}

struct G {
    glyphs: Vec<(u16, f64, f64, f64)>,
    w: f64,
    h: f64,
    baseline: Option<f64>,
    italics: f64,
    attach: (f64, f64),
    extended: bool,
    class: Class,
    size: Size,
    fs: f64,
    align: f64,
}

impl G {
    fn ascent(&self) -> f64 {
        self.baseline.unwrap_or(self.h)
    }

    fn descent(&self) -> f64 {
        self.h - self.ascent()
    }

    fn get(&self, axis: Axis) -> f64 {
        match axis {
            Axis::X => self.w,
            Axis::Y => self.h,
        }
    }
}

pub struct Layout<'f> {
    font: &'f MathFont,
    text_size: f64,
}

pub enum Failure {
    NoGlyph(char),
}

type R<T> = Result<T, Failure>;

impl<'f> Layout<'f> {
    pub fn new(font: &'f MathFont, text_size: f64) -> Self {
        Self { font, text_size }
    }

    fn font_size(&self, size: Size) -> f64 {
        match size {
            Size::Display | Size::Text => self.text_size,
            Size::Script => self.text_size * self.font.percent(K::ScriptPercentScaleDown) / 100.0,
            Size::ScriptScript => {
                self.text_size * self.font.percent(K::ScriptScriptPercentScaleDown) / 100.0
            }
        }
    }

    fn c(&self, k: K, fs: f64) -> f64 {
        self.font.constant(k) * fs
    }

    fn item(&self, kind: Kind, class: Option<Class>, style: Style, part: u32) -> Item {
        Item {
            kind,
            class,
            size: style.size,
            cramped: style.cramped,
            dtls: style.dtls,
            flac: false,
            font_size: self.font_size(style.size),
            limits: Limits::Never,
            lspace: None,
            rspace: None,
            part,
        }
    }

    fn glyph_item(
        &self,
        c: char,
        text: String,
        class: Option<Class>,
        style: Style,
        part: u32,
    ) -> Item {
        let default = class_of(c);
        let mut item = self.item(
            Kind::Glyph {
                text,
                class: default.unwrap_or(Class::Normal),
                stretch: None,
                mid: false,
            },
            class.or(default),
            style,
            part,
        );
        item.limits = limits_for(c, default);
        if default == Some(Class::Large) && style.size == Size::Display {
            set_stretch(&mut item, Stretch::y(1.0, 0.0));
        }
        item
    }

    fn wrap(&self, mut entries: Vec<Entry>, style: Style, part: u32) -> Item {
        if entries.len() == 1 && matches!(entries[0], Entry::Item(_)) {
            if let Some(Entry::Item(item)) = entries.pop() {
                return item;
            }
        }
        self.item(Kind::Group(entries), None, style, part)
    }

    fn group(&self, nodes: &[Node], style: Style, part: u32) -> Item {
        let mut raw = Vec::new();
        self.resolve(nodes, style, part, &mut raw);
        self.wrap(process(raw, false), style, part)
    }

    pub fn formula(&self, parts: &[Vec<Node>], display: bool) -> R<Frame> {
        let style = Style {
            size: if display { Size::Display } else { Size::Text },
            cramped: false,
            dtls: false,
        };
        let mut raw = Vec::new();
        for (i, nodes) in parts.iter().enumerate() {
            self.resolve(nodes, style, i as u32, &mut raw);
        }
        let body = self.item(Kind::Group(process(raw, false)), None, style, 0);
        let frags = self.fragments(&body)?;
        Ok(into_frame(frags))
    }

    fn resolve(&self, nodes: &[Node], mut style: Style, part: u32, out: &mut Vec<Entry>) {
        for node in nodes {
            match node {
                Node::Style(size) => style.size = *size,
                Node::Group(inner) => self.resolve(inner, style, part, out),
                Node::Space(em) => out.push(Entry::Spacing(em * self.font_size(style.size))),
                node => {
                    if let Some(item) = self.node(node, style, part) {
                        out.push(Entry::Item(item));
                    }
                }
            }
        }
    }

    fn node(&self, node: &Node, style: Style, part: u32) -> Option<Item> {
        Some(match node {
            Node::Sym { text, class } => {
                let c = text.chars().next()?;
                self.glyph_item(c, text.clone(), *class, style, part)
            }
            Node::Mid(c) => {
                let mut g = self.glyph_item(*c, c.to_string(), Some(Class::Relation), style, part);
                if let Kind::Glyph { mid, stretch, .. } = &mut g.kind {
                    *mid = true;
                    *stretch = Some(Stretch::y(1.0, DELIM_SHORT_FALL));
                }
                g
            }
            Node::Number(s) => self.item(Kind::Number(s.clone()), None, style, part),
            Node::Value(s) => self.item(Kind::Value(s.clone()), None, style, part),
            Node::Text(s) => self.item(Kind::Text(s.clone()), Some(Class::Alphabetic), style, part),
            Node::Op { text, limits } => {
                let mut item = self.item(Kind::Text(text.clone()), Some(Class::Large), style, part);
                item.limits = if *limits {
                    Limits::Display
                } else {
                    Limits::Never
                };
                item
            }
            Node::Group(nodes) => self.group(nodes, style, part),
            Node::Frac {
                num,
                den,
                binom,
                size,
            } => {
                let style = match size {
                    Some(s) => Style {
                        size: *s,
                        cramped: false,
                        ..style
                    },
                    None => style,
                };
                let num = self.group(num, style.num(), part);
                let den = self.group(den, style.den(), part);
                let frac = self.item(
                    Kind::Frac {
                        num: Box::new(num),
                        den: Box::new(den),
                        line: !binom,
                    },
                    None,
                    style,
                    part,
                );
                if !binom {
                    return Some(frac);
                }
                let delim = |c: char| {
                    let mut d = self.glyph_item(c, c.to_string(), None, style, part);
                    set_stretch(&mut d, Stretch::y(1.0, DELIM_SHORT_FALL));
                    Box::new(d)
                };
                self.item(
                    Kind::Fenced {
                        open: Some(delim('(')),
                        close: Some(delim(')')),
                        body: vec![Entry::Item(frac)],
                        balanced: false,
                    },
                    None,
                    style,
                    part,
                )
            }
            Node::Sqrt { index, body } => {
                let radicand = self.group(body, style.cramp(), part);
                let index = index.as_ref().map(|i| {
                    Box::new(self.group(
                        i,
                        Style {
                            size: Size::ScriptScript,
                            cramped: true,
                            dtls: false,
                        },
                        part,
                    ))
                });
                let mut sqrt = self.glyph_item('√', "√".into(), None, style, part);
                set_stretch(&mut sqrt, Stretch::y(1.0, 0.0));
                self.item(
                    Kind::Radical {
                        radicand: Box::new(radicand),
                        index,
                        sqrt: Box::new(sqrt),
                    },
                    None,
                    style,
                    part,
                )
            }
            Node::Scripts {
                base,
                sup,
                sub,
                limits,
            } => {
                let mut base = match self.node(base, style, part) {
                    Some(b) => b,
                    None => self.item(Kind::Group(Vec::new()), None, style, part),
                };
                if let Some(l) = limits {
                    base.limits = if *l { Limits::Always } else { Limits::Never };
                }
                if sup.is_none() && sub.is_none() {
                    return Some(base);
                }
                let active = match base.limits {
                    Limits::Always => true,
                    Limits::Display => style.size == Size::Display,
                    Limits::Never => false,
                };
                let sup = sup
                    .as_ref()
                    .map(|s| Box::new(self.group(s, style.sup(), part)));
                let sub = sub
                    .as_ref()
                    .map(|s| Box::new(self.group(s, style.sub(), part)));
                let class = base.class;
                let (t, b, tr, br) = if active {
                    (sup, sub, None, None)
                } else {
                    (None, None, sup, sub)
                };
                self.item(
                    Kind::Scripts {
                        base: Box::new(base),
                        t,
                        b,
                        tr,
                        br,
                    },
                    class,
                    style,
                    part,
                )
            }
            Node::Fenced { open, close, body } => {
                let stretch = Stretch::y(1.0, DELIM_SHORT_FALL);
                let delim = |d: &(char, Option<Class>), class: Class| {
                    let mut g = self.glyph_item(d.0, d.0.to_string(), Some(class), style, part);
                    set_stretch(&mut g, stretch);
                    Box::new(g)
                };
                let open = open.as_ref().map(|d| delim(d, Class::Opening));
                let close = close.as_ref().map(|d| delim(d, Class::Closing));
                let mut raw = Vec::new();
                self.resolve(body, style, part, &mut raw);
                let body = process(raw, close.is_some());
                self.item(
                    Kind::Fenced {
                        open,
                        close,
                        body,
                        balanced: true,
                    },
                    None,
                    style,
                    part,
                )
            }
            Node::Big { c, em, class } => {
                let mut g = self.glyph_item(*c, c.to_string(), *class, style, part);
                let fs = self.font_size(style.size);
                set_stretch(
                    &mut g,
                    Stretch {
                        axis: Axis::Y,
                        rel: 0.0,
                        abs: em * fs,
                        short_fall: DELIM_SHORT_FALL,
                        fall_size: None,
                        relative_to: None,
                    },
                );
                g
            }
            Node::Accent {
                base,
                accent,
                above,
            } => {
                let base_style = if *above {
                    Style {
                        cramped: true,
                        dtls: true,
                        ..style
                    }
                } else {
                    style
                };
                let base = self.group(base, base_style, part);
                let mut acc = self.glyph_item(
                    *accent,
                    accent.to_string(),
                    Some(Class::Diacritic),
                    style,
                    part,
                );
                set_stretch(
                    &mut acc,
                    Stretch {
                        axis: Axis::X,
                        rel: 1.0,
                        abs: 0.0,
                        short_fall: ACCENT_SHORT_FALL,
                        fall_size: None,
                        relative_to: None,
                    },
                );
                let class = base.class;
                self.item(
                    Kind::Accent {
                        base: Box::new(base),
                        accent: Box::new(acc),
                        above: *above,
                    },
                    class,
                    style,
                    part,
                )
            }
            Node::Line { base, above } => {
                let base = self.group(base, if *above { style.cramp() } else { style }, part);
                let class = base.class;
                self.item(
                    Kind::Line {
                        base: Box::new(base),
                        above: *above,
                    },
                    class,
                    style,
                    part,
                )
            }
            Node::Matrix { rows, open, close } => {
                let cells = rows
                    .iter()
                    .map(|r| {
                        r.iter()
                            .map(|c| vec![self.group(c, style.den(), part)])
                            .collect()
                    })
                    .collect();
                let table = self.item(
                    Kind::Table {
                        rows: cells,
                        gap: (COL_GAP, ROW_GAP),
                        start: false,
                    },
                    None,
                    style,
                    part,
                );
                self.delimited(table, *open, *close, style, part)
            }
            Node::Cases { rows } => {
                let cells = rows
                    .iter()
                    .map(|r| vec![self.aligned_row(r, style.den(), part)])
                    .collect();
                let table = self.item(
                    Kind::Table {
                        rows: cells,
                        gap: (0.0, ROW_GAP),
                        start: true,
                    },
                    None,
                    style,
                    part,
                );
                self.delimited(table, Some('{'), None, style, part)
            }
            Node::Aligned { rows } => {
                let rows = rows
                    .iter()
                    .map(|r| self.aligned_row(r, style, part))
                    .collect();
                self.item(Kind::Multiline(rows), None, style, part)
            }
            Node::Class(class, nodes) => {
                let mut item = self.group(nodes, style, part);
                item.class = Some(*class);
                item.limits = match class {
                    Class::Large => Limits::Display,
                    Class::Relation => Limits::Always,
                    _ => Limits::Never,
                };
                item
            }
            Node::Space(_) | Node::Style(_) => return None,
        })
    }

    fn aligned_row(&self, cells: &[Vec<Node>], style: Style, part: u32) -> Vec<Item> {
        let mut raw = Vec::new();
        for (i, c) in cells.iter().enumerate() {
            if i > 0 {
                raw.push(Entry::Align);
            }
            self.resolve(c, style, part, &mut raw);
        }
        let mut out = Vec::new();
        let mut cur = Vec::new();
        for e in process(raw, false) {
            match e {
                Entry::Align => out.push(self.wrap(std::mem::take(&mut cur), style, part)),
                e => cur.push(e),
            }
        }
        out.push(self.wrap(cur, style, part));
        out
    }

    fn delimited(
        &self,
        body: Item,
        open: Option<char>,
        close: Option<char>,
        style: Style,
        part: u32,
    ) -> Item {
        if open.is_none() && close.is_none() {
            return body;
        }
        let delim = |c: char| {
            let mut d = self.glyph_item(c, c.to_string(), None, style, part);
            set_stretch(&mut d, Stretch::y(1.1, DELIM_SHORT_FALL));
            Box::new(d)
        };
        self.item(
            Kind::Fenced {
                open: open.map(delim),
                close: close.map(delim),
                body: vec![Entry::Item(body)],
                balanced: false,
            },
            None,
            style,
            part,
        )
    }

    fn fragments(&self, item: &Item) -> R<Vec<Frag>> {
        let mut out = Vec::new();
        match &item.kind {
            Kind::Group(entries) => self.entries(entries, item.font_size, &mut out)?,
            _ => self.realized(item, &mut out)?,
        }
        Ok(out)
    }

    fn entries(&self, entries: &[Entry], fs: f64, out: &mut Vec<Frag>) -> R<()> {
        for e in entries {
            match e {
                Entry::Item(i) => self.realized(i, out)?,
                Entry::Spacing(w) => out.push(Frag::space(*w, fs)),
                Entry::Align => {}
            }
        }
        Ok(())
    }

    fn fragment(&self, item: &Item) -> R<Frag> {
        let mut frags = self.fragments(item)?;
        if frags.len() == 1 {
            return Ok(frags.pop().expect("one fragment"));
        }
        let text_like = frags
            .iter()
            .filter(|f| f.size.is_some())
            .all(Frag::is_text_like);
        let frame = into_frame(frags);
        let mut f = Frag::of_frame(item, frame);
        f.text_like = text_like;
        Ok(f)
    }

    fn realized(&self, item: &Item, out: &mut Vec<Frag>) -> R<()> {
        if let Some(l) = item.lspace.filter(|l| *l != 0.0) {
            out.push(Frag::space(l * item.font_size, item.font_size));
        }
        match &item.kind {
            Kind::Glyph { .. } => out.push(self.glyph(item, None)?),
            Kind::Number(s) | Kind::Value(s) => {
                let digits = |text: &str| -> R<Vec<Frag>> {
                    text.chars()
                        .map(|c| {
                            self.base_glyph(
                                &c.to_string(),
                                class_of(c).unwrap_or(Class::Normal),
                                item,
                                false,
                            )
                            .map(|g| into_frag(g, item.part))
                        })
                        .collect()
                };
                let frame = match item.kind {
                    Kind::Value(_) => {
                        let every = digits("0123456789")?;
                        let widest = every.iter().map(Frag::width).fold(0.0, f64::max);
                        let height = measure(&[every, digits(".")?]);
                        let frags = digits(s)?
                            .into_iter()
                            .zip(s.chars())
                            .map(|(mut f, c)| {
                                if c.is_ascii_digit() {
                                    let dx = (widest - f.width()) / 2.0;
                                    f.frame.items = f
                                        .frame
                                        .items
                                        .into_iter()
                                        .map(|p| p.moved(dx, 0.0))
                                        .collect();
                                    f.frame.w = widest;
                                }
                                f
                            })
                            .collect();
                        line_frame(vec![frags], &[], true, Some(height))
                    }
                    _ => into_frame(digits(s)?),
                };
                let mut f = Frag::of_frame(item, frame);
                f.text_like = true;
                out.push(f);
            }
            Kind::Text(s) => out.push(self.text(item, s)?),
            Kind::Frac { num, den, line } => out.push(self.frac(item, num, den, *line)?),
            Kind::Radical {
                radicand,
                index,
                sqrt,
            } => out.push(self.radical(item, radicand, index.as_deref(), sqrt)?),
            Kind::Scripts { base, t, b, tr, br } => out.push(self.scripts(
                item,
                base,
                [t.as_deref(), b.as_deref(), tr.as_deref(), br.as_deref()],
            )?),
            Kind::Fenced {
                open,
                close,
                body,
                balanced,
            } => self.fenced(
                item,
                open.as_deref(),
                close.as_deref(),
                body,
                *balanced,
                out,
            )?,
            Kind::Table { rows, gap, start } => out.push(self.table(item, rows, *gap, *start)?),
            Kind::Accent {
                base,
                accent,
                above,
            } => out.push(self.accent(item, base, accent, *above)?),
            Kind::Line { base, above } => out.push(self.line(item, base, *above)?),
            Kind::Group(_) => {
                let f = self.fragment(item)?;
                let (italics, attach) = (f.italics, f.attach);
                let mut g = Frag::of_frame(item, f.frame);
                g.italics = italics;
                g.attach = attach;
                out.push(g);
            }
            Kind::Multiline(rows) => out.push(self.multiline(item, rows)?),
        }
        if let Some(r) = item.rspace.filter(|r| *r != 0.0) {
            out.push(Frag::space(r * item.font_size, item.font_size));
        }
        Ok(())
    }

    fn shape(&self, text: &str, size: Size, flac: bool, ssty: u8, dtls: bool) -> R<Vec<u16>> {
        let _ = size;
        text.chars()
            .filter(|c| !matches!(c, '\u{FE00}'..='\u{FE0F}'))
            .map(|c| {
                let mut g = self.font.glyph(c).ok_or(Failure::NoGlyph(c))?;
                if dtls {
                    g = self.font.dtls(g);
                }
                if flac {
                    g = self.font.flac(g);
                }
                Ok(self.font.ssty(g, ssty))
            })
            .collect()
    }

    fn base_glyph(&self, text: &str, class: Class, item: &Item, flac: bool) -> R<G> {
        let ssty = match item.size {
            Size::Script => 1,
            Size::ScriptScript => 2,
            _ => 0,
        };
        self.base_with(text, class, item, flac, ssty)
    }

    fn base_with(&self, text: &str, class: Class, item: &Item, flac: bool, ssty: u8) -> R<G> {
        let (text, dtls) = if item.dtls && text.chars().any(|c| matches!(c, '𝑖' | '𝑗' | 'i' | 'j'))
        {
            (text.to_owned(), true)
        } else {
            (text.to_owned(), false)
        };
        let ids = self.shape(&text, item.size, flac, ssty, dtls)?;
        let fs = item.font_size;
        let glyphs = ids
            .iter()
            .map(|&g| (g, self.font.advance(g) * fs, 0.0, 0.0))
            .collect();
        let mut g = G {
            glyphs,
            w: 0.0,
            h: 0.0,
            baseline: None,
            italics: 0.0,
            attach: (0.0, 0.0),
            extended: false,
            class,
            size: item.size,
            fs,
            align: 0.0,
        };
        self.update(&mut g);
        Ok(g)
    }

    fn update(&self, g: &mut G) {
        let Some(&(id, ..)) = g.glyphs.first() else {
            return;
        };
        let fs = g.fs;
        let extended = self.font.is_extended(id);
        let italics_em = self.font.italics(id).unwrap_or(0.0);
        let width: f64 = g.glyphs.iter().map(|x| x.1).sum();
        if !extended {
            g.glyphs[0].1 += italics_em * fs;
        }
        let italics = italics_em * fs;
        let (ascent, descent) = self.ascent_descent(id);
        let top = self
            .font
            .accent_attach(id)
            .map(|x| x * fs)
            .unwrap_or((width + italics) / 2.0);
        let bottom = (width - italics) / 2.0;
        g.baseline = Some(ascent * fs);
        g.w = g.glyphs.iter().map(|x| x.1).sum();
        g.h = ascent * fs + descent * fs;
        g.italics = italics;
        g.attach = (top, bottom);
        g.extended = extended;
    }

    fn ascent_descent(&self, id: u16) -> (f64, f64) {
        match self.font.bbox(id) {
            Some(b) => (
                self.font.em(f64::from(b.y_max)),
                -self.font.em(f64::from(b.y_min)),
            ),
            None => (0.0, 0.0),
        }
    }

    fn stretch_advance(&self, g: &G, axis: Axis) -> f64 {
        let mut a = g.get(axis);
        if axis == Axis::X && !g.extended {
            a -= g.italics;
        }
        a
    }

    fn decide(&self, g: &G, s: &Stretch) -> Option<Option<(f64, f64)>> {
        let relative_to = s.relative_to.unwrap_or_else(|| {
            if s.axis == Axis::Y && g.class == Class::Large && g.size == Size::Display {
                self.font.em(self.font.percent(K::DisplayOperatorMinHeight)) * g.fs
            } else {
                g.get(s.axis)
            }
        });
        let target = s.rel * relative_to + s.abs;
        let short_fall = s.short_fall * s.fall_size.unwrap_or(g.fs);
        let id = g.glyphs[0].0;
        if self.font.construction(id, s.axis).is_some() {
            return Some(Some((target, short_fall)));
        }
        let mut advance = self.stretch_advance(g, s.axis);
        if let Some(b) = self.font.bbox(id) {
            let extent = match s.axis {
                Axis::X => f64::from(b.x_max) - f64::from(b.x_min),
                Axis::Y => f64::from(b.y_max) - f64::from(b.y_min),
            };
            advance = advance.max(self.font.em(extent) * g.fs);
        }
        if target - short_fall <= advance {
            Some(None)
        } else {
            None
        }
    }

    fn glyph(&self, item: &Item, relative_to: Option<f64>) -> R<Frag> {
        let Kind::Glyph {
            text,
            class,
            stretch,
            ..
        } = &item.kind
        else {
            unreachable!("a glyph item")
        };
        let flac = item.flac;
        let mut g = self.base_glyph(text, *class, item, flac)?;
        if let Some(mut s) = *stretch {
            if relative_to.is_some() {
                s.relative_to = relative_to;
            }
            let mut action = self.decide(&g, &s);
            if action.is_none() {
                let prev = match item.size {
                    Size::Script => 1,
                    Size::ScriptScript => 2,
                    _ => 0,
                };
                for (fl, ss) in [
                    (true, 2),
                    (true, 1),
                    (true, 0),
                    (false, 2),
                    (false, 1),
                    (false, 0),
                ] {
                    if (fl && !flac) || ss > prev || (fl, ss) == (flac, prev) {
                        continue;
                    }
                    let n = self.base_with(text, *class, item, fl, ss)?;
                    if let Some(a) = self.decide(&n, &s) {
                        g = n;
                        action = Some(a);
                        break;
                    }
                }
            }
            if let Some(Some((target, short_fall))) = action {
                self.stretch(&mut g, target, short_fall, s.axis);
                if s.axis == Axis::Y {
                    self.center(&mut g);
                }
            }
        }
        if *class == Class::Large {
            self.center(&mut g);
        }
        let mut f = into_frag(g, item.part);
        f.size = Some(item.size);
        Ok(f)
    }

    fn center(&self, g: &mut G) {
        let h = g.h;
        let axis = self.c(K::AxisHeight, g.fs);
        g.align += g.ascent();
        g.baseline = Some((h + axis * 2.0) / 2.0);
        g.align -= g.ascent();
    }

    fn stretch(&self, g: &mut G, target: f64, short_fall: f64, axis: Axis) {
        let advance = self.stretch_advance(g, axis);
        let short_target = target - short_fall;
        if short_target <= advance {
            return;
        }
        let id = g.glyphs[0].0;
        let Some(c) = self.font.construction(id, axis) else {
            return;
        };
        let mut best_id = id;
        let mut best_advance = advance;
        for &(v, adv) in &c.variants {
            best_id = v;
            best_advance = self.font.em(f64::from(adv)) * g.fs;
            if short_target <= best_advance {
                break;
            }
        }
        if short_target <= best_advance || c.assembly.is_none() {
            g.glyphs = vec![(best_id, self.font.advance(best_id) * g.fs, 0.0, 0.0)];
            self.update(g);
            return;
        }
        let (italics, parts) = c.assembly.as_ref().expect("an assembly");
        let fs = g.fs;
        let min_overlap = self.font.min_overlap() * fs;
        let expand = |repeat: usize| {
            parts
                .iter()
                .flat_map(move |p| std::iter::repeat_n(p, if p.extender { repeat } else { 1 }))
                .collect::<Vec<_>>()
        };
        let mut repeat = 0;
        let (mut full, mut ratio);
        loop {
            full = 0.0;
            ratio = 0.0;
            let list = expand(repeat);
            let mut growable = 0.0;
            for (k, p) in list.iter().enumerate() {
                let mut adv = self.font.em(f64::from(p.full)) * fs;
                if let Some(next) = list.get(k + 1) {
                    let max_overlap = self.font.em(f64::from(p.end.min(next.start))) * fs;
                    adv -= max_overlap;
                    growable += (max_overlap - min_overlap).max(0.0);
                }
                full += adv;
            }
            if full < target {
                let delta = target - full;
                ratio = (delta / growable).min(1.0);
                full += ratio * growable;
            }
            if target <= full || repeat >= MAX_REPEATS {
                break;
            }
            repeat += 1;
        }
        let list = expand(repeat);
        let mut glyphs = Vec::with_capacity(list.len());
        for (k, p) in list.iter().enumerate() {
            let mut adv = self.font.em(f64::from(p.full)) * fs;
            if let Some(next) = list.get(k + 1) {
                let max_overlap = self.font.em(f64::from(p.end.min(next.start))) * fs;
                adv -= max_overlap;
                adv += ratio * (max_overlap - min_overlap);
            }
            match axis {
                Axis::X => glyphs.push((p.glyph, adv, 0.0, 0.0)),
                Axis::Y => {
                    let descent = self.ascent_descent(p.glyph).1 * fs;
                    glyphs.push((p.glyph, 0.0, adv, descent));
                }
            }
        }
        match axis {
            Axis::X => {
                g.w = full;
                let (a, d) = glyphs
                    .iter()
                    .map(|x| self.ascent_descent(x.0))
                    .fold((0.0f64, 0.0f64), |(ma, md), (a, d)| (ma.max(a), md.max(d)));
                g.baseline = Some(a * fs);
                g.h = a * fs + d * fs;
            }
            Axis::Y => {
                g.baseline = None;
                g.h = full;
                g.w = glyphs
                    .iter()
                    .map(|x| self.font.advance(x.0))
                    .fold(0.0f64, f64::max)
                    * fs;
            }
        }
        g.glyphs = glyphs;
        g.italics = self.font.em(f64::from(*italics)) * fs;
        if axis == Axis::X {
            g.attach = (full / 2.0, full / 2.0);
        }
        g.extended = true;
    }

    fn text(&self, item: &Item, s: &str) -> R<Frag> {
        let ssty = match item.size {
            Size::Script => 1,
            Size::ScriptScript => 2,
            _ => 0,
        };
        let fs = item.font_size;
        let mut x = 0.0;
        let (mut asc, mut desc) = (0.0f64, 0.0f64);
        let mut placed = Vec::new();
        for c in s.chars() {
            let g = self
                .font
                .ssty(self.font.glyph(c).ok_or(Failure::NoGlyph(c))?, ssty);
            if let Some(b) = self.font.bbox(g) {
                asc = asc.max(self.font.em(f64::from(b.y_max)) * fs);
                desc = desc.max(-self.font.em(f64::from(b.y_min)) * fs);
                placed.push((g, x));
            }
            x += self.font.advance(g) * fs;
        }
        let mut frame = Frame::new(x, asc + desc);
        frame.baseline = Some(asc);
        frame.items = placed
            .into_iter()
            .map(|(gid, x)| Placed::Glyph {
                gid,
                x,
                y: asc,
                size: fs,
                part: item.part,
            })
            .collect();
        let mut f = Frag::of_frame(item, frame);
        f.text_like = true;
        Ok(f)
    }

    fn frac(&self, item: &Item, num: &Item, den: &Item, line: bool) -> R<Frag> {
        let num = self.fragment(num)?.frame;
        let den = self.fragment(den)?.frame;
        let fs = item.font_size;
        let display = item.size == Size::Display;
        let pick = |d: K, t: K| self.c(if display { d } else { t }, fs);
        let pad = FRAC_PADDING * fs;
        let frame = if line {
            let axis = self.c(K::AxisHeight, fs);
            let thickness = self.c(K::FractionRuleThickness, fs);
            let shift_up = pick(
                K::FractionNumeratorDisplayStyleShiftUp,
                K::FractionNumeratorShiftUp,
            );
            let shift_down = pick(
                K::FractionDenominatorDisplayStyleShiftDown,
                K::FractionDenominatorShiftDown,
            );
            let num_min = pick(K::FractionNumDisplayStyleGapMin, K::FractionNumeratorGapMin);
            let den_min = pick(
                K::FractionDenomDisplayStyleGapMin,
                K::FractionDenominatorGapMin,
            );
            let num_gap = (shift_up - (axis + thickness / 2.0) - num.descent()).max(num_min);
            let den_gap = (shift_down + (axis - thickness / 2.0) - den.ascent()).max(den_min);
            let line_width = num.w.max(den.w);
            let width = line_width + 2.0 * pad;
            let height = num.h + num_gap + thickness + den_gap + den.h;
            let (lx, ly) = (
                (width - line_width) / 2.0,
                num.h + num_gap + thickness / 2.0,
            );
            let mut f = Frame::new(width, height);
            f.baseline = Some(ly + axis);
            let (nx, dx, dy) = ((width - num.w) / 2.0, (width - den.w) / 2.0, height - den.h);
            f.push_frame(nx, 0.0, num);
            f.push_frame(dx, dy, den);
            f.items.push(Placed::Rule {
                x0: lx,
                y0: ly,
                x1: lx + line_width,
                y1: ly,
                thickness,
                part: item.part,
            });
            f
        } else {
            let shift_up = pick(K::StackTopDisplayStyleShiftUp, K::StackTopShiftUp);
            let shift_down = pick(K::StackBottomDisplayStyleShiftDown, K::StackBottomShiftDown);
            let gap_min = pick(K::StackDisplayStyleGapMin, K::StackGapMin);
            let gap = (shift_up - num.descent()) + (shift_down - den.ascent());
            let width = num.w.max(den.w) + 2.0 * pad;
            let height = num.h + gap.max(gap_min) + den.h;
            let mut f = Frame::new(width, height);
            f.baseline = Some(num.ascent() + shift_up + (gap_min - gap).max(0.0) / 2.0);
            let (nx, dx, dy) = ((width - num.w) / 2.0, (width - den.w) / 2.0, height - den.h);
            f.push_frame(nx, 0.0, num);
            f.push_frame(dx, dy, den);
            f
        };
        Ok(Frag::of_frame(item, frame))
    }

    fn radical(&self, item: &Item, radicand: &Item, index: Option<&Item>, sqrt: &Item) -> R<Frag> {
        let radicand = self.fragment(radicand)?.frame;
        let fs = sqrt.font_size;
        let display = sqrt.size == Size::Display;
        let thickness = self.c(K::RadicalRuleThickness, fs);
        let gap0 = self.c(
            if display {
                K::RadicalDisplayStyleVerticalGap
            } else {
                K::RadicalVerticalGap
            },
            fs,
        );
        let target = radicand.h + thickness + gap0;
        let sqrt = self.glyph(sqrt, Some(target))?.frame;
        let extra = self.c(K::RadicalExtraAscender, fs);
        let kern_before = self.c(K::RadicalKernBeforeDegree, fs);
        let kern_after = self.c(K::RadicalKernAfterDegree, fs);
        let raise = self.font.percent(K::RadicalDegreeBottomRaisePercent) / 100.0;
        let line_width = radicand.w;
        let index = index
            .map(|i| self.fragment(i))
            .transpose()?
            .map(|f| f.frame);
        let gap = gap0.max((sqrt.h - thickness - radicand.h + gap0) / 2.0);
        let sqrt_ascent = radicand.ascent() + gap + thickness;
        let descent = sqrt.h - sqrt_ascent;
        let inner_ascent = sqrt_ascent + extra;
        let (mut sqrt_offset, mut shift_up, mut ascent) = (0.0, 0.0, inner_ascent);
        if let Some(i) = &index {
            sqrt_offset = kern_before + i.w + kern_after;
            shift_up = raise * (inner_ascent - descent) + i.descent();
            ascent = ascent.max(shift_up + i.ascent());
        }
        let sqrt_x = sqrt_offset.max(0.0);
        let radicand_x = sqrt_x + sqrt.w;
        let radicand_y = ascent - radicand.ascent();
        let mut f = Frame::new(radicand_x + line_width, ascent + descent);
        f.baseline = Some(ascent);
        if let Some(i) = index {
            let ix = -sqrt_offset.min(0.0) + kern_before;
            let iy = ascent - i.ascent() - shift_up;
            f.push_frame(ix, iy, i);
        }
        f.push_frame(sqrt_x, radicand_y - gap - thickness, sqrt);
        let ly = radicand_y - gap - thickness / 2.0;
        f.items.push(Placed::Rule {
            x0: radicand_x,
            y0: ly,
            x1: radicand_x + line_width,
            y1: ly,
            thickness,
            part: item.part,
        });
        f.push_frame(radicand_x, radicand_y, radicand);
        Ok(Frag::of_frame(item, f))
    }

    fn kern_at(&self, f: &Frag, corner: Corner, height: f64) -> f64 {
        let Some(g) = f.glyph else {
            return 0.0;
        };
        let id = match (g.vertical, corner) {
            (true, Corner::TopLeft | Corner::TopRight) => g.last,
            (false, Corner::TopRight | Corner::BottomRight) => g.last,
            _ => g.first,
        };
        self.font.kern(id, corner, height / g.size).unwrap_or(0.0) * g.size
    }

    fn math_kern(&self, base: &Frag, script: &Frag, shift: f64, pos: Corner) -> f64 {
        let (top, bottom) = match pos {
            Corner::TopLeft | Corner::TopRight => (base.ascent() - shift, shift - script.descent()),
            _ => (script.ascent() - shift, shift - base.descent()),
        };
        let inv = match pos {
            Corner::TopLeft => Corner::BottomRight,
            Corner::TopRight => Corner::BottomLeft,
            Corner::BottomLeft => Corner::TopRight,
            Corner::BottomRight => Corner::TopLeft,
        };
        let summed = |h| self.kern_at(base, pos, h) + self.kern_at(script, inv, h);
        summed(top).max(summed(bottom))
    }

    fn scripts(&self, item: &Item, base: &Item, [t, b, tr, br]: [Option<&Item>; 4]) -> R<Frag> {
        let t = t.map(|x| self.fragment(x)).transpose()?;
        let b = b.map(|x| self.fragment(x)).transpose()?;
        let basef = self.fragment(base)?;
        let tr = tr.map(|x| self.fragment(x)).transpose()?;
        let br = br.map(|x| self.fragment(x)).transpose()?;
        let fs = basef.font_size;
        let m = |f: &Option<Frag>, a: fn(&Frag) -> f64| f.as_ref().map_or(0.0, a);
        let (tx_shift, bx_shift) = if tr.is_none() && br.is_none() {
            (0.0, 0.0)
        } else {
            let sup_up = self.c(
                if base.cramped {
                    K::SuperscriptShiftUpCramped
                } else {
                    K::SuperscriptShiftUp
                },
                fs,
            );
            let sup_bottom_min = self.c(K::SuperscriptBottomMin, fs);
            let sup_bottom_max_with_sub = self.c(K::SuperscriptBottomMaxWithSubscript, fs);
            let sup_drop_max = self.c(K::SuperscriptBaselineDropMax, fs);
            let gap_min = self.c(K::SubSuperscriptGapMin, fs);
            let sub_down = self.c(K::SubscriptShiftDown, fs);
            let sub_top_max = self.c(K::SubscriptTopMax, fs);
            let sub_drop_min = self.c(K::SubscriptBaselineDropMin, fs);
            let text_like = basef.is_text_like();
            let (mut up, mut down) = (0.0f64, 0.0f64);
            if tr.is_some() {
                up = up
                    .max(sup_up)
                    .max(if text_like {
                        0.0
                    } else {
                        basef.base_ascent - sup_drop_max
                    })
                    .max(sup_bottom_min + m(&tr, Frag::descent));
            }
            if br.is_some() {
                down = down
                    .max(sub_down)
                    .max(if text_like {
                        0.0
                    } else {
                        basef.base_descent + sub_drop_min
                    })
                    .max(m(&br, Frag::ascent) - sub_top_max);
            }
            if let (Some(sup), Some(sub)) = (&tr, &br) {
                let sup_bottom = up - sup.descent();
                let sub_top = sub.ascent() - down;
                let gap = sup_bottom - sub_top;
                if gap < gap_min {
                    let increase = gap_min - gap;
                    let sup_only = (sup_bottom_max_with_sub - sup_bottom).clamp(0.0, increase);
                    let rest = (increase - sup_only) / 2.0;
                    up += sup_only + rest;
                    down += rest;
                }
            }
            (up, down)
        };
        let t_shift = t.as_ref().map_or(0.0, |t| {
            basef.ascent()
                + self
                    .c(K::UpperLimitBaselineRiseMin, fs)
                    .max(self.c(K::UpperLimitGapMin, fs) + t.descent())
        });
        let b_shift = b.as_ref().map_or(0.0, |b| {
            basef.descent()
                + self
                    .c(K::LowerLimitBaselineDropMin, fs)
                    .max(self.c(K::LowerLimitGapMin, fs) + b.ascent())
        });
        let ascent = basef
            .ascent()
            .max(tx_shift + m(&tr, Frag::ascent))
            .max(t_shift + m(&t, Frag::ascent));
        let descent = basef
            .descent()
            .max(bx_shift + m(&br, Frag::descent))
            .max(b_shift + m(&b, Frag::descent));
        let delta = basef.italics / 2.0;
        let (t_pre, t_post) = t.as_ref().map_or((0.0, 0.0), |t| {
            let half = (t.width() - basef.width()) / 2.0;
            (half - delta, half + delta)
        });
        let (b_pre, b_post) = b.as_ref().map_or((0.0, 0.0), |b| {
            let half = (b.width() - basef.width()) / 2.0;
            (half + delta, half - delta)
        });
        let space_after = self.c(K::SpaceAfterScript, fs);
        let (tr_post, tr_kern) = tr.as_ref().map_or((0.0, 0.0), |s| {
            let kern = self.math_kern(&basef, s, tx_shift, Corner::TopRight);
            (space_after + s.width() + kern, kern)
        });
        let (br_post, br_kern) = br.as_ref().map_or((0.0, 0.0), |s| {
            let kern = self.math_kern(&basef, s, bx_shift, Corner::BottomRight) - basef.italics;
            (space_after + s.width() + kern, kern)
        });
        let pre = t_pre.max(b_pre).max(0.0);
        let base_width = basef.width();
        let post = t_post.max(b_post).max(tr_post).max(br_post).max(0.0);
        let width = pre + base_width + post;
        let mut f = Frame::new(width, ascent + descent);
        f.baseline = Some(ascent);
        let by = ascent - basef.ascent();
        f.push_frame(pre, by, basef.frame);
        if let Some(s) = tr {
            let y = ascent - tx_shift - s.ascent();
            f.push_frame(pre + base_width + tr_kern, y, s.frame);
        }
        if let Some(s) = br {
            let y = ascent + bx_shift - s.ascent();
            f.push_frame(pre + base_width + br_kern, y, s.frame);
        }
        if let Some(s) = t {
            let y = ascent - t_shift - s.ascent();
            f.push_frame(pre - t_pre, y, s.frame);
        }
        if let Some(s) = b {
            let y = ascent + b_shift - s.ascent();
            f.push_frame(pre - b_pre, y, s.frame);
        }
        Ok(Frag::of_frame(item, f))
    }

    fn fenced(
        &self,
        item: &Item,
        open: Option<&Item>,
        close: Option<&Item>,
        body: &[Entry],
        balanced: bool,
        out: &mut Vec<Frag>,
    ) -> R<()> {
        let mut frags = Vec::new();
        self.entries(body, item.font_size, &mut frags)?;
        let relative_to = frags
            .iter()
            .map(|f| {
                if balanced {
                    let axis = self.c(K::AxisHeight, f.font_size);
                    2.0 * (f.ascent() - axis).max(f.descent() + axis)
                } else {
                    f.height()
                }
            })
            .fold(0.0f64, f64::max);
        let has_mid = body.iter().any(|e| {
            matches!(
                e,
                Entry::Item(Item {
                    kind: Kind::Glyph { mid: true, .. },
                    ..
                })
            )
        });
        if has_mid {
            frags.clear();
            for e in body {
                match e {
                    Entry::Item(
                        i @ Item {
                            kind: Kind::Glyph { mid: true, .. },
                            ..
                        },
                    ) => {
                        if let Some(l) = i.lspace.filter(|l| *l != 0.0) {
                            frags.push(Frag::space(l * i.font_size, i.font_size));
                        }
                        frags.push(self.glyph(i, Some(relative_to))?);
                        if let Some(r) = i.rspace.filter(|r| *r != 0.0) {
                            frags.push(Frag::space(r * i.font_size, i.font_size));
                        }
                    }
                    Entry::Item(i) => self.realized(i, &mut frags)?,
                    Entry::Spacing(w) => frags.push(Frag::space(*w, item.font_size)),
                    Entry::Align => {}
                }
            }
        }
        if let Some(o) = open {
            out.push(self.glyph(o, Some(relative_to))?);
        }
        out.extend(frags);
        if let Some(c) = close {
            out.push(self.glyph(c, Some(relative_to))?);
        }
        Ok(())
    }

    fn row(&self, cells: &[Item]) -> R<Vec<Vec<Frag>>> {
        cells.iter().map(|c| self.fragments(c)).collect()
    }

    fn table(&self, item: &Item, rows: &[Vec<Vec<Item>>], gap: (f64, f64), start: bool) -> R<Frag> {
        let nrows = rows.len();
        let ncols = rows.first().map_or(0, Vec::len);
        if nrows == 0 || ncols == 0 {
            return Ok(Frag::of_frame(item, Frame::default()));
        }
        let fs = item.font_size;
        let (gx, gy) = (gap.0 * fs, gap.1 * fs);
        let den = Style {
            size: item.size,
            cramped: item.cramped,
            dtls: false,
        }
        .den();
        let probe = self.item(
            Kind::Glyph {
                text: "(".into(),
                class: Class::Opening,
                stretch: None,
                mid: false,
            },
            None,
            den,
            item.part,
        );
        let paren = self.base_glyph("(", Class::Opening, &probe, false)?;
        let (pa, pd) = (paren.ascent(), paren.descent());
        let mut cols: Vec<Vec<(Vec<Vec<Frag>>, (f64, f64))>> =
            (0..ncols).map(|_| Vec::new()).collect();
        let mut heights = vec![(0.0f64, 0.0f64); nrows];
        for (r, row) in rows.iter().enumerate() {
            for (c, cell) in row.iter().enumerate() {
                let subs = self.row(cell)?;
                let h = measure(&subs);
                heights[r].0 = heights[r].0.max(h.0.max(pa));
                heights[r].1 = heights[r].1.max(h.1.max(pd));
                if let Some(col) = cols.get_mut(c) {
                    col.push((subs, h));
                }
            }
        }
        let total_height =
            heights.iter().map(|(a, b)| a + b).sum::<f64>() + gy * (nrows as f64 - 1.0);
        let mut frame = Frame::new(0.0, total_height);
        let mut x = 0.0;
        for col in cols {
            let n = col.iter().map(|c| c.0.len()).max().unwrap_or(1);
            let mut widths = vec![0.0f64; n];
            for (subs, _) in &col {
                for (i, s) in subs.iter().enumerate() {
                    widths[i] = widths[i].max(s.iter().map(Frag::width).sum());
                }
            }
            let rows = col
                .into_iter()
                .enumerate()
                .map(|(r, (subs, h))| (subs, h, Some(heights[r])));
            let (size, frames) = stack(rows, &widths, !start, start, gy, 0.0);
            for (f, px, py) in frames {
                frame.push_frame(px + x, py, f);
            }
            x += size.0 + gx;
        }
        frame.w = x - gx;
        let axis = self.c(K::AxisHeight, fs);
        frame.baseline = Some(frame.h / 2.0 + axis);
        Ok(Frag::of_frame(item, frame))
    }

    fn accent(&self, item: &Item, base: &Item, accent: &Item, above: bool) -> R<Frag> {
        let basef = self.fragment(base)?;
        let fs = basef.font_size;
        let base_attach = basef.attach;
        let mut accent = accent.clone();
        if above && basef.ascent() > self.c(K::FlattenedAccentBaseHeight, fs) {
            accent.flac = true;
        }
        if let Kind::Glyph {
            stretch: Some(s), ..
        } = &mut accent.kind
        {
            s.relative_to = Some(basef.width());
            s.fall_size = Some(fs);
        }
        let acc = self.fragment(&accent)?;
        let accent_attach = acc.attach.0;
        let accf = acc.frame;
        let width = basef.width();
        let attach = if above { base_attach.0 } else { base_attach.1 };
        let accent_x = attach - accent_attach;
        let (gap, (ax, ay), (bx, by)) = if above {
            let gap = -accf.descent() - basef.ascent().min(self.c(K::AccentBaseHeight, fs));
            (gap, (accent_x, 0.0), (0.0, accf.h + gap))
        } else {
            let gap = -accf.ascent();
            (gap, (accent_x, basef.height() + gap), (0.0, 0.0))
        };
        let mut f = Frame::new(width, accf.h + gap + basef.height());
        f.baseline = Some(by + basef.ascent());
        let (text_like, italics, ba, bd) = (
            basef.text_like,
            basef.italics,
            basef.base_ascent,
            basef.base_descent,
        );
        f.push_frame(bx, by, basef.frame);
        f.push_frame(ax, ay, accf);
        let mut out = Frag::of_frame(item, f);
        out.base_ascent = ba;
        out.base_descent = bd;
        out.italics = italics;
        out.text_like = text_like;
        out.attach = base_attach;
        Ok(out)
    }

    fn line(&self, item: &Item, base: &Item, above: bool) -> R<Frag> {
        let content = self.fragment(base)?;
        let fs = content.font_size;
        let (extra, line_y, content_y, baseline, thickness, adjust) = if above {
            let sep = self.c(K::OverbarExtraAscender, fs);
            let t = self.c(K::OverbarRuleThickness, fs);
            let gap = self.c(K::OverbarVerticalGap, fs);
            let extra = sep + t + gap;
            (
                extra,
                sep + t / 2.0,
                extra,
                content.ascent() + extra,
                t,
                0.0,
            )
        } else {
            let sep = self.c(K::UnderbarExtraDescender, fs);
            let t = self.c(K::UnderbarRuleThickness, fs);
            let gap = self.c(K::UnderbarVerticalGap, fs);
            (
                sep + t + gap,
                content.height() + gap + t / 2.0,
                0.0,
                content.ascent(),
                t,
                -content.italics,
            )
        };
        let width = content.width();
        let mut f = Frame::new(width, content.height() + extra);
        f.baseline = Some(baseline);
        let (text_like, italics) = (content.text_like, content.italics);
        f.push_frame(0.0, content_y, content.frame);
        f.items.push(Placed::Rule {
            x0: 0.0,
            y0: line_y,
            x1: width + adjust,
            y1: line_y,
            thickness,
            part: item.part,
        });
        let mut out = Frag::of_frame(item, f);
        out.italics = italics;
        out.text_like = text_like;
        Ok(out)
    }

    fn multiline(&self, item: &Item, rows: &[Vec<Item>]) -> R<Frag> {
        let ncols = rows.iter().map(Vec::len).max().unwrap_or(0);
        let mut widths = vec![0.0f64; ncols];
        let mut laid = Vec::with_capacity(rows.len());
        for row in rows {
            let cells = self.row(row)?;
            for (c, cell) in cells.iter().enumerate() {
                widths[c] = widths[c].max(cell.iter().map(Frag::width).sum());
            }
            let h = measure(&cells);
            laid.push((cells, h, None));
        }
        let leading = if item.size >= Size::Text {
            LEADING
        } else {
            TIGHT_LEADING
        } * item.font_size;
        let ((w, h), frames) = stack(laid, &widths, true, false, leading, 0.0);
        let mut f = Frame::new(w, h);
        for (sub, x, y) in frames {
            f.push_frame(x, y, sub);
        }
        f.baseline = Some(h / 2.0 + self.c(K::AxisHeight, item.font_size));
        Ok(Frag::of_frame(item, f))
    }
}

fn set_stretch(item: &mut Item, s: Stretch) {
    if let Kind::Glyph { stretch, .. } = &mut item.kind {
        *stretch = Some(s);
    }
}

fn into_frag(g: G, part: u32) -> Frag {
    let ascent = g.ascent();
    let mut frame = Frame::new(g.w, g.h);
    frame.baseline = Some(ascent);
    let y0 = ascent + g.align;
    let (mut x, mut y) = (0.0, 0.0);
    let vertical = g.glyphs.iter().all(|x| x.2 != 0.0);
    for &(gid, xa, ya, yo) in &g.glyphs {
        frame.items.push(Placed::Glyph {
            gid,
            x,
            y: y0 - (y + yo),
            size: g.fs,
            part,
        });
        x += xa;
        y += ya;
    }
    let first = g.glyphs.first().map_or(0, |x| x.0);
    let last = g.glyphs.last().map_or(0, |x| x.0);
    Frag {
        base_ascent: ascent,
        base_descent: g.h - ascent,
        frame,
        space: false,
        size: Some(g.size),
        font_size: g.fs,
        italics: g.italics,
        attach: g.attach,
        text_like: !g.extended,
        glyph: Some(GlyphInfo {
            first,
            last,
            vertical,
            size: g.fs,
        }),
    }
}

fn measure(cells: &[Vec<Frag>]) -> (f64, f64) {
    cells
        .iter()
        .flatten()
        .map(|f| (f.ascent(), f.descent()))
        .reduce(|(a, b), (c, d)| (a.max(c), b.max(d)))
        .unwrap_or((0.0, 0.0))
}

fn into_frame(frags: Vec<Frag>) -> Frame {
    line_frame(vec![frags], &[], true, None)
}

fn line_frame(
    cells: Vec<Vec<Frag>>,
    points: &[f64],
    right_first: bool,
    height: Option<(f64, f64)>,
) -> Frame {
    let (ascent, descent) = height.unwrap_or_else(|| measure(&cells));
    let mut frame = Frame::new(0.0, ascent + descent);
    frame.baseline = Some(ascent);
    let mut prev = 0.0;
    let mut x_end = 0.0;
    for (i, cell) in cells.into_iter().enumerate() {
        let width: f64 = cell.iter().map(Frag::width).sum();
        let cell_x = match points.get(i) {
            Some(&p) => {
                let right = right_first && i % 2 == 0;
                let x = if right { p - width } else { prev };
                prev = p;
                x
            }
            None => prev,
        };
        let mut x = cell_x;
        for f in cell {
            let y = ascent - f.ascent();
            let w = f.width();
            frame.push_frame(x, y, f.frame);
            x += w;
        }
        x_end = x;
    }
    frame.w = x_end;
    frame
}

type Row = (Vec<Vec<Frag>>, (f64, f64), Option<(f64, f64)>);

fn stack(
    rows: impl IntoIterator<Item = Row>,
    widths: &[f64],
    right_first: bool,
    start: bool,
    leading: f64,
    start_y: f64,
) -> ((f64, f64), Vec<(Frame, f64, f64)>) {
    let (points, total) = if widths.len() <= 1 {
        (Vec::new(), widths.first().copied().unwrap_or(0.0))
    } else {
        let mut acc = 0.0;
        let points: Vec<f64> = widths
            .iter()
            .map(|w| {
                acc += w;
                acc
            })
            .collect();
        (points, acc)
    };
    let mut frames = Vec::new();
    let (mut w, mut y) = (0.0f64, start_y);
    for (i, (cells, height, row_height)) in rows.into_iter().enumerate() {
        let sub = line_frame(cells, &points, right_first, Some(height));
        let (ra, rd) = row_height.unwrap_or(height);
        if i > 0 {
            y += leading;
        }
        let py = y + ra - sub.ascent();
        let px = if points.is_empty() && !start {
            (total - sub.w) / 2.0
        } else {
            0.0
        };
        w = w.max(sub.w);
        y += ra + rd;
        frames.push((sub, px, py));
    }
    ((w, y), frames)
}

fn process(items: Vec<Entry>, closing: bool) -> Vec<Entry> {
    let mut out: Vec<Entry> = Vec::with_capacity(items.len());
    let mut last: Option<usize> = None;
    for e in items {
        let mut item = match e {
            Entry::Item(i) => i,
            Entry::Align => {
                out.push(Entry::Align);
                continue;
            }
            other => {
                last = None;
                out.push(other);
                continue;
            }
        };
        if item.class() == Class::Vary {
            if let Some(Entry::Item(prev)) = last.map(|i| &out[i]) {
                if matches!(
                    prev.class(),
                    Class::Normal | Class::Alphabetic | Class::Closing | Class::Fence
                ) {
                    item.class = Some(Class::Binary);
                }
            }
        }
        if let Some(i) = last {
            if let Entry::Item(prev) = &mut out[i] {
                spacing(prev, &mut item);
            }
        }
        last = Some(out.len());
        out.push(Entry::Item(item));
    }
    if closing {
        if let Some(Entry::Item(item)) = out.last_mut() {
            if item.rclass() == Class::Punctuation && item.size > Size::Script {
                item.rspace = Some(THIN);
            }
        }
    }
    out
}

fn spacing(l: &mut Item, r: &mut Item) {
    use Class::*;
    match (l.rclass(), r.lclass()) {
        (_, Punctuation) => {}
        (Punctuation, _) if !l.script() => l.rspace = Some(THIN),
        (Opening, _) | (_, Closing) => {}
        (Relation, Relation) => {}
        (Relation, _) if !l.script() => l.rspace = Some(THICK),
        (_, Relation) if !r.script() => r.lspace = Some(THICK),
        (Binary, _) if !l.script() => l.rspace = Some(MEDIUM),
        (_, Binary) if !r.script() => r.lspace = Some(MEDIUM),
        (Large, Opening | Fence) => {}
        (Large, _) => l.rspace = Some(THIN),
        (_, Large) => r.lspace = Some(THIN),
        _ => {}
    }
}
