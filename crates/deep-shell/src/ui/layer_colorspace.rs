use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use super::scene::ImageFrame;

static UNTAGGED: AtomicBool = AtomicBool::new(false);
static READ_NEXT: AtomicBool = AtomicBool::new(false);
static READ: Mutex<Option<ImageFrame>> = Mutex::new(None);

pub fn plant_untagged() {
    UNTAGGED.store(true, Ordering::SeqCst);
}

pub fn untagged() -> bool {
    UNTAGGED.load(Ordering::SeqCst)
}

pub fn read_next_frame() {
    READ_NEXT.store(true, Ordering::SeqCst);
}

pub fn take_frame() -> Option<ImageFrame> {
    READ.lock().ok()?.take()
}

pub(super) fn reading() -> bool {
    READ_NEXT.swap(false, Ordering::SeqCst)
}

pub(super) fn keep(frame: ImageFrame) {
    if let Ok(mut read) = READ.lock() {
        *read = Some(frame);
    }
}
