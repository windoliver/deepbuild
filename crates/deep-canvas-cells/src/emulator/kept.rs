use super::{Cell, Color, Pen, G};

const KEPT_ROW_OVERHEAD: usize = 32;

#[derive(Clone, Debug)]
pub(super) struct KeptRow(Box<[u8]>);

fn push_color(out: &mut Vec<u8>, color: Color) {
    match color {
        Color::Default => out.push(0),
        Color::Indexed(i) => out.extend_from_slice(&[1, i]),
        Color::Rgb([r, g, b]) => out.extend_from_slice(&[2, r, g, b]),
    }
}

impl KeptRow {
    pub(super) fn of(row: &[Cell]) -> KeptRow {
        let plain = Pen::default();
        let end = row
            .iter()
            .rposition(|c| !c.g.is_empty() || c.w == 0 || c.pen() != plain)
            .map_or(0, |last| last + 1);
        let mut text = String::with_capacity(end);
        for c in row[..end].iter().filter(|c| c.w != 0) {
            match &c.g {
                G::Empty => text.push(' '),
                g => g.push_to(&mut text),
            }
        }
        let text = &text.as_bytes()[..text.len().min(usize::from(u16::MAX))];
        let mut out = Vec::with_capacity(2 + text.len());
        out.extend_from_slice(&(text.len() as u16).to_le_bytes());
        out.extend_from_slice(text);
        if row[..end].iter().any(|c| c.pen() != plain) {
            let mut x = 0;
            while x < end {
                let pen = row[x].pen();
                let run = row[x..end].iter().take_while(|c| c.pen() == pen).count();
                out.extend_from_slice(&(run as u16).to_le_bytes());
                out.push(pen.attrs as u8);
                push_color(&mut out, pen.fg);
                push_color(&mut out, pen.bg);
                x += run;
            }
        }
        KeptRow(out.into_boxed_slice())
    }

    pub(super) fn text(&self) -> String {
        let len = usize::from(u16::from_le_bytes([self.0[0], self.0[1]]));
        let text = String::from_utf8_lossy(&self.0[2..2 + len]);
        text.trim_end_matches(' ').to_string()
    }

    pub(super) fn cost(&self) -> usize {
        self.0.len() + KEPT_ROW_OVERHEAD
    }
}
