use std::collections::HashMap;
use std::rc::Rc;
use std::sync::mpsc::{channel, Receiver, Sender, TryRecvError};
use std::time::{Duration, Instant};

use serde_json::Value;

use super::{take_touched, RecordReader, Source, View, READER, TICK};
use crate::hub::HubError;
use crate::states::Table;

const DRAIN: Duration = Duration::from_millis(8);

pub(super) enum Step {
    Read(Box<View>, bool),
    Folded(Box<Table>, HashMap<String, String>, Vec<Value>),
    Event(Value),
    At(u64),
    Up(bool),
    Refused(Value),
}

enum Ask {
    Try,
    Report(&'static str),
    Focus(bool),
}

pub(super) struct Hub {
    pub(super) view: View,
    pub(super) kept: Rc<Vec<Value>>,
    pub(super) owed: bool,
    pub(super) up: bool,
    pub(super) silent: bool,
    keeps: crate::kinds::Keeps,
    steps: Receiver<Step>,
    asks: Sender<Ask>,
    inline: Option<Box<RecordReader>>,
}

fn run(mut reader: RecordReader, steps: Sender<Step>, asks: Receiver<Ask>) {
    let mut said = None;
    loop {
        let mut waits = reader.client.is_none();
        loop {
            let ask = if waits {
                asks.recv().map_err(|_| TryRecvError::Disconnected)
            } else {
                asks.try_recv()
            };
            waits = false;
            match ask {
                Ok(Ask::Try) => {}
                Ok(Ask::Report(setting)) => reader.report(setting),
                Ok(Ask::Focus(focused)) => reader.report_focus(focused),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return,
            }
        }
        let polled = reader.poll(TICK);
        reader.view.unseen.clear();
        reader.view.refused.clear();
        let _ = take_touched();
        let up = reader.client.is_some();
        let step = match polled {
            Err(HubError::Refused(refusal)) => Some(Step::Refused(refusal)),
            _ if said != Some(up) => Some(Step::Up(up)),
            _ => None,
        };
        said = Some(up);
        if step.is_some_and(|step| steps.send(step).is_err()) {
            return;
        }
    }
}

impl Hub {
    pub(super) fn start(mut reader: RecordReader) -> Hub {
        let (to, steps) = channel();
        let (asks, asked) = channel();
        reader.out = Some(to.clone());
        let mut hub = Hub {
            view: reader.view.clone(),
            kept: Rc::new(std::mem::take(&mut reader.kept)),
            owed: reader.owed,
            up: reader.client.is_some(),
            silent: false,
            keeps: Default::default(),
            steps,
            asks,
            inline: None,
        };
        if crate::plain::planted("fold-on-window-thread") {
            hub.inline = Some(Box::new(reader));
        } else {
            std::thread::spawn(move || run(reader, to, asked));
        }
        hub
    }

    pub(super) fn poll(&mut self, timeout: Duration) -> Result<(), HubError> {
        let mut polled = Ok(());
        if let Some(reader) = self.inline.as_mut() {
            polled = reader.poll(timeout);
            self.up = reader.client.is_some();
        } else if !self.up {
            let _ = self.asks.send(Ask::Try);
        }
        let until = Instant::now() + DRAIN;
        let mut step = if timeout.is_zero() || self.inline.is_some() {
            self.steps.try_recv().ok()
        } else {
            self.steps.recv_timeout(timeout).ok()
        };
        while let Some(taken) = step {
            match taken {
                Step::Read(view, owed) => {
                    self.view = *view;
                    self.owed = owed;
                    self.kept = Rc::default();
                    self.keeps = Default::default();
                }
                Step::Folded(table, threads, mut kept) => {
                    self.view.table = *table;
                    self.view.threads = threads;
                    self.keeps = Default::default();
                    for event in kept.iter().chain(self.kept.iter()) {
                        self.keeps.keeps(event);
                    }
                    let since = self.kept.iter().filter(|event| self.keeps.keeps(event));
                    kept.extend(since.cloned());
                    self.kept = Rc::new(kept);
                    self.owed = false;
                }
                Step::Event(event) => {
                    if self.owed || self.keeps.keeps(&event) {
                        Rc::make_mut(&mut self.kept).push(event.clone());
                    }
                    self.view.apply(event);
                }
                Step::At(at) => self.view.log_pos = self.view.log_pos.max(at),
                Step::Up(up) => self.up = up,
                Step::Refused(refusal) => return Err(HubError::Refused(refusal)),
            }
            step = (Instant::now() < until)
                .then(|| self.steps.try_recv().ok())
                .flatten();
        }
        polled
    }

    pub(super) fn report(&mut self, setting: &'static str) {
        match self.inline.as_mut() {
            Some(reader) => reader.report(setting),
            None => drop(self.asks.send(Ask::Report(setting))),
        }
    }

    pub(super) fn report_focus(&mut self, focused: bool) {
        match self.inline.as_mut() {
            Some(reader) => reader.report_focus(focused),
            None => drop(self.asks.send(Ask::Focus(focused))),
        }
    }
}

type Call = Box<dyn FnOnce(Value) -> Option<Result<Value, HubError>> + Send>;

fn route(method: &'static str, queues: bool) -> Option<Call> {
    if let Some(local) =
        crate::hub::local().filter(|_| matches!(method, "canvas.user" | "agents.read"))
    {
        return Some(Box::new(move |params| Some(local(method, &params))));
    }
    READER
        .with(|cell| matches!(cell.borrow().as_ref(), Some(Source::Hub(hub)) if hub.up))
        .then(|| Box::new(move |params| crate::hub::call_soon(method, params, queues)) as Call)
}

fn heard(reply: Result<Value, HubError>) -> Option<Value> {
    READER.with(|cell| {
        if let Some(Source::Hub(hub)) = cell.borrow_mut().as_mut() {
            hub.silent = matches!(reply, Err(HubError::Io(_)));
        }
    });
    reply.ok()
}

pub fn call(method: &'static str, params: Value) -> Option<Value> {
    #[cfg(feature = "canvas-fixture")]
    let (sent, asked) = (std::time::Instant::now(), params.clone());
    let reply = route(method, true)
        .and_then(|call| call(params))
        .and_then(heard);
    #[cfg(feature = "canvas-fixture")]
    if method == "canvas.user" {
        crate::canvas_fixture::called(sent, &asked, reply.as_ref());
    }
    reply
}

pub fn call_off<V: 'static>(
    view: &mut V,
    method: &'static str,
    params: Value,
    cx: &mut deep_shell::ui::Context<V>,
    then: impl FnOnce(&mut V, Option<Value>, &mut deep_shell::ui::Context<V>) + 'static,
) {
    let on_a_timer = matches!(method, "canvas.user" | "agents.read");
    let call = route(method, !on_a_timer).filter(|_| crate::hub::local().is_none());
    let Some(call) = call else {
        return then(view, self::call(method, params), cx);
    };
    #[cfg(feature = "canvas-fixture")]
    let (sent, asked) = (std::time::Instant::now(), params.clone());
    cx.spawn(async move |this, cx| {
        if let Some(reply) = cx.background_spawn(async move { call(params) }).await {
            let reply = heard(reply);
            #[cfg(feature = "canvas-fixture")]
            if method == "canvas.user" {
                crate::canvas_fixture::called(sent, &asked, reply.as_ref());
            }
            let _ = this.update(cx, |this, cx| then(this, reply, cx));
        }
    })
    .detach();
}
