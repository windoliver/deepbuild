use std::collections::VecDeque;

use serde_json::Value;

#[derive(Clone, Debug, Default)]
pub struct Tail(pub(super) VecDeque<Value>);

impl Tail {
    pub fn iter(&self) -> std::collections::vec_deque::Iter<'_, Value> {
        #[cfg(feature = "fixtures")]
        EVENTS_SCANNED.with(|scanned| scanned.set(scanned.get() + 1));
        self.0.iter()
    }
}

impl std::ops::Deref for Tail {
    type Target = VecDeque<Value>;

    fn deref(&self) -> &VecDeque<Value> {
        &self.0
    }
}

#[cfg(feature = "fixtures")]
thread_local! {
    static EVENTS_SCANNED: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}

#[cfg(feature = "fixtures")]
pub fn take_events_scanned() -> u64 {
    EVENTS_SCANNED.with(|scanned| scanned.replace(0))
}
