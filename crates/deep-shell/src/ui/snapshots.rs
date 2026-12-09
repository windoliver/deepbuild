// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use super::element::ElementId;
use super::geometry::{Bounds, Pixels};
use super::window::Window;
use super::Role;

#[derive(Clone, Debug, PartialEq)]
pub struct ElementSnapshot {
    role: Option<Role>,
    path: Vec<ElementId>,
    value: Option<String>,
    bounds: Bounds<Pixels>,
    visible: bool,
    label: Option<String>,
    disabled: bool,
    checked: Option<bool>,
    row_index: Option<usize>,
}

impl ElementSnapshot {
    pub fn role(&self) -> Option<Role> {
        self.role
    }

    pub fn path(&self) -> &[ElementId] {
        &self.path
    }

    pub fn value(&self) -> Option<&str> {
        self.value.as_deref()
    }

    pub fn bounds(&self) -> Bounds<Pixels> {
        self.bounds
    }

    pub fn visible(&self) -> bool {
        self.visible
    }

    pub fn label(&self) -> Option<&str> {
        self.label.as_deref()
    }

    pub fn disabled(&self) -> Option<bool> {
        Some(self.disabled)
    }

    pub fn checked(&self) -> Option<bool> {
        self.checked
    }

    pub fn row_index(&self) -> Option<usize> {
        self.row_index
    }
}

pub fn snapshots(window: &Window) -> Vec<ElementSnapshot> {
    window
        .access_nodes()
        .iter()
        .filter_map(|node| {
            let path = node.path.as_ref()?.ids().to_vec();
            Some(ElementSnapshot {
                role: node.role,
                path,
                value: node.value.clone(),
                bounds: node.bounds,
                visible: node.visible,
                label: node.label.clone(),
                disabled: node.disabled,
                checked: matches!(node.role, Some(Role::CheckBox | Role::Switch))
                    .then_some(node.selected)
                    .flatten(),
                row_index: node.row_index,
            })
        })
        .collect()
}
