use std::collections::HashMap;
use std::rc::Rc;
use std::sync::mpsc::{channel, Receiver, Sender, TryRecvError};
use std::time::{Duration, Instant};

use gpui_kit::AppContext as _;
use serde_json::Value;

use super::{take_touched, RecordReader, Source, View, READER, TICK};
use crate::hub::HubError;
use crate::states::Table;

const DRAIN: Duration = Duration::from_millis(8);

pub(super) enum Step {
    Read(Box<View>, bool),
    Folded(Table, HashMap<String, String>, Vec<Value>),
    Event(Value),
    At(u64),
    Up(bool),
    Refused(Value),
}

enum Ask {
    Try,
    Drop,
    Report(&'static str),
}

pub(super) struct Hub {
    pub(super) view: View,
    pub(super) kept: Rc<Vec<Value>>,
    pub(super) owed: bool,
    pub(super) up: bool,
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
                Ok(Ask::Drop) => {
                    reader.client = None;
                    said = None;
                }
                Ok(Ask::Report(setting)) => reader.report(setting),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return,
            }
        }
        let polled = reader.poll(TICK);
        reader.view.unseen.clear();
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
                }
                Step::Folded(table, threads, kept) => {
                    self.view.table = table;
                    self.view.threads = threads;
                    self.kept = Rc::new(kept);
                    self.owed = false;
                }
                Step::Event(event) => {
                    if crate::kinds::kept(&event) {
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

    fn dropped(&mut self) {
        self.up = false;
        match self.inline.as_mut() {
            Some(reader) => reader.client = None,
            None => drop(self.asks.send(Ask::Drop)),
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
    if let Err(HubError::Io(_)) = &reply {
        READER.with(|cell| {
            if let Some(Source::Hub(hub)) = cell.borrow_mut().as_mut() {
                hub.dropped();
            }
        });
    }
    reply.ok()
}

pub fn call(method: &'static str, params: Value) -> Option<Value> {
    heard(route(method, true)?(params)?)
}

pub fn call_off<V: 'static>(
    view: &mut V,
    method: &'static str,
    params: Value,
    cx: &mut gpui_kit::Context<V>,
    then: impl FnOnce(&mut V, Option<Value>, &mut gpui_kit::Context<V>) + 'static,
) {
    let call = route(method, false).filter(|_| crate::hub::local().is_none());
    let Some(call) = call else {
        return then(view, self::call(method, params), cx);
    };
    cx.spawn(async move |this, cx| {
        if let Some(reply) = cx.background_spawn(async move { call(params) }).await {
            let _ = this.update(cx, |this, cx| then(this, heard(reply), cx));
        }
    })
    .detach();
}
