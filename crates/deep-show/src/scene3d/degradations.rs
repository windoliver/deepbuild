use std::sync::atomic::Ordering;
use std::sync::Mutex;

use deep_gpu::degradations::{self, absent, Finished, Row};
use deep_gpu::seam::{self, Startup};
use serde_json::Value;

use super::Gpu3;
use crate::hub::Hub;
use crate::probe::Probes;

pub(super) const NEVER_RECORDED: &str = "fallback_never_recorded";
const CLEARED_BEFORE_FINISH: &str = "fallback_list_cleared_before_finish";
const PROCESS_WIDE: &str = "fallback_list_process_wide";
const ENCODE_NEVER_RECORDED: &str = "encode_fallback_never_recorded";
pub(crate) const PLANTED: &[&str] = &[
    NEVER_RECORDED,
    CLEARED_BEFORE_FINISH,
    PROCESS_WIDE,
    ENCODE_NEVER_RECORDED,
];

// fixed: the features the --withhold start arguments name
static WITHHELD: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());

pub(crate) fn withhold(feature: &str) -> Result<(), ()> {
    let row = seam::row(feature).ok_or(())?;
    WITHHELD
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .push(row.feature);
    Ok(())
}

pub(crate) fn none(reply: &mut serde_json::Map<String, Value>) {
    reply.extend(Finished::default().fields());
}

pub(super) fn startup() -> Startup {
    Startup {
        withhold: WITHHELD.lock().unwrap_or_else(|e| e.into_inner()).clone(),
        ..Startup::default()
    }
}

impl Gpu3 {
    pub(super) fn touch(&self) {
        self.touched.store(true, Ordering::Relaxed);
    }

    pub(super) fn fell_back(&mut self) {
        self.touch();
        if self.records && self.renderer.pancaked() {
            if let Some(row) = seam::row("depth_clip_control") {
                degradations::record(absent(row, false));
            }
        }
    }

    fn begin_render(&mut self, records: bool) {
        self.records = records;
        self.touched.store(false, Ordering::Relaxed);
    }

    fn absent(&self) -> Vec<Row> {
        match self.touched.swap(false, Ordering::Relaxed) {
            true => degradations::of(&self.gpu),
            false => Vec::new(),
        }
    }
}

impl Hub<'_> {
    fn planted_list(&self, name: &str) -> bool {
        self.scenario.module_planted.as_deref() == Some(name)
    }

    pub(crate) fn begin_render(&mut self) {
        if !(self.planted_list(PROCESS_WIDE) && degradations::is_open()) {
            degradations::open();
        }
        let records = !self.planted_list(NEVER_RECORDED);
        if let Some(gpu) = self.gpu3.as_mut().and_then(Option::as_mut) {
            gpu.begin_render(records);
        }
    }

    pub(crate) fn fell_back(&self, row: Row) {
        if !self.planted_list(NEVER_RECORDED) && !self.planted_list(ENCODE_NEVER_RECORDED) {
            degradations::record(row);
        }
    }

    pub(crate) fn finish_render(&mut self, mut derived: Vec<Row>) -> Finished {
        if self.planted_list(CLEARED_BEFORE_FINISH) {
            degradations::clear();
        }
        let capture = match self.planted_list(PROCESS_WIDE) {
            true => degradations::peek(),
            false => degradations::take(),
        };
        if let Some(gpu) = self.gpu3.as_ref().and_then(Option::as_ref) {
            derived.extend(gpu.absent());
        }
        capture.finish(derived)
    }

    pub(crate) fn end_render(&mut self, receipt: Option<&mut Value>, derived: Vec<Row>) {
        let done = self.finish_render(derived);
        if let Some(receipt) = receipt {
            done.into(receipt);
        }
    }

    pub(crate) fn listed(&mut self, mut shown: super::Shown) -> super::Shown {
        shown.listed = Some(self.finish_render(Vec::new()));
        shown
    }

    pub(crate) fn render_back_3d(
        &mut self,
        session: &str,
        rev: u64,
        shown: &Value,
        t: i64,
        size: Option<[u16; 2]>,
        probes: &Probes,
    ) -> Value {
        self.begin_render();
        let mut reply = self.drawn_back_3d(session, rev, shown, t, size, probes);
        self.end_render(
            (reply["outcome"] == "presented").then_some(&mut reply),
            Vec::new(),
        );
        reply
    }
}
