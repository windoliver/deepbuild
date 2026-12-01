use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use deep_canvas_effects::lit::{self, Face, Lamp, Light, Surface};
use deep_canvas_marks::look::Lit;
use gpui_kit::*;

use crate::chrome_fx::{Effect, Place};

static POINTER: Mutex<Option<[f32; 2]>> = Mutex::new(None);
static POINTER_LIGHT: AtomicBool = AtomicBool::new(true);
static POINTER_DREW: AtomicBool = AtomicBool::new(false);
static GLARING: AtomicBool = AtomicBool::new(false);
static EFFECTS: AtomicBool = AtomicBool::new(true);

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

pub fn ground(name: &str, look: &Lit, scale: f32, color: Rgba, surfaces: &[Surface]) -> Effect {
    Effect {
        name: name.to_string().into(),
        operator: lit::GROUND.into(),
        params: lit::ground_params(&light(look, scale, [0.0, 0.0]), rgba(color), surfaces),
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

thread_local! {
    static PAINTED: RefCell<Vec<(String, Vec<f32>, Bounds<Pixels>)>> = const { RefCell::new(Vec::new()) };
}

pub fn painted(operator: &str, params: &[f32], bounds: Bounds<Pixels>) {
    if lit::NAMES.contains(&operator) {
        PAINTED.with(|p| {
            let mut p = p.borrow_mut();
            p.retain(|(_, _, b)| *b != bounds);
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
