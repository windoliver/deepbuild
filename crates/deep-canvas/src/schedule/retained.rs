use std::any::Any;
use std::sync::{Arc, Mutex};

use serde_json::Value;

use super::{canonical, Hasher, Key, Typed, Val};

#[derive(Default)]
pub(super) struct Retained(Mutex<Option<Box<dyn Any + Send>>>);

impl Clone for Retained {
    fn clone(&self) -> Retained {
        Retained::default()
    }
}

impl std::fmt::Debug for Retained {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Retained")
    }
}

impl Retained {
    pub(super) fn with<T: Any + Send, R>(
        &self,
        make: impl FnOnce() -> T,
        f: impl FnOnce(&mut T) -> R,
    ) -> R {
        let mut held = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if !held.as_deref().is_some_and(|b| b.is::<T>()) {
            *held = Some(Box::new(make()));
        }
        let kept = held.as_deref_mut().and_then(|b| b.downcast_mut::<T>());
        f(kept.expect("made above"))
    }
}

type KeyedTag = (Key, Key, Option<String>);

#[derive(Default)]
pub(super) struct KeyedBytes(Mutex<Option<(KeyedTag, Vec<u8>)>>);

impl Clone for KeyedBytes {
    fn clone(&self) -> KeyedBytes {
        KeyedBytes::default()
    }
}

impl std::fmt::Debug for KeyedBytes {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("KeyedBytes")
    }
}

impl KeyedBytes {
    pub(super) fn hash(
        &self,
        h: &mut Hasher,
        (item, doc, planted): (Key, Key, Option<&str>),
        make: impl FnOnce() -> Value,
    ) {
        let mut held = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(((i, d, p), bytes)) = &*held {
            if *i == item && *d == doc && p.as_deref() == planted {
                h.bytes(bytes);
                return;
            }
        }
        let bytes = canonical(&make());
        h.bytes(&bytes);
        *held = Some(((item, doc, planted.map(str::to_string)), bytes));
    }
}

pub struct Reused<T>([Option<Arc<T>>; 2]);

impl<T> Default for Reused<T> {
    fn default() -> Reused<T> {
        Reused([None, None])
    }
}

impl<T: Typed> Reused<T> {
    pub fn put(&mut self, value: T) -> Val {
        match self.free() {
            Some(k) => self.edited(k, |old| *old = value),
            None => self.made(value),
        }
    }

    pub fn edit(&mut self, make: impl FnOnce() -> T, edit: impl FnOnce(&mut T)) -> Val {
        match self.free() {
            Some(k) => self.edited(k, edit),
            None => self.made(make()),
        }
    }

    fn free(&mut self) -> Option<usize> {
        (0..2).find(|&k| {
            self.0[k]
                .as_mut()
                .is_some_and(|a| Arc::get_mut(a).is_some())
        })
    }

    fn edited(&mut self, k: usize, edit: impl FnOnce(&mut T)) -> Val {
        let arc = self.0[k].as_mut().expect("free");
        edit(Arc::get_mut(arc).expect("free"));
        Val::Typed(arc.clone())
    }

    fn made(&mut self, value: T) -> Val {
        let k = (0..2).find(|&k| self.0[k].is_none()).unwrap_or(0);
        let arc = Arc::new(value);
        self.0[k] = Some(arc.clone());
        Val::Typed(arc)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn number(v: &Val) -> Option<f64> {
        v.as_typed::<f64>().map(|x| *x)
    }

    fn address(v: &Val) -> *const u8 {
        match v {
            Val::Typed(a) => Arc::as_ptr(a) as *const u8,
            _ => std::ptr::null(),
        }
    }

    #[test]
    fn a_value_still_read_keeps_what_it_was_written_with() {
        let mut reused = Reused::<f64>::default();
        let one = reused.put(1.0);
        let two = reused.put(2.0);
        let three = reused.edit(|| 3.0, |x| *x = 3.0);
        assert_eq!(
            (number(&one), number(&two), number(&three)),
            (Some(1.0), Some(2.0), Some(3.0))
        );
    }

    #[test]
    fn a_value_no_one_reads_is_written_again_in_place() {
        let mut reused = Reused::<f64>::default();
        let first = reused.put(1.0);
        let at = address(&first);
        drop(first);
        let second = reused.put(2.0);
        assert_eq!(address(&second), at);
        assert_eq!(number(&second), Some(2.0));
    }
}
