// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;

use super::element::GlobalElementId;
use super::geometry::{Bounds, Pixels};

thread_local! {
    // cache: entries the elements painted since the last take while paints are noted, bytes an id and bounds each
    static PAINTED: RefCell<Option<Vec<Painted>>> = const { RefCell::new(None) };
}

#[derive(Clone, Debug)]
pub struct Painted {
    pub id: GlobalElementId,
    pub bounds: Bounds<Pixels>,
    pub opacity: f32,
}

pub fn note_paints(on: bool) {
    PAINTED.with(|painted| *painted.borrow_mut() = on.then(Vec::new));
}

pub fn take_painted() -> Vec<Painted> {
    PAINTED.with(|painted| {
        painted
            .borrow_mut()
            .as_mut()
            .map(std::mem::take)
            .unwrap_or_default()
    })
}

pub(crate) fn note(id: Option<&GlobalElementId>, bounds: Bounds<Pixels>, opacity: f32) {
    let Some(id) = id else { return };
    PAINTED.with(|painted| {
        if let Some(list) = painted.borrow_mut().as_mut() {
            list.push(Painted {
                id: id.clone(),
                bounds,
                opacity,
            });
        }
    });
}
