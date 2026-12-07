use objc2::runtime::AnyObject;
use objc2_app_kit::{NSEvent, NSEventPhase};

use super::events::TouchPhase;

pub fn phase(native_event: &AnyObject) -> Option<TouchPhase> {
    let event = native_event.downcast_ref::<NSEvent>()?;
    let p = event.momentumPhase();
    let has = |phase: NSEventPhase| p.0 & phase.0 != 0;
    if has(NSEventPhase::Began) {
        Some(TouchPhase::Started)
    } else if has(NSEventPhase::Changed) || has(NSEventPhase::Stationary) {
        Some(TouchPhase::Moved)
    } else if has(NSEventPhase::Ended) || has(NSEventPhase::Cancelled) {
        Some(TouchPhase::Ended)
    } else {
        None
    }
}
