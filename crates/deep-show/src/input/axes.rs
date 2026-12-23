use deep_canvas::scope::{Marker, DOT};

use crate::hub::Hub;

type Rgb = [u8; 3];

struct Canvas<'a> {
    rgba: &'a mut [u8],
    size: [usize; 2],
}

fn segment(p: [f64; 2], a: [f64; 2], b: [f64; 2]) -> f64 {
    let (ab, ap) = ([b[0] - a[0], b[1] - a[1]], [p[0] - a[0], p[1] - a[1]]);
    let along = ab[0] * ab[0] + ab[1] * ab[1];
    let s = if along > 0.0 {
        ((ap[0] * ab[0] + ap[1] * ab[1]) / along).clamp(0.0, 1.0)
    } else {
        0.0
    };
    (ap[0] - ab[0] * s).hypot(ap[1] - ab[1] * s)
}

impl Canvas<'_> {
    fn paint(&mut self, around: [f64; 2], reach: f64, color: Rgb, cover: impl Fn([f64; 2]) -> f64) {
        let [w, h] = self.size;
        let span = |c: f64, n: usize| {
            let lo = (c - reach).floor().max(0.0) as usize;
            let hi = ((c + reach).ceil().max(0.0) as usize).min(n);
            lo..hi
        };
        for y in span(around[1], h) {
            for x in span(around[0], w) {
                let a = cover([x as f64 + 0.5, y as f64 + 0.5]).clamp(0.0, 1.0);
                let px = &mut self.rgba[(y * w + x) * 4..][..3];
                for (c, to) in px.iter_mut().zip(color) {
                    *c = (f64::from(*c) * (1.0 - a) + f64::from(to) * a).round() as u8;
                }
            }
        }
    }

    fn disc(&mut self, at: [f64; 2], r: f64, color: Rgb) {
        self.paint(at, r + 1.0, color, |p| {
            r - (p[0] - at[0]).hypot(p[1] - at[1]) + 0.5
        });
    }

    fn ring(&mut self, at: [f64; 2], r: f64, width: f64, color: Rgb) {
        let d = |p: [f64; 2]| ((p[0] - at[0]).hypot(p[1] - at[1]) - r).abs();
        self.paint(at, r + width + 1.0, color, |p| width / 2.0 - d(p) + 0.5);
    }

    fn line(&mut self, a: [f64; 2], b: [f64; 2], width: f64, color: Rgb) {
        let mid = [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0];
        let reach = (b[0] - a[0]).hypot(b[1] - a[1]) / 2.0 + width + 1.0;
        self.paint(mid, reach, color, |p| width / 2.0 - segment(p, a, b) + 0.5);
    }

    fn letter(&mut self, at: [f64; 2], half: [f64; 2], width: f64, color: Rgb, axis: &str) {
        let strokes: &[[[f64; 2]; 2]] = match axis {
            "x" => &[[[-1.0, -1.0], [1.0, 1.0]], [[-1.0, 1.0], [1.0, -1.0]]],
            "y" => &[
                [[-1.0, -1.0], [0.0, 0.0]],
                [[1.0, -1.0], [0.0, 0.0]],
                [[0.0, 0.0], [0.0, 1.0]],
            ],
            _ => &[
                [[-1.0, -1.0], [1.0, -1.0]],
                [[1.0, -1.0], [-1.0, 1.0]],
                [[-1.0, 1.0], [1.0, 1.0]],
            ],
        };
        let place = |q: [f64; 2]| [at[0] + q[0] * half[0], at[1] + q[1] * half[1]];
        for [a, b] in strokes {
            self.line(place(*a), place(*b), width, color);
        }
    }
}

impl Hub<'_> {
    pub(crate) fn axes_onto(&self, panel: &str, rgba: &mut [u8], size: [u16; 2]) {
        let Some(scope) = self.scopes.get(panel).map(|s| &s.scope) else {
            return;
        };
        let markers: Vec<Marker> = scope.markers();
        let rect = scope.drawn();
        let Some(k) = (!markers.is_empty() && rect[2] > 0.0).then(|| f64::from(size[0]) / rect[2])
        else {
            return;
        };
        let shown = self.panel_document(panel).map(|(doc, _)| doc);
        let own = shown.and_then(|doc| self.look_of(&doc));
        let light = &own.as_ref().unwrap_or(&self.look).light;
        let role = |name: &str, or: Rgb| light.get(name).copied().unwrap_or(or);
        let (accent, ink, ground) = (
            role("accent", [64, 96, 224]),
            role("ink", [24, 24, 24]),
            role("ground", [255; 3]),
        );
        let at = |m: &Marker| [(m.pos[0] - rect[0]) * k, (m.pos[1] - rect[1]) * k];
        let n = markers.len() as f64;
        let centre = markers
            .iter()
            .map(at)
            .fold([0.0, 0.0], |c, p| [c[0] + p[0] / n, c[1] + p[1] / n]);
        let mut canvas = Canvas {
            rgba,
            size: [usize::from(size[0]), usize::from(size[1])],
        };
        let r = DOT * k;
        for m in &markers {
            let p = at(m);
            if m.plus() {
                canvas.line(centre, p, 1.5 * k, ink);
                canvas.disc(p, r, accent);
                canvas.ring(p, r, k, ink);
                canvas.letter(p, [2.6 * k, 3.4 * k], 1.4 * k, ground, &m.axis[1..]);
            } else {
                canvas.disc(p, r - k, ground);
                canvas.ring(p, r - k, 1.5 * k, accent);
            }
            if m.focused {
                canvas.ring(p, r + 3.0 * k, 1.5 * k, ink);
            }
        }
    }
}
