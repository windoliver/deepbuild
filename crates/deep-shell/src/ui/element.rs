// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::any::Any;
use std::borrow::Borrow;
use std::fmt;
use std::ops::Deref;
use std::sync::Arc;

use super::app::{App, Context, Entity, EntityId, WeakEntity};
use super::geometry::{Bounds, Pixels, Point, Size};
use super::layout::{AvailableSpace, LayoutId};
use super::style::Style;
use super::window::Window;

#[derive(Clone, Eq)]
pub enum SharedString {
    Static(&'static str),
    Owned(Arc<str>),
}

impl SharedString {
    pub const fn new_static(s: &'static str) -> SharedString {
        SharedString::Static(s)
    }

    pub fn new(s: impl Into<Arc<str>>) -> SharedString {
        SharedString::Owned(s.into())
    }

    pub fn as_str(&self) -> &str {
        self
    }
}

impl Default for SharedString {
    fn default() -> Self {
        SharedString::Static("")
    }
}

impl Deref for SharedString {
    type Target = str;
    fn deref(&self) -> &str {
        match self {
            SharedString::Static(s) => s,
            SharedString::Owned(s) => s,
        }
    }
}

impl AsRef<str> for SharedString {
    fn as_ref(&self) -> &str {
        self
    }
}

impl Borrow<str> for SharedString {
    fn borrow(&self) -> &str {
        self
    }
}

impl PartialEq for SharedString {
    fn eq(&self, o: &Self) -> bool {
        **self == **o
    }
}

impl PartialEq<str> for SharedString {
    fn eq(&self, o: &str) -> bool {
        &**self == o
    }
}

impl PartialEq<&str> for SharedString {
    fn eq(&self, o: &&str) -> bool {
        &**self == *o
    }
}

impl PartialOrd for SharedString {
    fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(o))
    }
}

impl Ord for SharedString {
    fn cmp(&self, o: &Self) -> std::cmp::Ordering {
        (**self).cmp(&**o)
    }
}

impl std::hash::Hash for SharedString {
    fn hash<H: std::hash::Hasher>(&self, h: &mut H) {
        (**self).hash(h)
    }
}

impl fmt::Debug for SharedString {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        fmt::Debug::fmt(&**self, f)
    }
}

impl fmt::Display for SharedString {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self)
    }
}

impl From<&'static str> for SharedString {
    fn from(s: &'static str) -> Self {
        SharedString::Static(s)
    }
}

impl From<String> for SharedString {
    fn from(s: String) -> Self {
        SharedString::Owned(s.into())
    }
}

impl From<&String> for SharedString {
    fn from(s: &String) -> Self {
        SharedString::Owned(s.as_str().into())
    }
}

impl From<Arc<str>> for SharedString {
    fn from(s: Arc<str>) -> Self {
        SharedString::Owned(s)
    }
}

impl From<std::borrow::Cow<'static, str>> for SharedString {
    fn from(s: std::borrow::Cow<'static, str>) -> Self {
        match s {
            std::borrow::Cow::Borrowed(s) => SharedString::Static(s),
            std::borrow::Cow::Owned(s) => s.into(),
        }
    }
}

impl From<SharedString> for String {
    fn from(s: SharedString) -> String {
        s.to_string()
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum ElementId {
    View(EntityId),
    Integer(u64),
    Name(SharedString),
    NamedInteger(SharedString, u64),
    Focus(u64),
}

impl fmt::Display for ElementId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ElementId::View(id) => write!(f, "view-{id}"),
            ElementId::Integer(i) => write!(f, "{i}"),
            ElementId::Name(n) => write!(f, "{n}"),
            ElementId::NamedInteger(n, i) => write!(f, "{n}-{i}"),
            ElementId::Focus(i) => write!(f, "focus-{i}"),
        }
    }
}

impl ElementId {
    pub fn named_usize(name: impl Into<SharedString>, i: usize) -> ElementId {
        ElementId::NamedInteger(name.into(), i as u64)
    }
}

impl From<usize> for ElementId {
    fn from(i: usize) -> Self {
        ElementId::Integer(i as u64)
    }
}

impl From<u64> for ElementId {
    fn from(i: u64) -> Self {
        ElementId::Integer(i)
    }
}

impl From<i32> for ElementId {
    fn from(i: i32) -> Self {
        ElementId::Integer(i as u64)
    }
}

impl From<EntityId> for ElementId {
    fn from(id: EntityId) -> Self {
        ElementId::View(id)
    }
}

impl From<SharedString> for ElementId {
    fn from(name: SharedString) -> Self {
        ElementId::Name(name)
    }
}

impl From<&'static str> for ElementId {
    fn from(name: &'static str) -> Self {
        ElementId::Name(name.into())
    }
}

impl From<String> for ElementId {
    fn from(name: String) -> Self {
        ElementId::Name(name.into())
    }
}

impl From<(&'static str, usize)> for ElementId {
    fn from((name, i): (&'static str, usize)) -> Self {
        ElementId::NamedInteger(name.into(), i as u64)
    }
}

impl From<(&'static str, u64)> for ElementId {
    fn from((name, i): (&'static str, u64)) -> Self {
        ElementId::NamedInteger(name.into(), i)
    }
}

impl From<(SharedString, u64)> for ElementId {
    fn from((name, i): (SharedString, u64)) -> Self {
        ElementId::NamedInteger(name, i)
    }
}

impl From<(SharedString, usize)> for ElementId {
    fn from((name, i): (SharedString, usize)) -> Self {
        ElementId::NamedInteger(name, i as u64)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct GlobalElementId(pub(crate) Arc<[ElementId]>);

impl GlobalElementId {
    pub fn last(&self) -> Option<&ElementId> {
        self.0.last()
    }

    pub fn ids(&self) -> &[ElementId] {
        &self.0
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct InspectorElementId;

impl<T: Element> IntoElement for T {
    type Element = Self;

    fn into_element(self) -> Self::Element {
        self
    }
}

pub trait IntoElement: Sized {
    type Element: Element;

    fn into_element(self) -> Self::Element;

    fn into_any_element(self) -> AnyElement {
        self.into_element().into_any()
    }
}

pub trait Element: 'static + Sized {
    type RequestLayoutState: 'static;
    type PrepaintState: 'static;

    fn id(&self) -> Option<ElementId>;

    fn source_location(&self) -> Option<&'static std::panic::Location<'static>> {
        None
    }

    fn request_layout(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector_id: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, Self::RequestLayoutState);

    fn prepaint(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        request_layout: &mut Self::RequestLayoutState,
        window: &mut Window,
        cx: &mut App,
    ) -> Self::PrepaintState;

    #[allow(clippy::too_many_arguments)]
    fn paint(
        &mut self,
        id: Option<&GlobalElementId>,
        inspector_id: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        request_layout: &mut Self::RequestLayoutState,
        prepaint: &mut Self::PrepaintState,
        window: &mut Window,
        cx: &mut App,
    );

    fn into_any(self) -> AnyElement {
        AnyElement::new(self)
    }
}

pub trait Render: 'static + Sized {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement;
}

pub trait RenderOnce: 'static {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement;
}

pub struct Component<C: RenderOnce>(Option<C>);

impl<C: RenderOnce> Component<C> {
    pub fn new(component: C) -> Self {
        Component(Some(component))
    }
}

impl<C: RenderOnce> Element for Component<C> {
    type RequestLayoutState = AnyElement;
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, AnyElement) {
        let mut element = self
            .0
            .take()
            .expect("a component renders once")
            .render(window, cx)
            .into_any_element();
        (element.request_layout(window, cx), element)
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        element: &mut AnyElement,
        window: &mut Window,
        cx: &mut App,
    ) {
        element.prepaint(window, cx);
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        element: &mut AnyElement,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        element.paint(window, cx);
    }
}

trait ElementObject {
    fn inner(&mut self) -> &mut dyn Any;
    fn request_layout(&mut self, window: &mut Window, cx: &mut App) -> LayoutId;
    fn prepaint(&mut self, window: &mut Window, cx: &mut App);
    fn paint(&mut self, window: &mut Window, cx: &mut App);
}

enum Phase<R, P> {
    Start,
    Laid(LayoutId, R),
    Prepainted(R, Bounds<Pixels>, P),
    Painted,
}

struct Drawable<E: Element> {
    element: E,
    phase: Phase<E::RequestLayoutState, E::PrepaintState>,
}

impl<E: Element> ElementObject for Drawable<E> {
    fn inner(&mut self) -> &mut dyn Any {
        &mut self.element
    }

    fn request_layout(&mut self, window: &mut Window, cx: &mut App) -> LayoutId {
        let id = self.element.id();
        let (layout, state) = window.with_global_id_opt(id, |global, window| {
            self.element.request_layout(global, None, window, cx)
        });
        self.phase = Phase::Laid(layout, state);
        layout
    }

    fn prepaint(&mut self, window: &mut Window, cx: &mut App) {
        let Phase::Laid(layout, mut state) = std::mem::replace(&mut self.phase, Phase::Painted)
        else {
            panic!("an element prepaints once, after its layout");
        };
        let bounds = window.layout_bounds(layout);
        let id = self.element.id();
        let prepaint = window.with_global_id_opt(id, |global, window| {
            self.element
                .prepaint(global, None, bounds, &mut state, window, cx)
        });
        self.phase = Phase::Prepainted(state, bounds, prepaint);
    }

    fn paint(&mut self, window: &mut Window, cx: &mut App) {
        let Phase::Prepainted(mut state, bounds, mut prepaint) =
            std::mem::replace(&mut self.phase, Phase::Painted)
        else {
            panic!("an element paints once, after it prepaints");
        };
        let id = self.element.id();
        window.with_global_id_opt(id, |global, window| {
            self.element
                .paint(global, None, bounds, &mut state, &mut prepaint, window, cx)
        });
    }
}

pub struct AnyElement(Box<dyn ElementObject>);

impl AnyElement {
    pub fn new<E: Element>(element: E) -> AnyElement {
        AnyElement(Box::new(Drawable {
            element,
            phase: Phase::Start,
        }))
    }

    pub fn downcast_mut<T: 'static>(&mut self) -> Option<&mut T> {
        self.0.inner().downcast_mut()
    }

    pub fn request_layout(&mut self, window: &mut Window, cx: &mut App) -> LayoutId {
        self.0.request_layout(window, cx)
    }

    pub fn prepaint(&mut self, window: &mut Window, cx: &mut App) {
        self.0.prepaint(window, cx)
    }

    pub fn paint(&mut self, window: &mut Window, cx: &mut App) {
        self.0.paint(window, cx)
    }

    pub fn layout_as_root(
        &mut self,
        available_space: Size<AvailableSpace>,
        window: &mut Window,
        cx: &mut App,
    ) -> Size<Pixels> {
        let layout = self.request_layout(window, cx);
        window.compute_layout(layout, available_space, cx);
        window.layout_bounds(layout).size
    }

    pub fn prepaint_at(&mut self, origin: Point<Pixels>, window: &mut Window, cx: &mut App) {
        window.with_absolute_element_offset(origin, |window| self.prepaint(window, cx))
    }

    pub fn prepaint_as_root(
        &mut self,
        origin: Point<Pixels>,
        available_space: Size<AvailableSpace>,
        window: &mut Window,
        cx: &mut App,
    ) {
        self.layout_as_root(available_space, window, cx);
        self.prepaint_at(origin, window, cx);
    }
}

impl Element for AnyElement {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        (AnyElement::request_layout(self, window, cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        AnyElement::prepaint(self, window, cx)
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        AnyElement::paint(self, window, cx)
    }

    fn into_any(self) -> AnyElement {
        self
    }
}

impl<T: IntoElement> IntoElement for Option<T> {
    type Element = AnyElement;
    fn into_element(self) -> AnyElement {
        match self {
            Some(e) => e.into_any_element(),
            None => Empty.into_any(),
        }
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Empty;

impl Render for Empty {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        Empty
    }
}

impl Element for Empty {
    type RequestLayoutState = ();
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        None
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ()) {
        let style = Style {
            display: Some(super::style::Display::None),
            ..Style::default()
        };
        (window.request_layout(style, None, cx), ())
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        _: &mut (),
        _: &mut (),
        _: &mut Window,
        _: &mut App,
    ) {
    }
}

pub trait ParentElement {
    fn extend(&mut self, elements: impl IntoIterator<Item = AnyElement>);

    fn child(mut self, child: impl IntoElement) -> Self
    where
        Self: Sized,
    {
        self.extend(std::iter::once(child.into_any_element()));
        self
    }

    fn children(mut self, children: impl IntoIterator<Item = impl IntoElement>) -> Self
    where
        Self: Sized,
    {
        self.extend(children.into_iter().map(IntoElement::into_any_element));
        self
    }
}

pub trait FluentBuilder {
    fn map<U>(self, f: impl FnOnce(Self) -> U) -> U
    where
        Self: Sized,
    {
        f(self)
    }

    fn when(self, condition: bool, then: impl FnOnce(Self) -> Self) -> Self
    where
        Self: Sized,
    {
        if condition {
            then(self)
        } else {
            self
        }
    }

    fn when_else(
        self,
        condition: bool,
        then: impl FnOnce(Self) -> Self,
        otherwise: impl FnOnce(Self) -> Self,
    ) -> Self
    where
        Self: Sized,
    {
        if condition {
            then(self)
        } else {
            otherwise(self)
        }
    }

    fn when_some<T>(self, option: Option<T>, then: impl FnOnce(Self, T) -> Self) -> Self
    where
        Self: Sized,
    {
        match option {
            Some(value) => then(self, value),
            None => self,
        }
    }

    fn when_none<T>(self, option: &Option<T>, then: impl FnOnce(Self) -> Self) -> Self
    where
        Self: Sized,
    {
        if option.is_none() {
            then(self)
        } else {
            self
        }
    }
}

impl<T: IntoElement> FluentBuilder for T {}

#[derive(Clone)]
pub struct AnyView {
    entity: super::app::AnyEntity,
    render: fn(&super::app::AnyEntity, &mut Window, &mut App) -> AnyElement,
    cached: Option<Box<Style>>,
}

fn render_view<V: Render>(
    entity: &super::app::AnyEntity,
    window: &mut Window,
    cx: &mut App,
) -> AnyElement {
    let view = entity
        .clone()
        .downcast::<V>()
        .expect("a view renders as its own type");
    super::test::frame_counts::note_view(
        entity.entity_id(),
        std::any::type_name::<V>(),
        window.view_parent(entity.entity_id()),
    );
    cx.reads.borrow_mut().push(Default::default());
    let element = view.update(cx, |v, cx| v.render(window, cx).into_any_element());
    let reads = cx.reads.borrow_mut().pop().unwrap_or_default();
    match window.pending_access.entry(entity.entity_id()) {
        std::collections::hash_map::Entry::Vacant(slot) => {
            slot.insert(reads);
        }
        std::collections::hash_map::Entry::Occupied(mut slot) => slot.get_mut().extend(reads),
    }
    element
}

impl<V: Render> From<Entity<V>> for AnyView {
    fn from(view: Entity<V>) -> AnyView {
        AnyView {
            entity: view.into_any(),
            render: render_view::<V>,
            cached: None,
        }
    }
}

impl AnyView {
    pub fn entity_id(&self) -> EntityId {
        self.entity.entity_id()
    }

    pub fn cached(mut self, style: impl Into<Style>) -> Self {
        self.cached = Some(Box::new(style.into()));
        self
    }

    pub fn downcast<V: 'static>(self) -> Result<Entity<V>, AnyView> {
        let me = self.clone();
        self.entity.downcast::<V>().ok_or(me)
    }
}

pub struct ViewState {
    element: Option<AnyElement>,
    reused: bool,
}

impl Element for AnyView {
    type RequestLayoutState = ViewState;
    type PrepaintState = ();

    fn id(&self) -> Option<ElementId> {
        Some(ElementId::View(self.entity_id()))
    }

    fn request_layout(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        window: &mut Window,
        cx: &mut App,
    ) -> (LayoutId, ViewState) {
        if let Some(style) = &self.cached {
            let layout = window.request_layout((**style).clone(), None, cx);
            return (
                layout,
                ViewState {
                    element: None,
                    reused: false,
                },
            );
        }
        let id = self.entity_id();
        window.enter_view(id);
        let mut element = (self.render)(&self.entity, window, cx);
        let layout = element.request_layout(window, cx);
        window.leave_view();
        (
            layout,
            ViewState {
                element: Some(element),
                reused: false,
            },
        )
    }

    fn prepaint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        bounds: Bounds<Pixels>,
        state: &mut ViewState,
        window: &mut Window,
        cx: &mut App,
    ) {
        let id = self.entity_id();
        match &mut state.element {
            None if window.reuse_view(id, bounds) => {
                super::test::frame_counts::note_reused(id);
                state.reused = true;
            }
            None => state.element = Some(self.prepaint_placed(bounds, window, cx)),
            Some(element) => {
                window.begin_view_prepaint(id, bounds, None);
                window.enter_view(id);
                element.prepaint(window, cx);
                window.leave_view();
                window.end_view_prepaint(id);
            }
        }
    }

    fn paint(
        &mut self,
        _: Option<&GlobalElementId>,
        _: Option<&InspectorElementId>,
        _: Bounds<Pixels>,
        state: &mut ViewState,
        _: &mut (),
        window: &mut Window,
        cx: &mut App,
    ) {
        let id = self.entity_id();
        if state.reused {
            window.reuse_view_paint(id);
            return;
        }
        if let Some(element) = &mut state.element {
            self.paint_placed(element, window, cx);
        }
    }
}

impl AnyView {
    pub(crate) fn prepaint_placed(
        &self,
        bounds: Bounds<Pixels>,
        window: &mut Window,
        cx: &mut App,
    ) -> AnyElement {
        let id = self.entity_id();
        window.begin_view_prepaint(id, bounds, Some(self.clone()));
        window.enter_view(id);
        let mut element = (self.render)(&self.entity, window, cx);
        element.layout_as_root(bounds.size.map(AvailableSpace::Definite), window, cx);
        element.prepaint_at(bounds.origin, window, cx);
        window.leave_view();
        window.end_view_prepaint(id);
        element
    }

    pub(crate) fn paint_placed(&self, element: &mut AnyElement, window: &mut Window, cx: &mut App) {
        let id = self.entity_id();
        window.begin_view_paint(id);
        window.enter_view(id);
        element.paint(window, cx);
        window.leave_view();
        window.end_view_paint(id);
    }
}

impl<V: Render> Entity<V> {
    pub fn cached(self, style: impl Into<Style>) -> AnyView {
        AnyView::from(self).cached(style)
    }
}

impl<V: Render> IntoElement for Entity<V> {
    type Element = AnyView;
    fn into_element(self) -> AnyView {
        self.into()
    }
}

pub struct AnyWeakView {
    entity: WeakEntityAny,
}

type WeakEntityAny = Box<dyn Fn() -> Option<AnyView>>;

impl<V: Render> From<WeakEntity<V>> for AnyWeakView {
    fn from(view: WeakEntity<V>) -> Self {
        AnyWeakView {
            entity: Box::new(move || view.upgrade().map(AnyView::from)),
        }
    }
}

impl AnyWeakView {
    pub fn upgrade(&self) -> Option<AnyView> {
        (self.entity)()
    }
}
