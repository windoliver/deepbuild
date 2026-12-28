use std::sync::Arc;

use deep_effects_render::docops::Times;

use super::Timer;

pub(super) struct LiveTimes<'a> {
    pub(super) timer: &'a mut Timer,
    pub(super) session: usize,
}

impl Times for LiveTimes<'_> {
    fn start(&mut self, mark: &Arc<str>, _: &mut wgpu::CommandEncoder) -> Option<usize> {
        self.timer.start(mark.clone(), self.session)
    }
    fn render(&self, i: Option<usize>) -> Option<wgpu::RenderPassTimestampWrites<'_>> {
        self.timer.writes(i)
    }
    fn compute(&self, i: Option<usize>) -> Option<wgpu::ComputePassTimestampWrites<'_>> {
        self.timer
            .writes(i)
            .map(|w| wgpu::ComputePassTimestampWrites {
                query_set: w.query_set,
                beginning_of_pass_write_index: w.beginning_of_pass_write_index,
                end_of_pass_write_index: w.end_of_pass_write_index,
            })
    }
    fn end(&mut self, i: Option<usize>, _: &mut wgpu::CommandEncoder) {
        self.timer.end(i);
    }
}

impl deep_scene3d_render::Clock for LiveTimes<'_> {
    fn timed(
        &mut self,
        label: &str,
        encoder: &mut wgpu::CommandEncoder,
        record: &mut dyn FnMut(
            &mut wgpu::CommandEncoder,
            Option<wgpu::RenderPassTimestampWrites<'_>>,
        ),
    ) {
        let i = self.timer.start(label, self.session);
        record(encoder, self.timer.writes(i));
        self.timer.end(i);
    }
}
