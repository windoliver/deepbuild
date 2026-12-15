use std::sync::{Arc, Mutex};

use super::{Scene, Solid};

type Lists = Mutex<Vec<(String, Vec<Solid>)>>;

#[derive(Clone, Default)]
pub struct Spare(Option<Arc<Lists>>);

impl std::fmt::Debug for Spare {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Spare")
    }
}

impl PartialEq for Spare {
    fn eq(&self, _: &Spare) -> bool {
        true
    }
}

impl Spare {
    pub(crate) fn held() -> Spare {
        Spare(Some(Arc::default()))
    }

    pub(crate) fn is_held(&self) -> bool {
        self.0.is_some()
    }

    pub(crate) fn take(&self, layer: &str) -> Option<Vec<Solid>> {
        let mut lists = self.0.as_ref()?.lock().ok()?;
        let at = lists.iter().position(|(id, _)| id == layer)?;
        Some(lists.swap_remove(at).1)
    }
}

impl Drop for Scene {
    fn drop(&mut self) {
        let Some(lists) = self.spare.0.as_ref() else {
            return;
        };
        let Ok(mut lists) = lists.lock() else {
            return;
        };
        for l in self.layers.iter_mut().filter(|l| !l.fed.is_empty()) {
            lists.retain(|(id, _)| *id != l.id);
            if lists.len() < 8 {
                lists.push((std::mem::take(&mut l.id), std::mem::take(&mut l.solids)));
            }
        }
    }
}
