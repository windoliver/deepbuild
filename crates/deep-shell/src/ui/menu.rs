// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use super::app::App;
use super::element::SharedString;
use super::keys::Action;

pub struct Menu {
    pub name: SharedString,
    pub items: Vec<MenuItem>,
    pub disabled: bool,
}

impl Menu {
    pub fn new(name: impl Into<SharedString>) -> Menu {
        Menu {
            name: name.into(),
            items: Vec::new(),
            disabled: false,
        }
    }

    pub fn items(mut self, items: impl IntoIterator<Item = MenuItem>) -> Menu {
        self.items = items.into_iter().collect();
        self
    }

    pub fn disabled(mut self, disabled: bool) -> Menu {
        self.disabled = disabled;
        self
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OsAction {
    Cut,
    Copy,
    Paste,
    SelectAll,
    Undo,
    Redo,
}

pub enum MenuItem {
    Separator,
    Submenu(Menu),
    Action {
        name: SharedString,
        action: Box<dyn Action>,
        os_action: Option<OsAction>,
        checked: bool,
        disabled: bool,
    },
}

impl MenuItem {
    pub fn separator() -> MenuItem {
        MenuItem::Separator
    }

    pub fn submenu(menu: Menu) -> MenuItem {
        MenuItem::Submenu(menu)
    }

    pub fn action(name: impl Into<SharedString>, action: impl Action) -> MenuItem {
        MenuItem::Action {
            name: name.into(),
            action: Box::new(action),
            os_action: None,
            checked: false,
            disabled: false,
        }
    }

    pub fn os_action(
        name: impl Into<SharedString>,
        action: impl Action,
        os_action: OsAction,
    ) -> MenuItem {
        MenuItem::Action {
            name: name.into(),
            action: Box::new(action),
            os_action: Some(os_action),
            checked: false,
            disabled: false,
        }
    }

    pub fn checked(mut self, on: bool) -> MenuItem {
        if let MenuItem::Action { checked, .. } = &mut self {
            *checked = on;
        }
        self
    }

    pub fn disabled(mut self, off: bool) -> MenuItem {
        if let MenuItem::Action { disabled, .. } = &mut self {
            *disabled = off;
        }
        self
    }
}

pub struct OwnedMenu {
    pub name: SharedString,
    pub items: Vec<OwnedMenuItem>,
    pub disabled: bool,
}

pub enum OwnedMenuItem {
    Separator,
    Submenu(OwnedMenu),
    Action {
        name: String,
        action: Box<dyn Action>,
        os_action: Option<OsAction>,
        checked: bool,
        disabled: bool,
    },
}

impl Menu {
    pub fn owned(&self) -> OwnedMenu {
        OwnedMenu {
            name: self.name.clone(),
            items: self.items.iter().map(MenuItem::owned).collect(),
            disabled: self.disabled,
        }
    }
}

impl MenuItem {
    fn owned(&self) -> OwnedMenuItem {
        match self {
            MenuItem::Separator => OwnedMenuItem::Separator,
            MenuItem::Submenu(menu) => OwnedMenuItem::Submenu(menu.owned()),
            MenuItem::Action {
                name,
                action,
                os_action,
                checked,
                disabled,
            } => OwnedMenuItem::Action {
                name: name.to_string(),
                action: action.boxed_clone(),
                os_action: *os_action,
                checked: *checked,
                disabled: *disabled,
            },
        }
    }
}

impl App {
    pub fn set_menus(&mut self, menus: impl IntoIterator<Item = Menu>) {
        self.menus = Some(menus.into_iter().collect());
        self.wake();
    }

    pub fn get_menus(&self) -> Option<Vec<OwnedMenu>> {
        self.menus
            .as_ref()
            .map(|menus| menus.iter().map(Menu::owned).collect())
    }
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn menu_keystroke(
    keymap: &super::keys::Keymap,
    action: &dyn Action,
) -> Option<super::keys::Keystroke> {
    let single: Vec<_> = keymap
        .bindings_for_action(action)
        .filter(|b| b.keystrokes().len() == 1)
        .collect();
    single
        .iter()
        .find(|b| b.predicate().is_none())
        .or(single.first())
        .map(|b| b.keystrokes()[0].clone())
}

#[cfg(target_os = "macos")]
pub(crate) mod mac {
    use std::sync::OnceLock;

    use objc2::rc::Retained;
    use objc2::runtime::NSObject;
    use objc2::{define_class, msg_send, sel, AllocAnyThread, MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::{NSApplication, NSEventModifierFlags, NSMenu, NSMenuItem};
    use objc2_foundation::NSString;

    use super::{menu_keystroke, Menu, MenuItem};
    use crate::ui::keys::{Action, Keymap, Keystroke};

    type Chosen = Box<dyn Fn(usize) + Send + Sync>;

    static CHOSEN: OnceLock<Chosen> = OnceLock::new();

    define_class!(
        #[unsafe(super(NSObject))]
        #[name = "DeepShellMenuTarget"]
        struct MenuTarget;

        impl MenuTarget {
            #[unsafe(method(choose:))]
            fn choose(&self, item: &NSMenuItem) {
                if let Some(chosen) = CHOSEN.get() {
                    chosen(item.tag() as usize);
                }
            }
        }
    );

    impl MenuTarget {
        fn new() -> Retained<MenuTarget> {
            let this = MenuTarget::alloc().set_ivars(());
            unsafe { msg_send![super(this), init] }
        }
    }

    thread_local! {
        static TARGET: Retained<MenuTarget> = MenuTarget::new();
    }

    pub(crate) fn on_choose(chosen: impl Fn(usize) + Send + Sync + 'static) {
        let _ = CHOSEN.set(Box::new(chosen));
    }

    fn key_equivalent(keystroke: &Keystroke) -> (String, NSEventModifierFlags) {
        let key = match keystroke.key.as_str() {
            "enter" => "\r".to_string(),
            "escape" => "\u{1b}".to_string(),
            "backspace" => "\u{8}".to_string(),
            "delete" => "\u{7f}".to_string(),
            "tab" => "\t".to_string(),
            "space" => " ".to_string(),
            "up" => "\u{f700}".to_string(),
            "down" => "\u{f701}".to_string(),
            "left" => "\u{f702}".to_string(),
            "right" => "\u{f703}".to_string(),
            other => other.to_string(),
        };
        let m = &keystroke.modifiers;
        let mut flags = NSEventModifierFlags::empty();
        for (on, flag) in [
            (m.platform, NSEventModifierFlags::Command),
            (m.shift, NSEventModifierFlags::Shift),
            (m.alt, NSEventModifierFlags::Option),
            (m.control, NSEventModifierFlags::Control),
            (m.function, NSEventModifierFlags::Function),
        ] {
            if on {
                flags |= flag;
            }
        }
        (key, flags)
    }

    fn fill(
        menu: &NSMenu,
        items: &[MenuItem],
        keymap: &Keymap,
        actions: &mut Vec<Box<dyn Action>>,
        mtm: MainThreadMarker,
    ) {
        for item in items {
            match item {
                MenuItem::Separator => menu.addItem(&NSMenuItem::separatorItem(mtm)),
                MenuItem::Submenu(sub) => menu.addItem(&submenu(sub, keymap, actions, mtm)),
                MenuItem::Action {
                    name,
                    action,
                    checked,
                    disabled,
                    ..
                } => {
                    let (key, flags) = menu_keystroke(keymap, action.as_ref())
                        .map(|k| key_equivalent(&k))
                        .unwrap_or_else(|| (String::new(), NSEventModifierFlags::empty()));
                    let native = unsafe {
                        NSMenuItem::initWithTitle_action_keyEquivalent(
                            NSMenuItem::alloc(mtm),
                            &NSString::from_str(name),
                            Some(sel!(choose:)),
                            &NSString::from_str(&key),
                        )
                    };
                    native.setKeyEquivalentModifierMask(flags);
                    TARGET.with(|target| unsafe { native.setTarget(Some(target)) });
                    native.setTag(actions.len() as isize);
                    native.setEnabled(!disabled);
                    native.setState(isize::from(*checked));
                    actions.push(action.boxed_clone());
                    menu.addItem(&native);
                }
            }
        }
    }

    fn submenu(
        menu: &Menu,
        keymap: &Keymap,
        actions: &mut Vec<Box<dyn Action>>,
        mtm: MainThreadMarker,
    ) -> Retained<NSMenuItem> {
        let title = NSString::from_str(&menu.name);
        let item = NSMenuItem::new(mtm);
        item.setTitle(&title);
        let sub = NSMenu::initWithTitle(NSMenu::alloc(mtm), &title);
        sub.setAutoenablesItems(false);
        fill(&sub, &menu.items, keymap, actions, mtm);
        item.setSubmenu(Some(&sub));
        item.setEnabled(!menu.disabled);
        item
    }

    pub(crate) fn install(menus: &[Menu], keymap: &Keymap) -> Vec<Box<dyn Action>> {
        let Some(mtm) = MainThreadMarker::new() else {
            return Vec::new();
        };
        let mut actions = Vec::new();
        let bar = NSMenu::new(mtm);
        for menu in menus {
            bar.addItem(&submenu(menu, keymap, &mut actions, mtm));
        }
        NSApplication::sharedApplication(mtm).setMainMenu(Some(&bar));
        actions
    }
}

#[cfg(test)]
mod tests {
    use super::menu_keystroke;
    use crate::ui::keys::{KeyBinding, Keymap, Keystroke};

    crate::actions!(menu_test, [Save, Close]);

    #[test]
    fn a_menu_item_shows_its_one_stroke_binding_and_prefers_one_without_a_context() {
        let mut keymap = Keymap::default();
        keymap.add_bindings([
            KeyBinding::new("cmd-k cmd-s", Save, None),
            KeyBinding::new("cmd-alt-s", Save, Some("Editor")),
            KeyBinding::new("cmd-s", Save, None),
        ]);
        assert_eq!(
            menu_keystroke(&keymap, &Save),
            Some(Keystroke::parse("cmd-s").expect("a keystroke"))
        );

        keymap.add_bindings([KeyBinding::new("cmd-w", Close, Some("Pane"))]);
        assert_eq!(
            menu_keystroke(&keymap, &Close),
            Some(Keystroke::parse("cmd-w").expect("a keystroke"))
        );
    }
}
