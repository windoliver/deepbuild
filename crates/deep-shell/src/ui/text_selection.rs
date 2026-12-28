// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::ops::Range;
use std::rc::{Rc, Weak};
use std::sync::atomic::{AtomicU64, Ordering};

use super::app::{App, EntityId, Global, WeakEntity};
use super::element::{ElementId, SharedString};
use super::events::{MouseButton, MouseDownEvent, MouseExitEvent, MouseMoveEvent, MouseUpEvent};
use super::geometry::{Bounds, Pixels, Point};
use super::global_state::GlobalState;
use super::styled_text::TextLayout;
use super::window::{Hitbox, Window, WindowId};

struct RenderedMarker;

pub struct TextSelectionRegistration {
    hitbox: Hitbox,
    bounds: Bounds<Pixels>,
    text_bounds: Vec<Bounds<Pixels>>,
    rendered: Option<WeakEntity<RenderedMarker>>,
}

impl TextSelectionRegistration {
    pub fn new(hitbox: Hitbox, bounds: Bounds<Pixels>) -> Self {
        TextSelectionRegistration {
            hitbox,
            bounds,
            text_bounds: Vec::new(),
            rendered: None,
        }
    }

    pub fn with_rendered_element(
        mut self,
        participant: &TextSelectionHandle,
        window: &mut Window,
        cx: &mut App,
    ) -> Self {
        let key = ElementId::NamedInteger("text-selection-participant".into(), participant.0.id);
        self.rendered = Some(
            window
                .use_keyed_state(key, cx, |_, _| RenderedMarker)
                .downgrade(),
        );
        self
    }

    pub fn with_text_bounds(mut self, text_bounds: Vec<Bounds<Pixels>>) -> Self {
        self.text_bounds = text_bounds;
        self
    }

    fn is_rendered(&self) -> bool {
        self.rendered
            .as_ref()
            .is_some_and(|marker| marker.upgrade().is_some())
    }
}

#[derive(Clone)]
pub struct TextSelectionRun {
    text: SharedString,
    layout: TextLayout,
}

impl TextSelectionRun {
    pub fn new(text: impl Into<SharedString>, layout: TextLayout, _bounds: Bounds<Pixels>) -> Self {
        TextSelectionRun {
            text: text.into(),
            layout,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct TextSelectionProjection {
    ranges: Vec<Option<Range<usize>>>,
}

impl TextSelectionProjection {
    pub fn ranges(&self) -> &[Option<Range<usize>>] {
        &self.ranges
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Snapshot {
    anchor: Point<Pixels>,
    cursor: Point<Pixels>,
}

fn project_ranges(
    snapshot: Option<Snapshot>,
    runs: &[TextSelectionRun],
) -> TextSelectionProjection {
    TextSelectionProjection {
        ranges: runs
            .iter()
            .map(|run| snapshot.and_then(|s| selection_range_for_run(run, s.anchor, s.cursor)))
            .collect(),
    }
}

fn selection_range_for_run(
    run: &TextSelectionRun,
    selection_start: Point<Pixels>,
    selection_end: Point<Pixels>,
) -> Option<Range<usize>> {
    let line_height = run.layout.line_height();
    let mut range: Option<Range<usize>> = None;
    for (offset, character) in run.text.char_indices() {
        let next_offset = offset + character.len_utf8();
        let Some(position) = run.layout.position_for_index(offset) else {
            continue;
        };
        let char_width = run
            .layout
            .position_for_index(next_offset)
            .filter(|next| next.y == position.y)
            .map_or_else(|| line_height / 2., |next| next.x - position.x);
        if point_in_selection_band(
            position,
            char_width,
            selection_start,
            selection_end,
            line_height,
        ) {
            range.get_or_insert(offset..offset).end = next_offset;
        }
    }
    range
}

fn point_in_selection_band(
    position: Point<Pixels>,
    char_width: Pixels,
    selection_start: Point<Pixels>,
    selection_end: Point<Pixels>,
    line_height: Pixels,
) -> bool {
    let point_in_line =
        |point: Point<Pixels>| point.y >= position.y && point.y < position.y + line_height;
    let top = selection_start.y.min(selection_end.y);
    let bottom = selection_start.y.max(selection_end.y);
    let x = position.x + char_width / 2.;

    if position.y + line_height <= top || position.y > bottom {
        return false;
    }

    if point_in_line(selection_start) && point_in_line(selection_end) {
        let left = selection_start.x.min(selection_end.x);
        let right = selection_start.x.max(selection_end.x);
        return x >= left && x <= right;
    }

    let (top_point, bottom_point) = if selection_start.y < selection_end.y {
        (selection_start, selection_end)
    } else {
        (selection_end, selection_start)
    };
    if point_in_line(top_point) {
        x >= top_point.x
    } else if point_in_line(bottom_point) {
        x <= bottom_point.x
    } else {
        true
    }
}

struct SelectableTextState {
    id: u64,
    fallback_copy_text: String,
    runs: RefCell<Vec<TextSelectionRun>>,
    snapshot: Cell<Option<Snapshot>>,
}

impl SelectableTextState {
    fn copy_text(&self) -> Option<String> {
        let snapshot = self.snapshot.get()?;
        let runs = self.runs.borrow();
        if runs.is_empty() {
            return Some(self.fallback_copy_text.clone());
        }
        let projection = project_ranges(Some(snapshot), &runs);
        Some(
            runs.iter()
                .zip(projection.ranges)
                .filter_map(|(run, range)| Some(run.text[range?].to_string()))
                .collect(),
        )
    }
}

#[derive(Clone)]
pub struct TextSelectionHandle(Rc<SelectableTextState>);

impl TextSelectionHandle {
    pub fn new(fallback_copy_text: impl Into<String>, _: &mut App) -> Self {
        static NEXT_PARTICIPANT: AtomicU64 = AtomicU64::new(1);
        TextSelectionHandle(Rc::new(SelectableTextState {
            id: NEXT_PARTICIPANT.fetch_add(1, Ordering::Relaxed),
            fallback_copy_text: fallback_copy_text.into(),
            runs: RefCell::new(Vec::new()),
            snapshot: Cell::new(None),
        }))
    }

    pub fn register(
        &self,
        registration: TextSelectionRegistration,
        window: &mut Window,
        cx: &mut App,
    ) {
        let state = acquire(window.window_id(), cx);
        let (schedule, listen) = {
            let mut state = state.borrow_mut();
            let generation = state.generation;
            state.participants.insert(
                self.0.id,
                Participant {
                    participant: Rc::downgrade(&self.0),
                    registration,
                    generation,
                    view: window.current_view(),
                },
            );
            self.0.snapshot.set(state.participant_snapshot(self.0.id));
            (
                !std::mem::replace(&mut state.finish_scheduled, true),
                !std::mem::replace(&mut state.listening, true),
            )
        };
        if schedule {
            schedule_finish(&state, window, cx);
        }
        if listen {
            listen_on(&state, window);
        }
    }

    pub fn update_runs(&self, runs: &[TextSelectionRun], _: &mut App) -> TextSelectionProjection {
        *self.0.runs.borrow_mut() = runs.to_vec();
        project_ranges(self.0.snapshot.get(), runs)
    }
}

struct Participant {
    participant: Weak<SelectableTextState>,
    registration: TextSelectionRegistration,
    generation: u64,
    view: Option<EntityId>,
}

#[derive(Clone)]
struct SelectionEndpoint {
    participant: Option<u64>,
    point: Point<Pixels>,
    inside_text: bool,
}

#[derive(Default)]
struct WindowSelectionState {
    participants: HashMap<u64, Participant>,
    anchor: Option<SelectionEndpoint>,
    cursor: Option<SelectionEndpoint>,
    is_selecting: bool,
    did_hit_text: bool,
    generation: u64,
    finish_scheduled: bool,
    listening: bool,
}

impl WindowSelectionState {
    fn resolve(&self, endpoint: &SelectionEndpoint) -> Option<Point<Pixels>> {
        let participant = self.participants.get(&endpoint.participant?)?;
        participant.participant.upgrade()?;
        Some(endpoint.point + participant.registration.bounds.origin)
    }

    fn snapshot(&self) -> Option<Snapshot> {
        if !self.did_hit_text {
            return None;
        }
        let anchor = self.resolve(self.anchor.as_ref()?)?;
        let cursor = self.resolve(self.cursor.as_ref()?)?;
        (anchor != cursor).then_some(Snapshot { anchor, cursor })
    }

    fn participant_snapshot(&self, id: u64) -> Option<Snapshot> {
        let anchor = self.anchor.as_ref()?.participant?;
        let cursor = self.cursor.as_ref()?.participant?;
        if !self.participants.contains_key(&id) || (anchor == cursor && anchor != id) {
            return None;
        }
        self.snapshot()
    }

    fn has_selection(&self) -> bool {
        self.snapshot().is_some()
    }

    fn endpoint(&self, position: Point<Pixels>, window: &Window) -> SelectionEndpoint {
        let mut hit: Option<(u64, &Participant, f32)> = None;
        let mut predecessor: Option<(u64, &Participant)> = None;
        let mut first: Option<(u64, &Participant)> = None;
        for (&id, participant) in &self.participants {
            if participant.participant.upgrade().is_none() {
                continue;
            }
            let bounds = participant.registration.bounds;
            if participant.registration.hitbox.is_hovered(window) {
                let area = f32::from(bounds.size.width) * f32::from(bounds.size.height);
                if hit.is_none_or(|(best, _, best_area)| {
                    area < best_area || (area == best_area && id < best)
                }) {
                    hit = Some((id, participant, area));
                }
            }
            let lower = |best: &(u64, &Participant)| {
                let top = best.1.registration.bounds.top();
                bounds.top() > top || (bounds.top() == top && id < best.0)
            };
            let higher = |best: &(u64, &Participant)| {
                let top = best.1.registration.bounds.top();
                bounds.top() < top || (bounds.top() == top && id < best.0)
            };
            if bounds.top() <= position.y && predecessor.as_ref().is_none_or(lower) {
                predecessor = Some((id, participant));
            }
            if first.as_ref().is_none_or(higher) {
                first = Some((id, participant));
            }
        }
        let chosen = hit
            .map(|(id, participant, _)| (id, participant, true))
            .or_else(|| {
                predecessor
                    .or(first)
                    .map(|(id, participant)| (id, participant, false))
            });
        match chosen {
            Some((id, participant, inside)) => SelectionEndpoint {
                participant: Some(id),
                point: position - participant.registration.bounds.origin,
                inside_text: inside
                    && participant
                        .registration
                        .text_bounds
                        .iter()
                        .any(|bounds| bounds.contains(&position)),
            },
            None => SelectionEndpoint {
                participant: None,
                point: position,
                inside_text: false,
            },
        }
    }

    fn begin(&mut self, position: Point<Pixels>, window: &Window) {
        let endpoint = self.endpoint(position, window);
        self.did_hit_text = endpoint.inside_text;
        self.anchor = Some(endpoint.clone());
        self.cursor = Some(endpoint);
        self.is_selecting = true;
    }

    fn update(&mut self, position: Point<Pixels>, window: &Window) {
        if !self.is_selecting {
            return;
        }
        let endpoint = self.endpoint(position, window);
        self.did_hit_text |= endpoint.inside_text;
        self.cursor = Some(endpoint);
    }

    fn end(&mut self) {
        if !self.is_selecting {
            return;
        }
        self.is_selecting = false;
        if !self.did_hit_text {
            self.anchor = None;
            self.cursor = None;
        }
    }

    fn clear(&mut self) {
        self.anchor = None;
        self.cursor = None;
        self.is_selecting = false;
        self.did_hit_text = false;
    }

    fn publish(&self) -> Vec<EntityId> {
        let mut changed = Vec::new();
        for (&id, participant) in &self.participants {
            let Some(handle) = participant.participant.upgrade() else {
                continue;
            };
            let snapshot = self.participant_snapshot(id);
            if handle.snapshot.replace(snapshot) != snapshot {
                changed.extend(participant.view);
            }
        }
        changed
    }

    fn finish_frame(&mut self) -> Vec<EntityId> {
        let generation = self.generation;
        let stale: Vec<u64> = self
            .participants
            .iter()
            .filter(|(_, participant)| {
                participant.participant.upgrade().is_none()
                    || (participant.generation != generation
                        && !participant.registration.is_rendered())
            })
            .map(|(&id, _)| id)
            .collect();
        let endpoint_departed = [self.anchor.as_ref(), self.cursor.as_ref()]
            .into_iter()
            .flatten()
            .any(|endpoint| endpoint.participant.is_some_and(|id| stale.contains(&id)));
        if endpoint_departed {
            self.clear();
        }
        for id in stale {
            let departed = self.participants.remove(&id);
            if let Some(handle) = departed.and_then(|p| p.participant.upgrade()) {
                handle.snapshot.set(None);
            }
        }
        self.generation = generation.wrapping_add(1);
        self.finish_scheduled = false;
        self.listening = false;
        self.publish()
    }

    fn selected_text(&self) -> String {
        let mut items: Vec<(f32, f32, u64, String)> = self
            .participants
            .iter()
            .filter_map(|(&id, participant)| {
                let text = participant.participant.upgrade()?.copy_text()?;
                let bounds = participant.registration.bounds;
                Some((f32::from(bounds.top()), f32::from(bounds.left()), id, text))
            })
            .collect();
        items.sort_by(|a, b| {
            a.0.total_cmp(&b.0)
                .then(a.1.total_cmp(&b.1))
                .then(a.2.cmp(&b.2))
        });
        items
            .into_iter()
            .map(|(_, _, _, text)| text)
            .filter(|text| !text.trim().is_empty())
            .collect::<Vec<_>>()
            .join("\n")
    }
}

type SharedState = Rc<RefCell<WindowSelectionState>>;

#[derive(Default)]
struct SelectionStates(HashMap<WindowId, SharedState>);

impl Global for SelectionStates {}

fn existing(window: &Window, cx: &App) -> Option<SharedState> {
    cx.try_global::<SelectionStates>()?
        .0
        .get(&window.window_id())
        .cloned()
}

fn acquire(window_id: WindowId, cx: &mut App) -> SharedState {
    let open = cx.windows();
    let states = &mut cx.default_global::<SelectionStates>().0;
    states.retain(|id, _| *id == window_id || open.iter().any(|w| w.window_id() == *id));
    states.entry(window_id).or_default().clone()
}

fn change(state: &SharedState, cx: &mut App, f: impl FnOnce(&mut WindowSelectionState)) {
    let changed = {
        let mut state = state.borrow_mut();
        f(&mut state);
        state.publish()
    };
    for view in changed {
        cx.notify(view);
    }
}

fn schedule_finish(state: &SharedState, window: &mut Window, cx: &mut App) {
    let state = Rc::downgrade(state);
    window.defer(cx, move |_, cx| {
        let Some(state) = state.upgrade() else {
            return;
        };
        let changed = state.borrow_mut().finish_frame();
        for view in changed {
            cx.notify(view);
        }
    });
}

pub(crate) fn listen(window: &mut Window, cx: &mut App) {
    let Some(state) = existing(window, cx) else {
        return;
    };
    let schedule = {
        let mut state = state.borrow_mut();
        state.listening = true;
        !std::mem::replace(&mut state.finish_scheduled, true)
    };
    listen_on(&state, window);
    if schedule {
        schedule_finish(&state, window, cx);
    }
}

fn listen_on(state: &SharedState, window: &mut Window) {
    let down = Rc::downgrade(state);
    window.on_mouse_event(move |event: &MouseDownEvent, phase, window, cx| {
        if event.button != MouseButton::Left || !window.bounds().contains(&event.position) {
            return;
        }
        let Some(state) = down.upgrade() else {
            return;
        };
        if phase.capture() {
            GlobalState::reset_text_selection_suppression(cx);
            change(&state, cx, WindowSelectionState::clear);
        } else if event.click_count == 1 && !GlobalState::is_text_selection_suppressed(cx) {
            change(&state, cx, |state| {
                if !state.is_selecting {
                    state.begin(event.position, window);
                }
            });
        }
    });
    let moved = Rc::downgrade(state);
    window.on_mouse_event(move |event: &MouseMoveEvent, phase, window, cx| {
        let Some(state) = moved.upgrade() else {
            return;
        };
        if !state.borrow().is_selecting {
            return;
        }
        if phase.capture() && event.pressed_button != Some(MouseButton::Left) {
            change(&state, cx, WindowSelectionState::end);
        } else if phase.bubble() && event.pressed_button == Some(MouseButton::Left) {
            change(&state, cx, |state| state.update(event.position, window));
        }
    });
    let exited = Rc::downgrade(state);
    window.on_mouse_event(move |_: &MouseExitEvent, phase, _, cx| {
        if let Some(state) = exited.upgrade().filter(|_| phase.capture()) {
            change(&state, cx, WindowSelectionState::end);
        }
    });
    let up = Rc::downgrade(state);
    window.on_mouse_event(move |_: &MouseUpEvent, phase, _, cx| {
        if let Some(state) = up.upgrade().filter(|_| phase.bubble()) {
            change(&state, cx, WindowSelectionState::end);
        }
    });
}

pub struct TextSelection;

impl TextSelection {
    pub fn selected_text(window: &mut Window, cx: &mut App) -> String {
        existing(window, cx).map_or_else(String::new, |state| state.borrow().selected_text())
    }

    pub fn has_selection(window: &mut Window, cx: &mut App) -> bool {
        existing(window, cx).is_some_and(|state| state.borrow().has_selection())
    }

    pub fn end(window: &mut Window, cx: &mut App) {
        if let Some(state) = existing(window, cx) {
            change(&state, cx, WindowSelectionState::end);
        }
    }
}
