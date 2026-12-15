use std::collections::BTreeMap;
use std::sync::Arc;

use deep_canvas_effects::interp::{self, Val};
use serde_json::Value;

use crate::glow::{self, Run};
use crate::handoff::Settings;
use crate::runner::Runner;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Of {
    Grid,
    Shadow([f64; 16]),
    Spark(usize, u32),
    Emit(usize),
    Haze(usize),
    Selection([u64; 16], u32),
    Edges,
    Glow,
}

type Params = BTreeMap<String, Value>;
type Roles = BTreeMap<String, [f64; 3]>;

struct Held {
    runner: Arc<Runner>,
    of: Of,
    glow: u64,
    values: BTreeMap<String, Val>,
}

struct Glow {
    size: [u32; 2],
    overlay: bool,
    runs: Vec<Run>,
    params: Params,
    generation: u64,
}

#[derive(Default)]
pub(crate) struct Uniforms {
    held: Vec<Option<Held>>,
    next: usize,
    last: Settings,
    glow: Option<Glow>,
    generation: u64,
}

fn source(of: Of, s: &Settings) -> Option<(Option<&Params>, &Roles)> {
    Some(match of {
        Of::Grid => (s.grid.as_ref(), &s.roles),
        Of::Shadow(_) => (s.shadow.as_ref().map(|(p, _)| p), &s.roles),
        Of::Spark(i, _) => (Some(&s.sparks.get(i)?.params), &s.roles),
        Of::Emit(i) => {
            let e = s.emits.get(i)?;
            (Some(&e.params), &e.roles)
        }
        Of::Haze(i) => (Some(&s.hazes.get(i)?.params), &s.roles),
        Of::Edges => (s.edges.as_ref(), &s.roles),
        Of::Selection(..) | Of::Glow => (None, &s.roles),
    })
}

fn with(params: Option<&Params>, name: &str, value: Value) -> Params {
    let mut params = params.cloned().unwrap_or_default();
    params.insert(name.into(), value);
    params
}

impl Uniforms {
    pub(crate) fn begin(&mut self) {
        self.next = 0;
    }

    pub(crate) fn end(&mut self, settings: Settings) {
        self.held.truncate(self.next);
        self.next = 0;
        self.last = settings;
    }

    pub(crate) fn glow(
        &mut self,
        size: [u32; 2],
        overlay: bool,
        now: &Settings,
    ) -> Option<Vec<Run>> {
        let bloom = now.bloom.as_ref()?;
        let same =
            |g: &&Glow| g.size == size && g.overlay == overlay && now.bloom == self.last.bloom;
        if let Some(g) = self.glow.as_ref().filter(same) {
            return Some(g.runs.clone());
        }
        let (runs, mut params) = glow::chain(size, bloom);
        if overlay {
            params.insert("bloom.overlay".into(), Value::from(1.0));
        }
        self.generation += 1;
        self.glow = Some(Glow {
            size,
            overlay,
            runs: runs.clone(),
            params,
            generation: self.generation,
        });
        Some(runs)
    }

    pub(crate) fn values(
        &mut self,
        runner: &Arc<Runner>,
        of: Of,
        now: &Settings,
    ) -> &BTreeMap<String, Val> {
        let place = self.next;
        self.next += 1;
        if self.held.len() <= place {
            self.held.resize_with(place + 1, || None);
        }
        let glow = self.glow.as_ref().map_or(0, |g| g.generation);
        let same = self.held[place].as_ref().is_some_and(|h| {
            Arc::ptr_eq(&h.runner, runner)
                && h.of == of
                && (of != Of::Glow || h.glow == glow)
                && source(of, now) == source(of, &self.last)
        });
        if !same {
            let values = self.converted(runner, of, now);
            self.held[place] = Some(Held {
                runner: runner.clone(),
                of,
                glow,
                values,
            });
        }
        &self.held[place].as_ref().expect("held above").values
    }

    fn converted(&self, runner: &Runner, of: Of, now: &Settings) -> BTreeMap<String, Val> {
        let checked = &runner.compiled.checked;
        let (params, roles) = source(of, now).expect("a pass of this frame's settings");
        match of {
            Of::Shadow(light) => {
                let params = with(params, "light.clip", Value::from(light.to_vec()));
                interp::inputs(checked, &params, roles)
            }
            Of::Spark(_, offset) => {
                let params = with(params, "particles.offset", Value::from(offset));
                interp::inputs(checked, &params, roles)
            }
            Of::Selection(bits, width) => {
                let params = BTreeMap::from([
                    ("selection.bits".to_string(), Value::from(bits.to_vec())),
                    ("selection.width".to_string(), Value::from(width)),
                ]);
                interp::inputs(checked, &params, roles)
            }
            Of::Glow => {
                let glow = self.glow.as_ref().expect("a glow planned this frame");
                interp::inputs(checked, &glow.params, roles)
            }
            Of::Grid | Of::Emit(_) | Of::Haze(_) | Of::Edges => {
                interp::inputs(checked, params.expect("its params"), roles)
            }
        }
    }
}
