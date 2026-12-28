// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
use super::div::InteractiveElement;
use super::element::Element;

pub type ObservedElement<E> = E;

pub trait TestSupportExt: Element + InteractiveElement + Sized {
    fn test_support(self) -> ObservedElement<Self> {
        match Element::id(&self) {
            Some(id) => self.debug_selector(|| id.to_string()),
            None => self,
        }
    }
}

impl<E: Element + InteractiveElement> TestSupportExt for E {}
