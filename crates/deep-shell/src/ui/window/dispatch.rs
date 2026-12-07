use std::any::{Any, TypeId};
use std::rc::Rc;

use super::super::app::App;
use super::super::events::{
    ClickEvent, DispatchPhase, KeyDownEvent, KeyUpEvent, ModifiersChangedEvent, MouseButton,
    MouseClickEvent, MouseDownEvent, MouseMoveEvent, MouseUpEvent, PlatformInput,
};
use super::super::geometry::{Pixels, Point};
use super::super::keys::{Action, KeyContext, Keystroke, Matched, Modifiers};
use super::super::requests::{intercept, KeystrokeEvent};
use super::{ClickProbe, DispatchNode, FocusId, Window};

impl Window {
    pub fn on_mouse_event<E: 'static>(
        &mut self,
        handler: impl Fn(&E, DispatchPhase, &mut Window, &mut App) + 'static,
    ) {
        self.next
            .mouse
            .push(Rc::new(move |event, phase, window, cx| {
                if let Some(event) = event.downcast_ref::<E>() {
                    handler(event, phase, window, cx);
                }
            }));
    }

    pub fn with_dispatch_node<R>(
        &mut self,
        context: Option<KeyContext>,
        focus: Option<FocusId>,
        f: impl FnOnce(&mut Window) -> R,
    ) -> R {
        let parent = self.dispatch_stack.last().copied();
        let index = self.next.dispatch.len();
        self.next.dispatch.push(DispatchNode {
            parent,
            context,
            focus,
            ..DispatchNode::default()
        });
        self.dispatch_stack.push(index);
        let out = f(self);
        self.dispatch_stack.pop();
        out
    }

    pub(crate) fn set_tab_stop(&mut self, index: isize) {
        if let Some(&node) = self.dispatch_stack.last() {
            self.next.dispatch[node].tab = Some(index);
        }
    }

    pub fn on_key_event<E: 'static>(
        &mut self,
        handler: impl Fn(&E, DispatchPhase, &mut Window, &mut App) + 'static,
    ) {
        let Some(&node) = self.dispatch_stack.last() else {
            return;
        };
        self.next.dispatch[node]
            .key_listeners
            .push(Rc::new(move |event, phase, window, cx| {
                if let Some(event) = event.downcast_ref::<E>() {
                    handler(event, phase, window, cx);
                }
            }));
    }

    pub fn on_action(
        &mut self,
        kind: TypeId,
        handler: impl Fn(&dyn Any, DispatchPhase, &mut Window, &mut App) + 'static,
    ) {
        let Some(&node) = self.dispatch_stack.last() else {
            return;
        };
        self.next.dispatch[node]
            .action_listeners
            .push((kind, Rc::new(handler)));
    }

    pub(super) fn node_of(&self, focus: FocusId) -> Option<usize> {
        self.rendered
            .dispatch
            .iter()
            .rposition(|n| n.focus == Some(focus))
    }

    pub(super) fn path_from(&self, node: Option<usize>) -> Vec<usize> {
        let mut path = Vec::new();
        let mut at = node;
        while let Some(n) = at {
            path.push(n);
            at = self.rendered.dispatch[n].parent;
        }
        path.reverse();
        path
    }

    fn dispatch_path(&self) -> Vec<usize> {
        let focused = self.focus.and_then(|f| self.node_of(f));
        if focused.is_some() {
            return self.path_from(focused);
        }
        if self.rendered.dispatch.is_empty() {
            Vec::new()
        } else {
            vec![0]
        }
    }

    pub fn context_stack(&self) -> Vec<KeyContext> {
        self.dispatch_path()
            .into_iter()
            .filter_map(|n| self.rendered.dispatch[n].context.clone())
            .collect()
    }

    pub fn prevent_default(&mut self) {
        self.default_prevented = true;
    }

    pub fn default_prevented(&self) -> bool {
        self.default_prevented
    }

    pub fn dispatch_event(&mut self, event: PlatformInput, cx: &mut App) -> bool {
        self.default_prevented = false;
        cx.propagate = true;
        if let Some(position) = event.mouse_position() {
            self.mouse_position = position;
        }
        match &event {
            PlatformInput::MouseDown(e) => {
                self.modifiers = e.modifiers;
                self.pressed = Some(e.button);
            }
            PlatformInput::MouseUp(e) => {
                self.modifiers = e.modifiers;
                self.pressed = None;
            }
            PlatformInput::MouseMove(e) => {
                self.modifiers = e.modifiers;
                self.pointer_inside = true;
            }
            PlatformInput::MouseExited(_) => self.pointer_inside = false,
            PlatformInput::ScrollWheel(e) => self.modifiers = e.modifiers,
            PlatformInput::ModifiersChanged(e) => {
                self.modifiers = e.modifiers;
                self.capslock = e.capslock;
            }
            PlatformInput::KeyDown(e) => self.modifiers = e.keystroke.modifiers,
            _ => {}
        }
        if event.mouse_position().is_some() {
            self.update_hit_test();
        }
        match &event {
            PlatformInput::KeyDown(e) => self.dispatch_key_down(e, cx),
            PlatformInput::KeyUp(e) => self.dispatch_key(e, cx),
            PlatformInput::ModifiersChanged(e) => self.dispatch_key(e, cx),
            _ => {
                if let PlatformInput::MouseDown(down) = &event {
                    self.mouse_down = Some(down.clone());
                }
                if let Some(e) = event.mouse_event() {
                    self.dispatch_mouse(e, cx);
                }
                if let PlatformInput::MouseUp(up) = &event {
                    self.finish_click(up, cx);
                }
            }
        }
        if self.has_changes() || cx.notified.get(&self.id).is_some_and(|n| !n.is_empty()) {
            self.input_rate.record(std::time::Instant::now());
        }
        !cx.propagate || self.default_prevented
    }

    fn dispatch_mouse(&mut self, event: &dyn Any, cx: &mut App) {
        let listeners = self.rendered.mouse.clone();
        for l in &listeners {
            l(event, DispatchPhase::Capture, self, cx);
            if !cx.propagate {
                return;
            }
        }
        for l in listeners.iter().rev() {
            l(event, DispatchPhase::Bubble, self, cx);
            if !cx.propagate {
                return;
            }
        }
    }

    fn finish_click(&mut self, up: &MouseUpEvent, cx: &mut App) {
        let Some(down) = self.mouse_down.take() else {
            return;
        };
        if !cx.propagate {
            return;
        }
        let click = ClickEvent::Mouse(MouseClickEvent {
            down,
            up: up.clone(),
        });
        self.pending_click = Some(click);
        let event = ClickProbe;
        self.dispatch_mouse(&event, cx);
        self.pending_click = None;
    }

    pub(crate) fn pending_click(&self) -> Option<&ClickEvent> {
        self.pending_click.as_ref()
    }

    fn dispatch_key(&mut self, event: &dyn Any, cx: &mut App) {
        let path = self.dispatch_path();
        for &n in &path {
            for l in self.rendered.dispatch[n].key_listeners.clone() {
                l(event, DispatchPhase::Capture, self, cx);
                if !cx.propagate {
                    return;
                }
            }
        }
        for &n in path.iter().rev() {
            for l in self.rendered.dispatch[n].key_listeners.clone() {
                l(event, DispatchPhase::Bubble, self, cx);
                if !cx.propagate {
                    return;
                }
            }
        }
    }

    fn dispatch_key_down(&mut self, event: &KeyDownEvent, cx: &mut App) {
        let stack = self.context_stack();
        cx.propagate = true;
        intercept(
            &KeystrokeEvent {
                keystroke: event.keystroke.clone(),
                context_stack: stack.clone(),
            },
            self,
            cx,
        );
        if !cx.propagate {
            return;
        }
        let mut typed = self.pending_keys.clone();
        typed.push(event.keystroke.clone());
        let matched = cx.keymap.borrow().match_keystrokes(&typed, &stack);
        match matched {
            Matched::Pending => {
                self.pending_keys = typed;
                return;
            }
            Matched::Action(action) => {
                self.pending_keys.clear();
                if self.dispatch_action_on_path(action.as_ref(), cx) {
                    return;
                }
                cx.propagate = true;
            }
            Matched::Unbound => self.pending_keys.clear(),
        }
        self.dispatch_key(event, cx);
        let m = &event.keystroke.modifiers;
        let plain = !(m.platform || m.control || m.alt || m.function);
        if cx.propagate && plain && event.keystroke.key == "tab" {
            self.focus_step(!m.shift, cx);
        }
    }

    pub fn dispatch_action(&mut self, action: Box<dyn Action>, cx: &mut App) {
        cx.propagate = true;
        self.dispatch_action_on_path(action.as_ref(), cx);
    }

    fn dispatch_action_on_path(&mut self, action: &dyn Action, cx: &mut App) -> bool {
        let kind = action.as_any().type_id();
        let path = self.dispatch_path();
        let any = action.as_any();
        for &n in &path {
            for (k, l) in self.rendered.dispatch[n].action_listeners.clone() {
                if k == kind {
                    l(any, DispatchPhase::Capture, self, cx);
                    if !cx.propagate {
                        return true;
                    }
                }
            }
        }
        for &n in path.iter().rev() {
            for (k, l) in self.rendered.dispatch[n].action_listeners.clone() {
                if k == kind {
                    cx.propagate = false;
                    l(any, DispatchPhase::Bubble, self, cx);
                    if !cx.propagate {
                        return true;
                    }
                }
            }
        }
        cx.dispatch_global_action(action)
    }

    pub fn is_action_available(&self, action: &dyn Action, cx: &App) -> bool {
        let kind = action.as_any().type_id();
        self.dispatch_path().into_iter().any(|n| {
            self.rendered.dispatch[n]
                .action_listeners
                .iter()
                .any(|(k, _)| *k == kind)
        }) || cx.global_actions.contains_key(&kind)
    }

    pub fn simulate_mouse_move(&mut self, position: Point<Pixels>, cx: &mut App) {
        self.dispatch_event(
            MouseMoveEvent {
                position,
                pressed_button: self.pressed,
                modifiers: self.modifiers,
            }
            .into(),
            cx,
        );
    }

    pub fn simulate_click(&mut self, position: Point<Pixels>, modifiers: Modifiers, cx: &mut App) {
        self.dispatch_event(
            MouseDownEvent {
                button: MouseButton::Left,
                position,
                modifiers,
                click_count: 1,
                first_mouse: false,
            }
            .into(),
            cx,
        );
        self.dispatch_event(
            MouseUpEvent {
                button: MouseButton::Left,
                position,
                modifiers,
                click_count: 1,
            }
            .into(),
            cx,
        );
    }

    pub fn simulate_keystrokes(&mut self, keystrokes: &str, cx: &mut App) {
        for key in keystrokes.split_whitespace() {
            let keystroke = Keystroke::parse(key).expect("a keystroke parses");
            self.dispatch_event(
                KeyDownEvent {
                    keystroke: keystroke.clone(),
                    is_held: false,
                    prefer_character_input: false,
                }
                .into(),
                cx,
            );
            self.dispatch_event(KeyUpEvent { keystroke }.into(), cx);
        }
    }

    pub fn simulate_modifiers(&mut self, modifiers: Modifiers, cx: &mut App) {
        let capslock = self.capslock;
        self.dispatch_event(
            ModifiersChangedEvent {
                modifiers,
                capslock,
            }
            .into(),
            cx,
        );
    }
}
