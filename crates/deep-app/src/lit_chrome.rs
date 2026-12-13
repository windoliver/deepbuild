use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use deep_canvas_effects::lit::{self, Face, Lamp, Light, Surface};
use deep_canvas_marks::look::Lit;
use deep_shell::ui::*;

use crate::chrome_fx::{Effect, Place};

static POINTER: Mutex<Option<[f32; 2]>> = Mutex::new(None);
static POINTER_LIGHT: AtomicBool = AtomicBool::new(true);
static POINTER_DREW: AtomicBool = AtomicBool::new(false);
static GLARING: AtomicBool = AtomicBool::new(false);
static EFFECTS: AtomicBool = AtomicBool::new(true);
static DELIVERED_ONLY: AtomicBool = AtomicBool::new(false);
static DELIVERING: AtomicBool = AtomicBool::new(false);

pub fn set_pointer(at: Option<[f32; 2]>) {
    if let Ok(mut p) = POINTER.lock() {
        *p = at;
    }
}

pub fn pointer() -> Option<[f32; 2]> {
    POINTER.lock().ok().and_then(|p| *p)
}

pub fn set_pointer_light(on: bool) {
    POINTER_LIGHT.store(on, Ordering::Relaxed);
}

pub fn pointer_light() -> bool {
    POINTER_LIGHT.load(Ordering::Relaxed)
}

pub fn take_pointer_drew() -> bool {
    POINTER_DREW.swap(false, Ordering::Relaxed)
}

pub fn hear_delivered_only() {
    DELIVERED_ONLY.store(true, Ordering::Relaxed);
}

pub fn delivering(on: bool) {
    DELIVERING.store(on, Ordering::Relaxed);
}

pub fn pointer_heard() -> bool {
    !DELIVERED_ONLY.load(Ordering::Relaxed) || DELIVERING.load(Ordering::Relaxed)
}

pub fn set_effects(on: bool) {
    EFFECTS.store(on, Ordering::Relaxed);
}

pub fn effects() -> bool {
    EFFECTS.load(Ordering::Relaxed)
}

pub fn set_glaring(on: bool) {
    GLARING.store(on, Ordering::Relaxed);
}

pub fn patch(params: &[f32]) -> Vec<f32> {
    let mut params = params.to_vec();
    let at = pointer().filter(|_| pointer_light());
    lit::point(&mut params, at);
    if lit::pointer_lit(&params) {
        POINTER_DREW.store(true, Ordering::Relaxed);
    }
    params
}

pub fn light(look: &Lit, scale: f32, origin: [f32; 2]) -> Light {
    Light {
        scale,
        origin,
        ambient: look.ambient as f32,
        lamps: look
            .lamps
            .iter()
            .map(|l| match l {
                deep_canvas_marks::look::Lamp::Distant {
                    direction,
                    spread,
                    intensity,
                    ..
                } => Lamp::Distant {
                    direction: direction.map(|d| d as f32),
                    spread_deg: *spread as f32,
                    intensity: *intensity as f32,
                },
                deep_canvas_marks::look::Lamp::Pointer {
                    height,
                    radius,
                    intensity,
                    ..
                } => Lamp::Pointer {
                    height: *height as f32,
                    radius: *radius as f32,
                    intensity: *intensity as f32,
                },
            })
            .collect(),
    }
}

fn rgba(c: Rgba) -> [f32; 4] {
    [c.r, c.g, c.b, c.a]
}

pub fn ground(
    name: &str,
    look: &Lit,
    scale: f32,
    origin: [f32; 2],
    color: Rgba,
    surfaces: &[Surface],
) -> Effect {
    Effect {
        name: name.to_string().into(),
        operator: lit::GROUND.into(),
        params: lit::ground_params(&light(look, scale, origin), rgba(color), surfaces),
        backdrop: None,
        radii: Corners::all(px(0.)),
        place: Place::Under,
        fx: None,
    }
}

pub fn material(name: &str) -> Option<usize> {
    lit::MATERIALS.iter().position(|m| *m == name)
}

pub struct Lighted<'a> {
    pub name: &'a str,
    pub look: &'a Lit,
    pub scale: f32,
    pub surface: Surface,
    pub fill: Rgba,
    pub material: usize,
    pub ink: Hsla,
    pub floor: f64,
    pub texts: Vec<[f32; 4]>,
}

pub fn face(l: Lighted<'_>) -> Effect {
    let glass = lit::MATERIALS[l.material] == "glass";
    let [x, y, _, _] = l.surface.rect;
    let face = Face {
        surface: l.surface,
        fill: rgba(l.fill),
        material: l.material,
        ink: rgba(Rgba::from(l.ink)),
        floor: l.floor as f32,
        glare: GLARING.load(Ordering::Relaxed),
        texts: std::array::from_fn(|k| l.texts.get(k).copied().unwrap_or([0.0; 4])),
        text_count: l.texts.len().min(lit::TEXTS),
    };
    Effect {
        name: l.name.to_string().into(),
        operator: if glass { lit::GLASS } else { lit::FACE }.into(),
        params: lit::face_params(&light(l.look, l.scale, [x, y]), &face),
        backdrop: glass.then_some(BackdropScale::Full),
        radii: Corners::all(px(0.)),
        place: Place::Under,
        fx: None,
    }
}

type PaintedLights = RefCell<Vec<(String, Vec<f32>, Bounds<Pixels>)>>;

const PAINTED_KEPT: usize = 256;

thread_local! {
    // cache: entries 256, bytes 65_536
    static PAINTED: PaintedLights = const { RefCell::new(Vec::new()) };
}

pub fn painted(operator: &str, params: &[f32], bounds: Bounds<Pixels>) {
    if lit::NAMES.contains(&operator) {
        PAINTED.with(|p| {
            let mut p = p.borrow_mut();
            p.retain(|(_, _, b)| *b != bounds);
            if p.len() == PAINTED_KEPT {
                p.remove(0);
            }
            let mut params = params.to_vec();
            lit::point(&mut params, pointer().filter(|_| pointer_light()));
            p.push((operator.to_string(), params, bounds));
        });
    }
}

pub fn faces() -> Vec<(String, Vec<f32>, Bounds<Pixels>)> {
    PAINTED.with(|p| {
        p.borrow()
            .iter()
            .filter(|(op, _, _)| op == lit::FACE)
            .cloned()
            .collect()
    })
}

const TILE: f32 = 256.0;

pub fn reach(look: &Lit, window: [f32; 2], s: &Surface) -> f32 {
    let h = f64::from(s.height);
    let diag = f64::from(window[0]).hypot(f64::from(window[1]));
    let mut reach = 12.0 * h;
    for lamp in &look.lamps {
        let far = match lamp {
            deep_canvas_marks::look::Lamp::Distant {
                direction, spread, ..
            } => {
                let n = direction
                    .iter()
                    .map(|d| d * d)
                    .sum::<f64>()
                    .sqrt()
                    .max(1e-9);
                let along = direction[0].hypot(direction[1]) / n;
                h * along / (direction[2] / n) + 2.0 * h * spread.to_radians().tan()
            }
            deep_canvas_marks::look::Lamp::Pointer { height, radius, .. } => {
                (diag + 2.0 * radius) * h / height
            }
        };
        reach = reach.max(far + 2.0);
    }
    reach as f32
}

pub fn tiles(look: &Lit, window: [f32; 2], surfaces: &[Surface]) -> Vec<([f32; 4], Vec<Surface>)> {
    let cols = (window[0] / TILE).ceil().max(1.0) as usize;
    let rows = (window[1] / TILE).ceil().max(1.0) as usize;
    let reached: Vec<(Surface, [f32; 4])> = surfaces
        .iter()
        .map(|s| {
            let r = reach(look, window, s);
            let [x, y, w, h] = s.rect;
            (*s, [x - r, y - r, x + w + r, y + h + r])
        })
        .collect();
    let mut out = Vec::new();
    for row in 0..rows {
        for col in 0..cols {
            let x0 = col as f32 * TILE;
            let y0 = row as f32 * TILE;
            let x1 = (x0 + TILE).min(window[0]);
            let y1 = (y0 + TILE).min(window[1]);
            let near: Vec<Surface> = reached
                .iter()
                .filter(|(_, [a, b, c, d])| *a < x1 && *c > x0 && *b < y1 && *d > y0)
                .map(|(s, _)| *s)
                .collect();
            if !near.is_empty() {
                out.push(([x0, y0, x1 - x0, y1 - y0], near));
            }
        }
    }
    out
}
