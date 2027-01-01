use serde_json::Value;

#[cfg(feature = "test-meter")]
use crate::allocations;
use crate::{
    answered, budget, calibrate, columns, compare, compile, conformance, effects, envelope, film,
    fix, frames, full_lane, golden, guard, host, interp_suite, live, marks2d_call, opframe, parity,
    particles, passes, plugin, records, refused, relation, seam, simplify, steps_ref, textures,
    timing, tone, trails, validation, view3d_args, view_rectangle, worker::Worker, App,
};

impl App {
    pub(super) fn call(&mut self, out: &str, call: &Value) -> Value {
        self.worker
            .serve(call["call"].as_str().unwrap_or("unknown"));
        if let Some(stopped) = stopped(&self.worker) {
            return stopped;
        }
        let reply = self.dispatch(out, call);
        stopped(&self.worker).unwrap_or(reply)
    }

    fn dispatch(&mut self, out: &str, call: &Value) -> Value {
        match call["call"].as_str() {
            Some("frames") => frames::call(self, out, call),
            Some("surface") => self.surface(),
            Some("resources") => self.resources(),
            Some("gpu_counts") => self.gpu_counts(),
            Some("health") => self.health(),
            Some("buffer") => self.buffer(call),
            Some("conformance") => conformance::call(self, out, call),
            Some("render") => frames::render(self, out, call),
            Some("compile") => compile::call(self, call),
            Some("lose_device") => compile::lose_device(self),
            Some("release_job") => compile::release_job(self),
            Some("gated") => seam::gated(self, call),
            Some("seam_suite") => seam::seam_suite(self, out, call),
            Some("validate") => validation::validate(self, out, call),
            Some("check_render") => validation::check_render(self, call),
            Some("compare") => compare::compare(self, call),
            Some("declare_dark") => compare::declare(self, call),
            Some("decisions") => compare::decisions(self),
            Some("plugin") => plugin::call(self, out, call),
            Some("view3d") => view3d_args::call(self, out, call),
            Some("final_sampler") => crate::finals::sampler(self, out, call),
            Some("final_lobe") => crate::finals::lobe(self, out, call),
            Some("final_guiding") => crate::finals::guiding_probe(self, out, call),
            Some("final_manifold") => crate::finals::manifold::call(self, out, call),
            Some("material_albedo") => crate::truth::albedo(self, call),
            Some("seed_noise") => crate::truth::noise(call),
            Some("medium") => crate::medium::call(self, out, call),
            Some("medium_reference") => crate::medium::reference(self, out, call),
            Some("light_inputs") => crate::probes::light_inputs(self, out, call),
            Some("sdf_inputs") => crate::probes::sdf_inputs(out, call),
            Some("relation") => relation::call(self, out, call),
            Some("shade_agree") => answered(crate::shade_agree::run(self, out, call)),
            Some("view_rectangle") => answered(view_rectangle::run(self, out, call)),
            Some("full_lane") => full_lane::call(self, out, call),
            Some("particles") => particles::call(self, out, call),
            Some("trail") => trails::call(self, out, call),
            Some("simplify") => answered(simplify::run(out, call, self.planted)),
            Some("merge") => answered(crate::merge::run(out, call, self.planted)),
            Some("material_at") => crate::material_at::call(call),
            Some("workers") => textures::workers(self),
            Some("probe") => crate::mesh_probe::call(self, call),
            Some("tone") => tone::call(self, out, call),
            Some("host") => {
                effects::authored::assets(call);
                answered(host::run(self, out, call))
            }
            Some("guard") => answered(guard::run(self, out, call)),
            Some("operators") => effects::operators(self),
            Some("calibrate") => calibrate::calibrate(self, call),
            Some("reference") => effects::reference(self, out, call),
            Some("check_operator") if opframe::wants(call) => opframe::call(self, out, call),
            Some("check_operator") => effects::check_operator(self, out, call),
            Some("op") => effects::op(self, call),
            Some("columns") => columns::call(self, call),
            Some("exact") => effects::exact(self, out),
            Some("cross_gpu") => effects::cross_gpu(self, call),
            Some("index_record") => records::index_record(self, out, call),
            Some("cross_index") => records::cross_index(call),
            Some("op_table") => steps_ref::op_table(),
            Some("steps_reference") => steps_ref::steps_reference(self, out),
            Some("interp_suite") => interp_suite::call(self, call),
            Some("golden") => golden::golden(self, out, call),
            Some("decide") => golden::decide(self, out, call),
            Some("live") => {
                effects::authored::assets(call);
                live::call(self, out, call)
            }
            #[cfg(feature = "test-faults")]
            Some("raise_errors") => self.raise_errors(call),
            Some("live_frame") => parity::live_frame(self, out, call),
            Some("layers") => marks2d_call::layers(self, out, call),
            Some("window2d") => marks2d_call::window2d(self, out, call),
            Some("vello_gpu") => marks2d_call::vello_gpu(self),
            Some("renderer2d") => marks2d_call::renderer2d(),
            Some("frames2d") => marks2d_call::frames2d(self, call),
            Some("spike2d") => marks2d_call::spike2d(self, out, call),
            Some("film2d") => film::film2d(self, out, call),
            Some("canonical") => live::canonical(self, out, call),
            Some("frame_budget") => budget::call(self, call),
            Some("envelope") => envelope::call(self, out, call),
            Some("envelope_counts") => envelope::counts(self, call),
            Some("envelope_opens") => envelope::opens(self, call),
            Some("budget_fix") => answered(fix::run(self, out, call)),
            Some("adapter") => timing::adapter(self),
            Some("tick") => timing::tick(self, call),
            Some("save_frame") => crate::saved_frame::save(self, out, call),
            Some("replay_frame") => crate::saved_frame::replay(self, out, call),
            Some("passes") => passes::passes(),
            Some("kept_targets") => crate::kept::call(self),
            Some("footprint") => {
                serde_json::json!({"reading": deep_gpu::footprint::read(deep_gpu::footprint::SYSTEM).json()})
            }
            Some("test_adapter") => crate::pass_trail::test_adapter(self, call),
            Some("pass_fixture") => passes::fixture(self, call),
            #[cfg(feature = "test-meter")]
            Some("allocate") => allocations::allocate(self, call),
            #[cfg(feature = "test-meter")]
            Some("release") => allocations::release(self, call),
            _ => refused("bad_input", "unknown call"),
        }
    }
}

pub(crate) fn stopped(worker: &Worker) -> Option<Value> {
    if let Some(expired) = deep_gpu::wait::first_expired() {
        return Some(refused("wait_expired", expired));
    }
    worker.dead().map(|why| refused("render_thread", why))
}
