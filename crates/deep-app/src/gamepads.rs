use deep_canvas_input::pads::{Reading, Row};
use serde_json::{Map, Value};

#[derive(Default)]
pub(crate) struct Pads {
    rows: Vec<Row>,
}

impl Pads {
    pub(crate) fn pressed(&mut self) -> Vec<&'static str> {
        let held = connected();
        self.rows.resize_with(held.len(), Row::default);
        let pads = self.rows.iter_mut().zip(&held);
        pads.flat_map(|(row, elements)| presses(row, elements))
            .collect()
    }
}

pub(crate) fn presses(row: &mut Row, elements: &Map<String, Value>) -> Vec<&'static str> {
    let readings = row.app(elements).into_iter();
    readings
        .filter_map(|reading| match reading {
            Reading::Button { button, down: true } => Some(button),
            _ => None,
        })
        .collect()
}

#[cfg(not(target_os = "macos"))]
fn connected() -> Vec<Map<String, Value>> {
    Vec::new()
}

#[cfg(target_os = "macos")]
fn connected() -> Vec<Map<String, Value>> {
    use deep_canvas_input::pads::APP_BUTTONS;
    use objc2::msg_send;
    use objc2::rc::{autoreleasepool, Retained};
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2_foundation::{NSArray, NSNumber, NSString};
    use std::sync::OnceLock;

    static CONTROLLERS: OnceLock<Option<&'static AnyClass>> = OnceLock::new();
    let class = CONTROLLERS.get_or_init(|| {
        // copy-exception: a system library's path, never drawn
        let framework = c"/System/Library/Frameworks/GameController.framework/GameController";
        unsafe { libc::dlopen(framework.as_ptr(), libc::RTLD_LAZY) };
        AnyClass::get(c"GCController")
    });
    let Some(class) = class else {
        return Vec::new();
    };
    autoreleasepool(|_| {
        let controllers: Retained<NSArray<AnyObject>> = unsafe { msg_send![*class, controllers] };
        let pads = controllers.iter().filter_map(|controller| {
            let pad: Option<Retained<AnyObject>> =
                unsafe { msg_send![&controller, extendedGamepad] };
            pad
        });
        pads.map(|pad| {
            let value = |path: &str| -> f64 {
                let path = NSString::from_str(path);
                let number: Option<Retained<NSNumber>> =
                    unsafe { msg_send![&pad, valueForKeyPath: &*path] };
                number.map_or(0.0, |n| n.as_f64())
            };
            let buttons = APP_BUTTONS
                .iter()
                .map(|(name, _)| (name.to_string(), value(&format!("{name}.value")).into()));
            let dpad = ["dpad.xAxis.value", "dpad.yAxis.value"].map(value);
            let tilt = ("dpad".to_string(), dpad.to_vec().into());
            buttons.chain([tilt]).collect()
        })
        .collect()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn held(elements: Value) -> Map<String, Value> {
        elements.as_object().cloned().unwrap_or_default()
    }

    #[test]
    fn a_held_button_is_one_press_until_it_is_let_go() {
        let mut row = Row::default();
        let down = held(json!({"buttonA": 1.0, "dpad": [0.0, -1.0]}));
        let up = held(json!({"buttonA": 0.0, "dpad": [0.0, 0.0]}));
        assert_eq!(presses(&mut row, &down), ["south", "down"]);
        assert!(presses(&mut row, &down).is_empty());
        assert!(presses(&mut row, &up).is_empty());
        assert_eq!(presses(&mut row, &down), ["south", "down"]);
    }
}
