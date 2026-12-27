// DeepBuild patch (windoliver/deepbuild#1552): every native command buffer of a submission is read, its completion is a prefix, and each failed buffer is recorded for the device that submitted it.

use alloc::{
    string::{String, ToString as _},
    sync::Arc,
    vec::Vec,
};
use core::cell::Cell;
use std::thread::ThreadId;

use objc2::{rc::Retained, runtime::ProtocolObject};
use objc2_foundation::NSString;
use objc2_metal::{MTLCommandBuffer, MTLCommandBufferStatus, MTLCommandQueue};
use parking_lot::Mutex;

use super::{CommandBuffer, Device, Fence, PendingCommandBuffer};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Failed {
    pub value: crate::FenceValue,
    pub index: usize,
    pub of: usize,
    pub poll: u32,
    pub label: Option<String>,
    pub error: String,
    pub thread: Option<ThreadId>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Reads {
    #[default]
    Every,
    Last,
    Fence,
    UntilUnfinished,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Planted {
    Real,
    Error,
    Running,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PlantedBuffer {
    pub label: String,
    pub statuses: Vec<Planted>,
}

#[derive(Debug, Default)]
struct State {
    failed: Vec<Failed>,
    reported: Vec<(crate::FenceValue, usize)>,
    armed: Option<Vec<PlantedBuffer>>,
    planted: Vec<(crate::FenceValue, Vec<Vec<Planted>>)>,
    polls: Vec<(crate::FenceValue, u32)>,
    threads: Vec<(crate::FenceValue, ThreadId)>,
    reads: Reads,
}

#[derive(Clone, Debug, Default)]
pub(super) struct Sink(Arc<Mutex<State>>);

std::thread_local! {
    static LAST: Cell<crate::FenceValue> = const { Cell::new(0) };
}

pub fn last_submitted() -> crate::FenceValue {
    LAST.with(Cell::get)
}

#[derive(Clone, Copy)]
struct Read {
    finished: bool,
    failed: bool,
}

impl State {
    fn poll(&self, value: crate::FenceValue) -> u32 {
        self.polls
            .iter()
            .find(|(at, _)| *at == value)
            .map_or(0, |(_, n)| *n)
    }

    fn read(
        &self,
        value: crate::FenceValue,
        index: usize,
        buffer: &ProtocolObject<dyn MTLCommandBuffer>,
    ) -> Read {
        let poll = self.poll(value).max(1) as usize;
        let planted = self
            .planted
            .iter()
            .find(|(at, _)| *at == value)
            .and_then(|(_, buffers)| buffers.get(index))
            .and_then(|statuses| statuses.get(poll.min(statuses.len()).checked_sub(1)?).copied())
            .unwrap_or(Planted::Real);
        let status = buffer.status();
        let finished = matches!(
            status,
            MTLCommandBufferStatus::Completed | MTLCommandBufferStatus::Error
        );
        match planted {
            Planted::Real => Read {
                finished,
                failed: status == MTLCommandBufferStatus::Error,
            },
            Planted::Error => Read {
                finished,
                failed: true,
            },
            Planted::Running => Read {
                finished: false,
                failed: false,
            },
        }
    }
}

fn describe(buffer: &ProtocolObject<dyn MTLCommandBuffer>) -> String {
    buffer.error().map_or_else(
        || "a planted failure".to_string(),
        |error| error.localizedDescription().to_string(),
    )
}

pub(super) fn scan<'a>(
    fence: &Fence,
    pending: &'a [PendingCommandBuffer],
) -> (&'a [PendingCommandBuffer], Option<crate::FenceValue>) {
    let mut state = fence.failed.0.lock();
    let pending_value = |value: &crate::FenceValue| pending.iter().any(|(at, _)| at == value);
    state.polls.retain(|(value, _)| pending_value(value));
    for (at, (value, _)) in pending.iter().enumerate() {
        if at > 0 && pending[at - 1].0 == *value {
            continue;
        }
        match state.polls.iter_mut().find(|(v, _)| v == value) {
            Some((_, n)) => *n += 1,
            None => state.polls.push((*value, 1)),
        }
    }
    let mut index = 0;
    let reads: Vec<(usize, Read)> = pending
        .iter()
        .enumerate()
        .map(|(at, (value, buffer))| {
            index = if at > 0 && pending[at - 1].0 == *value {
                index + 1
            } else {
                0
            };
            (index, state.read(*value, index, buffer))
        })
        .collect();
    let unfinished = reads.iter().position(|(_, read)| !read.finished);
    let cut = unfinished.map_or(pending.len(), |at| {
        pending
            .iter()
            .position(|(value, _)| *value == pending[at].0)
            .unwrap_or(at)
    });
    let held = unfinished.map(|_| pending[cut].0.saturating_sub(1));
    let scanned = match state.reads {
        Reads::UntilUnfinished => unfinished.unwrap_or(pending.len()),
        _ => pending.len(),
    };
    for at in 0..scanned {
        let (value, buffer) = &pending[at];
        let (index, read) = reads[at];
        let last = pending.get(at + 1).is_none_or(|(next, _)| next != value);
        let counted = match state.reads {
            Reads::Fence => false,
            Reads::Last => last,
            Reads::Every | Reads::UntilUnfinished => true,
        };
        if counted && read.failed && !state.reported.contains(&(*value, index)) {
            state.reported.push((*value, index));
            let of = pending.iter().filter(|(other, _)| other == value).count();
            let poll = state.poll(*value);
            let thread = state.threads.iter().find(|(at, _)| at == value);
            let thread = thread.map(|(_, thread)| *thread);
            state.failed.push(Failed {
                value: *value,
                index,
                of,
                poll,
                label: buffer.label().map(|label| label.to_string()),
                error: describe(buffer),
                thread,
            });
        }
    }
    state.reported.retain(|(value, _)| pending_value(value));
    state.planted.retain(|(value, _)| pending_value(value));
    state.threads.retain(|(value, _)| pending_value(value));
    (&pending[..cut], held)
}

pub(super) fn push(
    fence: &Fence,
    queue: &ProtocolObject<dyn MTLCommandQueue>,
    buffers: &[&CommandBuffer],
    value: crate::FenceValue,
    last: &Retained<ProtocolObject<dyn MTLCommandBuffer>>,
) {
    let earlier = buffers.split_last().map_or(&[][..], |(_, earlier)| earlier);
    let mut pending = fence.pending_command_buffers.write();
    let mut state = fence.failed.0.lock();
    if let Some(planted) = state.armed.take() {
        for buffer in &planted {
            if let Some(raw) = queue.commandBufferWithUnretainedReferences() {
                raw.setLabel(Some(&NSString::from_str(&buffer.label)));
                raw.commit();
                pending.push((value, raw));
            }
        }
        state.planted.push((
            value,
            planted.into_iter().map(|buffer| buffer.statuses).collect(),
        ));
    }
    state.threads.push((value, std::thread::current().id()));
    pending.extend(earlier.iter().map(|buffer| (value, buffer.raw.clone())));
    pending.push((value, last.clone()));
    LAST.with(|at| at.set(value));
}

impl Device {
    pub fn take_failed(&self) -> Vec<Failed> {
        core::mem::take(&mut self.failed.0.lock().failed)
    }

    pub fn plant_next_submission(&self, buffers: Vec<PlantedBuffer>) {
        self.failed.0.lock().armed = Some(buffers);
    }

    pub fn plant_reads(&self, reads: Reads) {
        self.failed.0.lock().reads = reads;
    }
}
