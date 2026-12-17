use serde_json::Value;

use super::{clip, frame, inside, label, number, rect, split, Nav, Span};

pub const BAR: f64 = 8.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Off,
    Auto,
    Show,
}

impl Mode {
    fn of(v: Option<&Value>) -> Mode {
        match v.and_then(Value::as_str) {
            Some("off") => Mode::Off,
            Some("show") => Mode::Show,
            _ => Mode::Auto,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Scroll {
    pub frame: [f64; 4],
    pub count: u32,
    pub height: f64,
    pub width: f64,
    pub follow: bool,
    pub modes: [Mode; 2],
}

impl Scroll {
    pub fn of(params: &Value) -> Option<Scroll> {
        let frame = frame(params)?;
        let rows = params.get("rows")?;
        let count = rows.get("count")?.as_u64()?.min(u64::from(u32::MAX)) as u32;
        Some(Scroll {
            frame,
            count,
            height: number(rows, "height", 24.0),
            width: number(rows, "width", frame[2]),
            follow: super::flag(params, "follow_focus", true),
            modes: [
                Mode::of(params.get("h_mode")),
                Mode::of(params.get("v_mode")),
            ],
        })
    }

    pub fn content(&self) -> [f64; 2] {
        [self.width, f64::from(self.count) * self.height]
    }

    pub fn max(&self) -> [f64; 2] {
        let c = self.content();
        let along = |axis: usize| match self.modes[axis] {
            Mode::Off => 0.0,
            _ => (c[axis] - self.frame[2 + axis]).max(0.0),
        };
        [along(0), along(1)]
    }

    pub fn clamp(&self, o: [f64; 2]) -> [f64; 2] {
        let m = self.max();
        [o[0].clamp(0.0, m[0]), o[1].clamp(0.0, m[1])]
    }

    pub fn bars(&self) -> [bool; 2] {
        let c = self.content();
        let shown = |axis: usize| match self.modes[axis] {
            Mode::Off => false,
            Mode::Show => true,
            Mode::Auto => c[axis] > self.frame[2 + axis],
        };
        [shown(0), shown(1)]
    }

    pub fn drawn(&self, o: [f64; 2]) -> Option<[u32; 2]> {
        if self.count == 0 || self.frame[3] <= 0.0 {
            return None;
        }
        let first = (o[1] / self.height).floor().max(0.0) as u32;
        let end = ((o[1] + self.frame[3]) / self.height).ceil() as u64;
        let last = end.min(u64::from(self.count)) as u32;
        (last > first).then(|| [first, last - 1])
    }

    pub fn row_at(&self, o: [f64; 2], p: [f64; 2]) -> Option<u32> {
        if !inside(self.frame, p) {
            return None;
        }
        let i = ((p[1] - self.frame[1] + o[1]) / self.height).floor();
        (i >= 0.0 && i < f64::from(self.count)).then_some(i as u32)
    }

    pub fn row_box(&self, o: [f64; 2], i: u32) -> [f64; 4] {
        [
            self.frame[0] - o[0],
            self.frame[1] + f64::from(i) * self.height - o[1],
            self.width,
            self.height,
        ]
    }

    pub fn start(&self, o: [f64; 2]) -> Option<u32> {
        let [first, last] = self.drawn(o)?;
        let whole = (o[1] / self.height).ceil();
        let fits = (whole + 1.0) * self.height <= o[1] + self.frame[3];
        Some(if fits && whole <= f64::from(last) {
            whole as u32
        } else {
            first
        })
    }

    pub fn moved(&self, i: u32, nav: Nav) -> u32 {
        let last = self.count.saturating_sub(1);
        let page = ((self.frame[3] / self.height).floor() as u32).max(1);
        match nav {
            Nav::Down => (i + 1).min(last),
            Nav::Up => i.saturating_sub(1),
            Nav::PageDown => i.saturating_add(page).min(last),
            Nav::PageUp => i.saturating_sub(page),
            Nav::Home => 0,
            Nav::End => last,
            Nav::Left | Nav::Right => i,
        }
    }

    pub fn followed(&self, o: [f64; 2], i: u32) -> [f64; 2] {
        let top = f64::from(i) * self.height;
        let bottom = top + self.height;
        let y = if top < o[1] {
            top
        } else if bottom > o[1] + self.frame[3] {
            bottom - self.frame[3]
        } else {
            o[1]
        };
        self.clamp([o[0], y])
    }

    pub fn bar_boxes(&self, o: [f64; 2]) -> Vec<([f64; 4], [f64; 4])> {
        let [h, v] = self.bars();
        let c = self.content();
        let mut out = Vec::new();
        let thumb = |track: [f64; 4], axis: usize| {
            let view = self.frame[2 + axis];
            let share = if c[axis] > 0.0 {
                (view / c[axis]).min(1.0)
            } else {
                1.0
            };
            let span = (track[2 + axis] * share).max((2.0 * BAR).min(track[2 + axis]));
            let max = self.max()[axis];
            let at = if max > 0.0 {
                (track[2 + axis] - span) * o[axis] / max
            } else {
                0.0
            };
            let mut t = track;
            t[axis] += at;
            t[2 + axis] = span;
            t
        };
        if v {
            let track = split(self.frame, true, &[Span::Fill, Span::Fixed(BAR)])[1];
            out.push((track, thumb(track, 1)));
        }
        if h {
            let track = split(self.frame, false, &[Span::Fill, Span::Fixed(BAR)])[1];
            out.push((track, thumb(track, 0)));
        }
        out
    }

    pub fn drawing(
        &self,
        o: [f64; 2],
        focus: Option<u32>,
        id: &str,
        tiers: &[String; 4],
    ) -> Vec<(String, Value)> {
        let [back, bar, text, ring] = tiers;
        let part = |p: &str| format!("{id}-ui-{p}");
        let mut out = Vec::new();
        for i in self.drawn(o).into_iter().flat_map(|[a, b]| a..=b) {
            let b = clip(self.row_box(o, i), self.frame);
            if i % 2 == 1 {
                out.push(rect(part(&format!("row-{i}")), back, b, "raised", false));
            }
            out.push(label(
                part(&format!("label-{i}")),
                text,
                b,
                &format!("Row {i}"),
            ));
            if focus == Some(i) {
                out.push(rect(part("focus"), ring, b, "focus", true));
            }
        }
        for (k, (track, thumb)) in self.bar_boxes(o).into_iter().enumerate() {
            out.push(rect(
                part(&format!("track-{k}")),
                back,
                track,
                "raised",
                false,
            ));
            out.push(rect(
                part(&format!("thumb-{k}")),
                bar,
                thumb,
                "muted",
                false,
            ));
        }
        out
    }
}
