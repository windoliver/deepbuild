// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use futures::channel::oneshot;

use super::app::{App, Entity, EventEmitter};
use super::element::{AnyView, Render, SharedString};
use super::window::{Focusable, Window};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PromptLevel {
    Info,
    Warning,
    Critical,
}

#[derive(Clone, Debug, PartialEq)]
pub enum PromptButton {
    Ok(SharedString),
    Cancel(SharedString),
    Other(SharedString),
}

impl PromptButton {
    pub fn new(label: impl Into<SharedString>) -> PromptButton {
        PromptButton::Other(label.into())
    }

    pub fn ok(label: impl Into<SharedString>) -> PromptButton {
        PromptButton::Ok(label.into())
    }

    pub fn cancel(label: impl Into<SharedString>) -> PromptButton {
        PromptButton::Cancel(label.into())
    }

    pub fn label(&self) -> &SharedString {
        match self {
            PromptButton::Ok(label) | PromptButton::Cancel(label) | PromptButton::Other(label) => {
                label
            }
        }
    }

    pub fn is_cancel(&self) -> bool {
        matches!(self, PromptButton::Cancel(_))
    }
}

impl From<&str> for PromptButton {
    fn from(label: &str) -> PromptButton {
        match label.to_lowercase().as_str() {
            "ok" => PromptButton::Ok(label.to_string().into()),
            "cancel" => PromptButton::Cancel(label.to_string().into()),
            _ => PromptButton::Other(label.to_string().into()),
        }
    }
}

impl From<&&str> for PromptButton {
    fn from(label: &&str) -> PromptButton {
        PromptButton::from(*label)
    }
}

pub struct PromptResponse(pub usize);

pub trait Prompt: EventEmitter<PromptResponse> + Focusable {}

impl<V: EventEmitter<PromptResponse> + Focusable> Prompt for V {}

pub struct PromptHandle {
    sender: oneshot::Sender<usize>,
}

pub struct RenderablePromptHandle {
    pub(crate) view: AnyView,
}

impl PromptHandle {
    pub fn with_view<V: Prompt + Render>(
        self,
        view: Entity<V>,
        window: &mut Window,
        cx: &mut App,
    ) -> RenderablePromptHandle {
        let mut sender = Some(self.sender);
        let previous = window.focused_id();
        let handle = window.window_handle();
        cx.subscribe(&view, move |_, response: &PromptResponse, cx| {
            if let Some(sender) = sender.take() {
                let _ = sender.send(response.0);
                cx.update_window(handle.window_id(), |window, _| {
                    window.prompt = None;
                    if let Some(previous) = previous {
                        window.focus_id(previous);
                    }
                    window.refresh();
                });
            }
        })
        .detach();
        let focus = view.read(cx).focus_handle(cx);
        window.focus(&focus, cx);
        RenderablePromptHandle { view: view.into() }
    }
}

pub(crate) type PromptBuilder = Box<
    dyn Fn(
        PromptLevel,
        &str,
        Option<&str>,
        &[PromptButton],
        PromptHandle,
        &mut Window,
        &mut App,
    ) -> RenderablePromptHandle,
>;

impl App {
    pub fn set_prompt_builder(
        &mut self,
        builder: impl Fn(
                PromptLevel,
                &str,
                Option<&str>,
                &[PromptButton],
                PromptHandle,
                &mut Window,
                &mut App,
            ) -> RenderablePromptHandle
            + 'static,
    ) {
        self.prompt_builder = Some(std::rc::Rc::new(Box::new(builder)));
    }
}

impl Window {
    pub fn prompt<T: Clone + Into<PromptButton>>(
        &mut self,
        level: PromptLevel,
        message: &str,
        detail: Option<&str>,
        answers: &[T],
        cx: &mut App,
    ) -> oneshot::Receiver<usize> {
        let (sender, receiver) = oneshot::channel();
        let Some(builder) = cx.prompt_builder.clone() else {
            return receiver;
        };
        let answers: Vec<PromptButton> = answers.iter().cloned().map(Into::into).collect();
        let shown = builder(
            level,
            message,
            detail,
            &answers,
            PromptHandle { sender },
            self,
            cx,
        );
        self.prompt = Some(shown.view);
        self.refresh();
        receiver
    }

    pub fn has_active_prompt(&self) -> bool {
        self.prompt.is_some()
    }
}
