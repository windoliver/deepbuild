//! #551: a live world as a match's copy steps it (canvas primitives: Net: rollback): its whole
//! state as a rollback checkpoint takes it at a match step, restored with the steps it had run
//! then, and its deep hash, which the copy's full-state hash folds in; #280: its bodies'
//! positions, which net.feel's correction distance reads.

use super::*;

impl Live {
    /// The whole world now, as the backend checkpoints it.
    pub fn checkpoint(&self) -> Checkpoint {
        self.b.checkpoint()
    }

    /// The world as `c` holds it, `steps` steps run.
    pub fn restore(&mut self, c: &Checkpoint, steps: u64) -> Result<(), Value> {
        self.b
            .restore(c)
            .map_err(|r| json!({"ok": false, "issues": [issue(&r)]}))?;
        self.steps = steps;
        Ok(())
    }

    pub fn raws(&self) -> Vec<occurrence::Raw> {
        self.b.occurrences()
    }

    pub fn bodies(&self) -> Vec<BodyState> {
        self.b.read().bodies
    }

    pub fn outputs_read(&self) -> BTreeSet<String> {
        let scene = self.scene.as_ref();
        scene.map_or_else(BTreeSet::new, Scene::outputs_read)
    }

    pub fn write_outputs(&mut self, t: i64, outputs: &[(String, Vec<Value>)]) -> Result<(), Value> {
        self.b.limp = None;
        let Some(scene) = &mut self.scene else {
            return Ok(());
        };
        let refused = |what| json!({"ok": false, "code": "physics_refused", "what": what});
        scene.write_outputs(t, outputs).map_err(refused)
    }

    pub fn keep(&mut self, rec: &mut crate::Recorder, step: i64) -> crate::Saved {
        let start = save_clock_ns();
        let mut saved = rec.keep(&mut self.b, step, self.steps);
        saved.save_ms = (save_clock_ns() - start) as f64 / 1e6;
        saved
    }

    pub fn back(&mut self, rec: &mut crate::Recorder, step: i64) -> Option<Result<(), Value>> {
        let restored = rec.back(&mut self.b, step)?;
        Some(match restored {
            Ok(steps) => {
                self.steps = steps;
                Ok(())
            }
            Err(r) => Err(json!({"ok": false, "issues": [issue(&r)]})),
        })
    }

    pub fn awake(&self) -> Vec<String> {
        self.b.awake_ids()
    }

    /// The deep hash of the world's whole state now.
    pub fn deep_hash(&self) -> String {
        golden::deep_hash(&self.b.checkpoint().state)
    }

    /// #280: each of `bodies`' positions now, as the last step left them; none for a body the
    /// world doesn't hold.
    pub fn positions(&self, bodies: &[String]) -> Vec<Option<[f64; 3]>> {
        let state = self.b.read();
        let at = |id: &String| state.bodies.iter().find(|b| &b.id == id).map(|b| b.pos);
        bodies.iter().map(at).collect()
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn save_clock_ns() -> u64 {
    deep_cpu_time::thread_ns()
}

#[cfg(target_arch = "wasm32")]
fn save_clock_ns() -> u64 {
    0
}
