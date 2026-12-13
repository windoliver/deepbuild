// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};

use super::element::SharedString;
use super::geometry::{Corners, Pixels};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct ChromeLayer {
    pub opacity: f32,
    pub radii: Corners<Pixels>,
    pub edge: Pixels,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum BackdropScale {
    Full,
    Half,
    Quarter,
}

impl BackdropScale {
    pub fn factor(self) -> f32 {
        match self {
            BackdropScale::Full => 1.0,
            BackdropScale::Half => 0.5,
            BackdropScale::Quarter => 0.25,
        }
    }

    pub fn from_factor(factor: f32) -> Option<Self> {
        [Self::Full, Self::Half, Self::Quarter]
            .into_iter()
            .find(|scale| scale.factor() == factor)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct ChromeEffect {
    pub name: SharedString,
    pub operator: SharedString,
    pub params: Vec<f32>,
    pub backdrop: Option<BackdropScale>,
    pub captured: Option<u64>,
    pub radii: Corners<Pixels>,
    pub edge: Pixels,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ChromeRefusal {
    pub effect: SharedString,
    pub over: SharedString,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Chrome {
    LayerStart(ChromeLayer),
    LayerEnd,
    Backdrop(BackdropScale, u64),
    Effect(ChromeEffect),
    Guard(SharedString),
}

impl Chrome {
    pub(super) fn fingerprint(&self, f: &mut dyn FnMut(f32)) {
        let corners = |r: &Corners<Pixels>, f: &mut dyn FnMut(f32)| {
            for v in [r.top_left, r.top_right, r.bottom_right, r.bottom_left] {
                f(v.0);
            }
        };
        let text = |s: &str, f: &mut dyn FnMut(f32)| {
            f(s.len() as f32);
            s.bytes().for_each(|b| f(f32::from(b)));
        };
        match self {
            Chrome::LayerStart(layer) => {
                f(1.);
                f(layer.opacity);
                corners(&layer.radii, f);
                f(layer.edge.0);
            }
            Chrome::LayerEnd => f(2.),
            Chrome::Backdrop(scale, _) => {
                f(3.);
                f(scale.factor());
            }
            Chrome::Effect(effect) => {
                f(4.);
                text(&effect.name, f);
                text(&effect.operator, f);
                f(effect.params.len() as f32);
                effect.params.iter().for_each(|v| f(*v));
                f(effect.backdrop.map_or(0., BackdropScale::factor));
                f(f32::from(u8::from(effect.captured.is_some())));
                corners(&effect.radii, f);
                f(effect.edge.0);
            }
            Chrome::Guard(name) => {
                f(5.);
                text(name, f);
            }
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChromeInput {
    Backdrop,
    Run(usize),
}

#[derive(Clone, Debug)]
pub struct ChromeGraph {
    pub label: String,
    pub wgsl: String,
}

#[derive(Clone, Debug)]
pub struct ChromeRun {
    pub graph: usize,
    pub inputs: Vec<u8>,
    pub textures: Vec<ChromeInput>,
}

type Plan = Arc<dyn Fn(&[f32]) -> Vec<ChromeRun> + Send + Sync>;

#[derive(Clone)]
pub struct ChromeOperator {
    pub graphs: Vec<ChromeGraph>,
    pub plan: Plan,
}

// fixed: the shipped chrome operators, which the app registers once
static OPERATORS: Mutex<Option<HashMap<String, Arc<ChromeOperator>>>> = Mutex::new(None);

pub fn register_operator(name: &str, operator: ChromeOperator) {
    if let Ok(mut operators) = OPERATORS.lock() {
        operators
            .get_or_insert_with(HashMap::new)
            .insert(name.to_string(), Arc::new(operator));
    }
}

pub(super) fn operator(name: &str) -> Option<Arc<ChromeOperator>> {
    OPERATORS.lock().ok()?.as_ref()?.get(name).cloned()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Planted {
    None = 0,
    StraightAlpha = 1,
}

static PLANTED: AtomicU8 = AtomicU8::new(0);

pub fn plant(planted: Planted) {
    PLANTED.store(planted as u8, Ordering::SeqCst);
}

pub(super) fn planted() -> Planted {
    match PLANTED.load(Ordering::SeqCst) {
        1 => Planted::StraightAlpha,
        _ => Planted::None,
    }
}

static MULTIPLIES_PER_ELEMENT: AtomicBool = AtomicBool::new(false);

pub fn plant_multiplies_per_element() {
    MULTIPLIES_PER_ELEMENT.store(true, Ordering::SeqCst);
}

pub(super) fn multiplies_per_element() -> bool {
    MULTIPLIES_PER_ELEMENT.load(Ordering::SeqCst)
}

static EFFECTS_LAST: AtomicBool = AtomicBool::new(false);

pub fn plant_effects_after_frame() {
    EFFECTS_LAST.store(true, Ordering::SeqCst);
}

pub(super) fn effects_last() -> bool {
    EFFECTS_LAST.load(Ordering::SeqCst)
}

static CAPTURES: AtomicU64 = AtomicU64::new(1);

pub(super) fn next_capture() -> u64 {
    CAPTURES.fetch_add(1, Ordering::Relaxed)
}
