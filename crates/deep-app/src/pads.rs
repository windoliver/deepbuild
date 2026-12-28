use std::ptr::NonNull;

use block2::RcBlock;
use deep_canvas_input::pads::{Reading, Row, STICKS, TRIGGERS};
use deep_shell::ui::*;
use futures::channel::mpsc::{unbounded, UnboundedSender};
use futures::StreamExt;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObjectProtocol, ProtocolObject};
use objc2::{class, msg_send};
use objc2_foundation::{NSArray, NSNotification, NSNotificationCenter, NSOperationQueue, NSString};
use serde_json::{json, Map, Value};

use crate::show::CanvasPanel;

type Controller = Retained<AnyObject>;
type Observer = Retained<ProtocolObject<dyn NSObjectProtocol>>;

#[link(name = "GameController", kind = "framework")]
extern "C" {
    static GCControllerDidConnectNotification: &'static NSString;
    static GCControllerDidDisconnectNotification: &'static NSString;
}

const BUTTONS: [&str; 12] = [
    "buttonA",
    "buttonB",
    "buttonX",
    "buttonY",
    "leftShoulder",
    "rightShoulder",
    "leftTrigger",
    "rightTrigger",
    "buttonOptions",
    "buttonMenu",
    "leftThumbstickButton",
    "rightThumbstickButton",
];
const DIRECTIONS: [&str; 3] = ["dpad", "leftThumbstick", "rightThumbstick"];

enum Heard {
    Came(Controller),
    Left(Controller),
    Moved(usize),
}

struct Pad {
    controller: Controller,
    row: Row,
    last: Map<String, Value>,
}

#[derive(Default)]
struct Pads(Vec<Option<Pad>>);

fn part(of: &AnyObject, name: &str) -> Option<Controller> {
    let key = NSString::from_str(name);
    unsafe { msg_send![of, valueForKey: &*key] }
}

fn value(of: &AnyObject) -> f64 {
    let value: f32 = unsafe { msg_send![of, value] };
    f64::from(value)
}

fn gamepad(controller: &AnyObject) -> Option<Controller> {
    unsafe { msg_send![controller, extendedGamepad] }
}

fn elements(controller: &AnyObject) -> Map<String, Value> {
    let Some(pad) = gamepad(controller) else {
        return Map::new();
    };
    let buttons = BUTTONS
        .iter()
        .filter_map(|name| Some((name.to_string(), json!(value(&*part(&pad, name)?)))));
    let directions = DIRECTIONS.iter().filter_map(|name| {
        let stick = part(&pad, name)?;
        let [x, y] = [part(&stick, "xAxis")?, part(&stick, "yAxis")?].map(|axis| value(&axis));
        Some((name.to_string(), json!([x, y])))
    });
    buttons.chain(directions).collect()
}

fn event(slot: usize, reading: &Reading) -> Value {
    match reading {
        Reading::Button { button, down } => {
            json!({"type": "pad", "slot": slot, "button": button, "value": u8::from(*down)})
        }
        Reading::Stick { stick, raw } => {
            json!({"type": "pad", "slot": slot, "stick": STICKS[*stick], "value": raw})
        }
        Reading::Trigger { trigger, raw } => {
            json!({"type": "pad", "slot": slot, "trigger": TRIGGERS[*trigger], "value": raw})
        }
    }
}

impl Pads {
    fn slot_of(&self, controller: &Controller) -> Option<usize> {
        let same = |pad: &Pad| Retained::as_ptr(&pad.controller) == Retained::as_ptr(controller);
        (self.0.iter()).position(|held| held.as_ref().is_some_and(same))
    }

    fn came(&mut self, controller: Controller) -> Option<usize> {
        if gamepad(&controller).is_none() || self.slot_of(&controller).is_some() {
            return None;
        }
        let free = self.0.iter().position(Option::is_none);
        let slot = free.unwrap_or_else(|| {
            self.0.push(None);
            self.0.len() - 1
        });
        self.0[slot] = Some(Pad {
            last: elements(&controller),
            controller,
            row: Row::default(),
        });
        Some(slot)
    }

    fn left(&mut self, controller: &Controller) -> Option<usize> {
        let slot = self.slot_of(controller)?;
        self.0[slot] = None;
        Some(slot)
    }

    fn moved(&mut self, slot: usize) -> Vec<Value> {
        let Some(pad) = self.0.get_mut(slot).and_then(Option::as_mut) else {
            return Vec::new();
        };
        let now = elements(&pad.controller);
        let changed = now
            .iter()
            .filter(|(name, value)| pad.last.get(*name) != Some(*value))
            .map(|(name, value)| (name.clone(), value.clone()))
            .collect();
        pad.last = now;
        let readings = pad.row.app(&changed);
        readings.iter().map(|r| event(slot, r)).collect()
    }

    fn heard(&mut self, heard: Heard, tell: &UnboundedSender<Heard>) -> Vec<Value> {
        let connected = |slot, on| json!({"type": "pad", "slot": slot, "connected": on});
        match heard {
            Heard::Came(controller) => match self.came(controller.clone()) {
                Some(slot) => {
                    watch(&controller, slot, tell.clone());
                    vec![connected(slot, true)]
                }
                None => Vec::new(),
            },
            Heard::Left(controller) => (self.left(&controller).into_iter())
                .map(|slot| connected(slot, false))
                .collect(),
            Heard::Moved(slot) => self.moved(slot),
        }
    }
}

fn watch(controller: &AnyObject, slot: usize, tell: UnboundedSender<Heard>) {
    let Some(pad) = gamepad(controller) else {
        return;
    };
    let moved = RcBlock::new(move |_: *mut AnyObject, _: *mut AnyObject| {
        let _ = tell.unbounded_send(Heard::Moved(slot));
    });
    unsafe { msg_send![&*pad, setValueChangedHandler: &*moved] }
}

fn observe(tell: &UnboundedSender<Heard>) -> [Observer; 2] {
    let names = unsafe {
        [
            GCControllerDidConnectNotification,
            GCControllerDidDisconnectNotification,
        ]
    };
    let kinds: [fn(Controller) -> Heard; 2] = [Heard::Came, Heard::Left];
    let mut both = names.into_iter().zip(kinds).map(|(name, kind)| {
        let tell = tell.clone();
        let block = RcBlock::new(move |note: NonNull<NSNotification>| {
            if let Some(controller) = unsafe { note.as_ref() }.object() {
                let _ = tell.unbounded_send(kind(controller));
            }
        });
        unsafe {
            NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
                Some(name),
                None,
                Some(&NSOperationQueue::mainQueue()),
                &block,
            )
        }
    });
    std::array::from_fn(|_| both.next().expect("two names"))
}

fn controllers() -> Retained<NSArray<AnyObject>> {
    unsafe { msg_send![class!(GCController), controllers] }
}

pub fn follow(panel: Entity<CanvasPanel>, cx: &mut App) {
    let (tell, mut heard) = unbounded();
    let observers = observe(&tell);
    for controller in controllers().iter() {
        let _ = tell.unbounded_send(Heard::Came(controller));
    }
    cx.spawn(async move |cx| {
        let _observers = observers;
        let mut pads = Pads::default();
        while let Some(next) = heard.next().await {
            let events = pads.heard(next, &tell);
            cx.update(|cx| {
                panel.update(cx, |panel, cx| {
                    events.into_iter().for_each(|event| panel.pad(event, cx))
                })
            });
        }
    })
    .detach();
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stand_in() -> Controller {
        unsafe { msg_send![class!(GCController), controllerWithExtendedGamepad] }
    }

    fn press(controller: &AnyObject, name: &str, value: f32) {
        let button = part(&gamepad(controller).unwrap(), name).unwrap();
        unsafe { msg_send![&*button, setValue: value] }
    }

    fn tilt(controller: &AnyObject, name: &str, [x, y]: [f32; 2]) {
        let stick = part(&gamepad(controller).unwrap(), name).unwrap();
        unsafe { msg_send![&*stick, setValueForXAxis: x, yAxis: y] }
    }

    #[std::prelude::v1::test]
    fn two_controllers_each_send_their_own_slots_events_and_a_returning_one_takes_its_slot_back() {
        let (tell, _heard) = unbounded();
        let mut pads = Pads::default();
        let [first, second] = [stand_in(), stand_in()];
        let came = |pads: &mut Pads, c: &Controller| pads.heard(Heard::Came(c.clone()), &tell);
        let connected =
            |slot: usize, on: bool| json!({"type": "pad", "slot": slot, "connected": on});
        assert_eq!(came(&mut pads, &first), [connected(0, true)]);
        assert_eq!(came(&mut pads, &second), [connected(1, true)]);
        assert!(came(&mut pads, &second).is_empty());

        press(&second, "buttonA", 1.0);
        tilt(&second, "leftThumbstick", [0.5, -0.25]);
        assert!(pads.heard(Heard::Moved(0), &tell).is_empty());
        assert_eq!(
            pads.heard(Heard::Moved(1), &tell),
            [
                json!({"type": "pad", "slot": 1, "button": "south", "value": 1}),
                json!({"type": "pad", "slot": 1, "stick": "left", "value": [0.5, -0.25]}),
            ]
        );
        assert!(pads.heard(Heard::Moved(1), &tell).is_empty());

        assert_eq!(pads.heard(Heard::Left(first), &tell), [connected(0, false)]);
        assert_eq!(came(&mut pads, &stand_in()), [connected(0, true)]);
        press(&second, "buttonA", 0.0);
        assert_eq!(
            pads.heard(Heard::Moved(1), &tell),
            [json!({"type": "pad", "slot": 1, "button": "south", "value": 0})]
        );
    }
}
