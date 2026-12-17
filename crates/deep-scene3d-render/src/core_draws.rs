use crate::{motion, rect, targets, Renderer};

#[allow(clippy::type_complexity)]
pub(crate) struct CoreDraws {
    velocity: Option<(motion::TargetFrame, wgpu::TextureView)>,
    emission: Option<(targets::EmissionFrame, wgpu::TextureView)>,
    normal: Option<(targets::NormalFrame, wgpu::TextureView)>,
    depth: wgpu::TextureView,
    places: Vec<rect::Place>,
}

impl CoreDraws {
    pub(crate) fn record(&self, encoder: &mut wgpu::CommandEncoder) {
        if let Some((f, view)) = &self.velocity {
            f.record(encoder, view, &self.depth);
        }
        if let Some((f, view)) = &self.emission {
            f.record(encoder, view, &self.depth);
        }
        if let Some((f, view)) = &self.normal {
            f.record(encoder, view, &self.depth);
        }
        for p in &self.places {
            p.record(encoder);
        }
    }
}

impl Renderer {
    pub(crate) fn core_draws(&self) -> Option<CoreDraws> {
        let t = self.targets.as_ref()?;
        let [velocity, emission, normal] = self.core.drawn();
        let velocity = self.velocity_frame.clone().zip(velocity);
        let emission = self.emission_frame.clone().zip(emission);
        let normal = self.normal_frame.clone().zip(normal);
        let places = t.drawn.at.map_or(Vec::new(), |at| self.core.places(at));
        (velocity.is_some() || emission.is_some() || normal.is_some()).then(|| CoreDraws {
            velocity,
            emission,
            normal,
            depth: t.drawn.core_depth().clone(),
            places,
        })
    }
}
