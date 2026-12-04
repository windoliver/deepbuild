use std::sync::Arc;

use gpui_kit::base::dock::{
    DockArea, PanelBuildContext, PanelInfo, PanelRegistry, PanelState, PanelView,
};
use gpui_kit::{prelude::FluentBuilder as _, *};

use super::{Kind, Layout, Shipped, Slot};

pub struct Regions {
    list: Option<Arc<dyn PanelView>>,
    pages: Vec<Arc<dyn PanelView>>,
    shown: usize,
    active: Option<Arc<dyn PanelView>>,
    list_width: Option<Pixels>,
}

pub(crate) fn build(name: &str, window: &mut Window, cx: &mut App) -> Option<Arc<dyn PanelView>> {
    cx.try_global::<PanelRegistry>()?;
    let state = PanelState::new(name);
    let info = PanelInfo::panel(serde_json::Value::Null);
    let context = PanelBuildContext::new(WeakEntity::<DockArea>::new_invalid(), &state, &info);
    PanelRegistry::build_panel(name, context, window, cx)
}

impl Regions {
    pub fn new(layout: &Layout, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let list = build(&layout.sidebar, window, cx);
        let mut pages = Vec::new();
        let mut shown = 0;
        for (at, name) in layout.center.iter().enumerate() {
            if let Some(page) = build(name, window, cx) {
                if at == layout.active {
                    shown = pages.len();
                }
                pages.push(page);
            }
        }
        Self {
            list,
            pages,
            shown,
            active: None,
            list_width: None,
        }
    }

    pub fn list(&self) -> Option<&Arc<dyn PanelView>> {
        self.list.as_ref()
    }

    pub fn pages(&self) -> &[Arc<dyn PanelView>] {
        &self.pages
    }

    pub fn list_width(&self) -> Option<Pixels> {
        self.list_width
    }

    pub(crate) fn set_list_width(&mut self, width: Option<Pixels>, cx: &mut Context<Self>) {
        if self.list_width != width {
            self.list_width = width;
            cx.notify();
        }
    }

    pub(crate) fn page_named(&self, name: &str, cx: &App) -> Option<Arc<dyn PanelView>> {
        self.pages
            .iter()
            .find(|page| page.panel_name(cx) == name)
            .cloned()
    }

    fn show_at(&mut self, at: usize, cx: &mut Context<Self>) {
        if self.shown != at {
            self.shown = at;
            cx.notify();
        }
    }

    pub(crate) fn show_named(&mut self, name: &str, cx: &mut Context<Self>) -> bool {
        match self.pages.iter().position(|page| page.panel_name(cx) == name) {
            Some(at) => {
                self.show_at(at, cx);
                true
            }
            None => false,
        }
    }

    pub(crate) fn add(&mut self, page: Arc<dyn PanelView>, cx: &mut Context<Self>) {
        self.pages.push(page);
        self.show_at(self.pages.len() - 1, cx);
    }

    pub(crate) fn show_kind(&mut self, kind: Kind, cx: &mut Context<Self>) {
        if !self.show_named(kind.name(), cx) {
            let page = cx.new(|cx| Shipped::new(kind, cx));
            self.add(Arc::new(page), cx);
        }
    }

    fn page_slot(&self) -> Option<(usize, Entity<Slot>)> {
        self.pages.iter().enumerate().find_map(|(at, page)| {
            page.as_any()
                .downcast_ref::<Entity<Slot>>()
                .map(|slot| (at, slot.clone()))
        })
    }

    pub(crate) fn fill_page(&mut self, view: AnyView, cx: &mut Context<Self>) {
        match self.page_slot() {
            Some((at, slot)) => {
                slot.update(cx, |slot, cx| slot.set(view, cx));
                self.show_at(at, cx);
            }
            None => {
                let slot = Slot::new(Some(view), true, cx);
                self.add(Arc::new(slot), cx);
            }
        }
    }

    pub(crate) fn is_page(&self, slot: &Entity<Slot>) -> bool {
        self.page_slot()
            .is_some_and(|(_, page)| page.entity_id() == slot.entity_id())
    }

    fn activate(
        &mut self,
        page: Option<Arc<dyn PanelView>>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let id = |page: &Option<Arc<dyn PanelView>>| page.as_ref().map(|page| page.panel_id(cx));
        if id(&page) == id(&self.active) {
            return;
        }
        let left = std::mem::replace(&mut self.active, page.clone());
        window.defer(cx, move |window, cx| {
            if let Some(left) = left {
                left.set_active(false, window, cx);
            }
            if let Some(page) = page {
                page.set_active(true, window, cx);
            }
        });
    }

    fn shown_page(&self, cx: &App) -> Option<Arc<dyn PanelView>> {
        match self.pages.get(self.shown) {
            Some(page) if page.visible(cx) => Some(page.clone()),
            _ => self.pages.iter().find(|page| page.visible(cx)).cloned(),
        }
    }
}

impl Render for Regions {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let list = self.list.clone().zip(self.list_width);
        let page = self.shown_page(cx);
        self.activate(page.clone(), window, cx);
        div()
            .size_full()
            .flex()
            .flex_row()
            .overflow_hidden()
            .when_some(list, |row, (list, width)| {
                row.child(
                    div()
                        .flex_none()
                        .h_full()
                        .w(width)
                        .overflow_hidden()
                        .child(list.view()),
                )
            })
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .h_full()
                    .flex()
                    .flex_col()
                    .overflow_hidden()
                    .when(cfg!(feature = "plant-tab-strip"), |column| {
                        column.child(tab_strip(&self.pages, cx))
                    })
                    .child(
                        div()
                            .flex_1()
                            .min_h_0()
                            .w_full()
                            .children(page.map(|page| {
                                page.view()
                                    .cached(StyleRefinement::default().size_full())
                            })),
                    ),
            )
    }
}

fn tab_strip(pages: &[Arc<dyn PanelView>], cx: &App) -> impl IntoElement {
    super::observed("tabs")
        .role(Role::TabList)
        .flex()
        .flex_row()
        .children(pages.iter().map(|page| {
            let name = page.panel_name(cx);
            super::observed(ElementId::Name(format!("tab:{name}").into()))
                .role(Role::Tab)
                .aria_label(name)
                .child(name)
        }))
}
