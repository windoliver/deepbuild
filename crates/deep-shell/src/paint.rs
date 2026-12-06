use deep_text::{Atlas, Shaper, Spec, PAGE, PHASES};

use crate::bands::Layer;
use crate::layout::Rect;
use crate::shell::{Shell, ViewId, ROW_HEIGHT};

pub type Quad = [f32; 12];

pub const WINDOW: [f32; 4] = rgb(0xFA, 0xFA, 0xF9);
pub const LIST: [f32; 4] = rgb(0xF2, 0xF2, 0xF0);
pub const HOVER: [f32; 4] = rgb(0xE6, 0xE6, 0xE3);
pub const SELECTED: [f32; 4] = rgb(0xDC, 0xE6, 0xF5);
pub const INK: [f32; 4] = rgb(0x1F, 0x1F, 0x1F);
pub const MUTED: [f32; 4] = rgb(0x6B, 0x6B, 0x6B);
pub const EDGE: [f32; 4] = rgb(0xD0, 0xD0, 0xCC);
pub const SURFACE: [f32; 4] = rgb(0xFF, 0xFF, 0xFF);
pub const WAITING: [f32; 4] = rgb(0xD9, 0x7A, 0x1E);
pub const RUNNING: [f32; 4] = rgb(0x2F, 0x80, 0xED);

const fn rgb(r: u8, g: u8, b: u8) -> [f32; 4] {
    [r as f32 / 255., g as f32 / 255., b as f32 / 255., 1.]
}

pub struct Text {
    shaper: Shaper,
    atlas: Atlas,
    pub glyphs_left_out: u64,
}

impl Default for Text {
    fn default() -> Self {
        Text::new()
    }
}

impl Text {
    pub fn new() -> Text {
        Text {
            shaper: Shaper::new(),
            atlas: Atlas::new(),
            glyphs_left_out: 0,
        }
    }

    pub fn atlas(&self) -> &Atlas {
        &self.atlas
    }

    pub fn tick(&mut self) {
        self.atlas.tick();
    }

    pub fn width(&mut self, text: &str, size: f32, weight: u16) -> f32 {
        self.shaper.shape(&spec(text, size, weight)).width
    }

    pub fn draw(
        &mut self,
        text: &str,
        (size, weight): (f32, u16),
        origin: [f32; 2],
        color: [f32; 4],
        scale: f32,
        out: &mut Vec<Quad>,
    ) {
        let shaped = self.shaper.shape(&spec(text, size, weight));
        let page = PAGE as f32;
        for glyph in &shaped.glyphs {
            let (x, px) = pen((origin[0] + glyph.x) * scale);
            let (y, py) = pen((origin[1] + glyph.y) * scale);
            let placed = self.atlas.glyph_at(
                &glyph.font,
                glyph.id,
                &glyph.coords,
                glyph.size * scale,
                [px, py],
                glyph.skew,
            );
            match placed {
                Some(p) if p.page == 0 => out.push(quad(
                    Rect::new(
                        (x + p.left) as f32,
                        (y + p.top) as f32,
                        p.w as f32,
                        p.h as f32,
                    ),
                    color,
                    [
                        p.x as f32 / page,
                        p.y as f32 / page,
                        p.w as f32 / page,
                        p.h as f32 / page,
                    ],
                )),
                Some(_) => self.glyphs_left_out += 1,
                None => {}
            }
        }
    }
}

fn spec(text: &str, size: f32, weight: u16) -> Spec<'_> {
    let mut spec = Spec::label(text);
    spec.size = size;
    spec.weight = weight;
    spec
}

fn pen(at: f32) -> (i32, u8) {
    let steps = (at * f32::from(PHASES)).round() as i32;
    let whole = steps.div_euclid(i32::from(PHASES));
    (whole, (steps - whole * i32::from(PHASES)) as u8)
}

pub fn quad(rect: Rect, color: [f32; 4], uv: [f32; 4]) -> Quad {
    [
        rect.x, rect.y, rect.w, rect.h, color[0], color[1], color[2], color[3], uv[0], uv[1],
        uv[2], uv[3],
    ]
}

fn fill(rect: Rect, color: [f32; 4], scale: f32, out: &mut Vec<Quad>) {
    out.push(quad(
        Rect::new(
            rect.x * scale,
            rect.y * scale,
            rect.w * scale,
            rect.h * scale,
        ),
        color,
        [0.; 4],
    ));
}

fn framed(rect: Rect, scale: f32, out: &mut Vec<Quad>) {
    fill(rect, EDGE, scale, out);
    fill(
        Rect::new(rect.x + 1., rect.y + 1., rect.w - 2., rect.h - 2.),
        SURFACE,
        scale,
        out,
    );
}

const BODY: (f32, u16) = (13., 400);
const TITLE: (f32, u16) = (15., 600);

pub fn layer(shell: &Shell, layer: &Layer, text: &mut Text, scale: f32, out: &mut Vec<Quad>) {
    let r = shell.regions();
    match layer.view {
        ViewId::Root | ViewId::Page => fill(layer.rect, WINDOW, scale, out),
        ViewId::List => fill(layer.rect, LIST, scale, out),
        ViewId::Row(id) => {
            let Some(index) = shell.rows().iter().position(|row| row.id == id) else {
                return;
            };
            let row = &shell.rows()[index];
            let rect = shell.row_rect(index);
            let background = if shell.selected() == Some(index) {
                SELECTED
            } else if shell.hovered() == Some(index) {
                HOVER
            } else {
                LIST
            };
            fill(layer.rect, background, scale, out);
            let mark = if row.state == "waiting" {
                WAITING
            } else {
                RUNNING
            };
            fill(
                Rect::new(rect.x + 12., rect.y + ROW_HEIGHT / 2. - 4., 8., 8.),
                mark,
                scale,
                out,
            );
            let top = rect.y + (ROW_HEIGHT - (1.3 * BODY.0).round()) / 2.;
            text.draw(&row.title, BODY, [rect.x + 28., top], INK, scale, out);
            let word = text.width(&row.state, BODY.0, BODY.1);
            text.draw(
                &row.state,
                BODY,
                [rect.right() - 12. - word, top],
                MUTED,
                scale,
                out,
            );
        }
        ViewId::Card => {
            framed(r.card, scale, out);
            let question = match shell.selected() {
                Some(index) => format!("{} asks to run its checks", shell.rows()[index].title),
                None => "Nothing needs you".to_string(),
            };
            text.draw(
                &question,
                TITLE,
                [r.card.x + 20., r.card.y + 20.],
                INK,
                scale,
                out,
            );
            text.draw(
                "Default in 10 minutes: allow",
                BODY,
                [r.card.x + 20., r.card.y + 52.],
                MUTED,
                scale,
                out,
            );
        }
        ViewId::Input => {
            framed(r.input, scale, out);
            text.draw(
                "Say what you want",
                BODY,
                [r.input.x + 16., r.input.y + (r.input.h - 17.) / 2.],
                MUTED,
                scale,
                out,
            );
        }
    }
}
