use super::Pen;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Color {
    Default,
    Indexed(u8),
    Rgb([u8; 3]),
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum G {
    Empty,
    One(char),
    Many(Box<str>),
}

impl G {
    pub fn is_empty(&self) -> bool {
        *self == G::Empty
    }

    pub fn text(&self) -> String {
        let mut s = String::new();
        self.push_to(&mut s);
        s
    }

    pub(super) fn push_to(&self, s: &mut String) {
        match self {
            G::Empty => {}
            G::One(c) => s.push(*c),
            G::Many(t) => s.push_str(t),
        }
    }

    pub(super) fn ends_with_zwj(&self) -> bool {
        match self {
            G::Empty => false,
            G::One(c) => *c == '\u{200d}',
            G::Many(t) => t.ends_with('\u{200d}'),
        }
    }

    pub(super) fn extend(&mut self, c: char) {
        let mut t = self.text();
        t.push(c);
        *self = G::Many(t.into_boxed_str());
    }
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Cell {
    pub g: G,
    pub fg: Color,
    pub bg: Color,
    pub attrs: u16,
    pub link: u32,
    pub w: u8,
}

impl Cell {
    pub(super) fn blank(pen: &Pen) -> Cell {
        Cell {
            g: G::Empty,
            fg: Color::Default,
            bg: pen.bg,
            attrs: 0,
            link: 0,
            w: 1,
        }
    }

    pub(super) fn continues(pen: &Pen) -> Cell {
        Cell {
            g: G::Empty,
            fg: pen.fg,
            bg: pen.bg,
            attrs: pen.attrs,
            link: pen.link,
            w: 0,
        }
    }

    pub(super) fn pen(&self) -> Pen {
        Pen {
            fg: self.fg,
            bg: self.bg,
            attrs: self.attrs,
            link: 0,
        }
    }

    pub fn ink_and_ground(&self, fg: [u8; 3], bg: [u8; 3]) -> ([u8; 3], [u8; 3]) {
        if self.attrs & super::INVERSE == 0 {
            (fg, bg)
        } else {
            (bg, fg)
        }
    }

    pub fn bold(&self) -> bool {
        self.attrs & super::BOLD != 0
    }
}

pub fn glyphs(row: &[Cell]) -> Vec<(usize, String)> {
    row.iter()
        .enumerate()
        .filter(|(_, c)| c.w != 0 && !c.g.is_empty() && c.g != G::One(' '))
        .map(|(x, c)| (x, c.g.text()))
        .collect()
}

pub fn pieces(glyphs: &[(usize, String)]) -> Vec<(usize, String)> {
    let mut out: Vec<(usize, String)> = Vec::new();
    for (col, g) in glyphs {
        match out.last_mut() {
            Some((from, text)) if g.len() == 1 && text.is_ascii() && *from + text.len() <= *col => {
                while *from + text.len() < *col {
                    text.push(' ');
                }
                text.push_str(g);
            }
            _ => out.push((*col, g.clone())),
        }
    }
    out
}

pub(super) fn mend_row(row: &mut [Cell], pen: &Pen) {
    for x in 0..row.len() {
        let orphan = match row[x].w {
            2 => row.get(x + 1).is_none_or(|next| next.w != 0),
            0 => x == 0 || row[x - 1].w != 2,
            _ => false,
        };
        if orphan {
            row[x] = Cell::blank(pen);
        }
    }
}
