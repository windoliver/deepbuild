use std::sync::Arc;

use deep_canvas_effects::interp::Image;
use deep_canvas_marks::look::Status;
use deep_canvas_scene3d::icons;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::samples::Blur;
use deep_canvas_scene3d::scene::{Assets, Labels, Outlines, Scene};
use deep_effects_render::blur;
use deep_effects_render::frame::Settings;
use serde_json::Value;

use crate::cuts::Cuts;
use crate::effects::{self, Seeding};
use crate::lod::{Chosen, Selection};
use crate::paint::Paint;
use crate::particles::{self, evaluate_with_meshes};
use crate::refusal::Refusal;
use crate::view3d_args::{self, Args};
use crate::{sea, status, Planted};

#[derive(Clone, Copy)]
pub(crate) struct Evaluate<'a> {
    pub(crate) written: &'a Value,
    pub(crate) assets: Assets<'a>,
    pub(crate) outlines: Outlines<'a>,
    pub(crate) planted: Option<Planted>,
}

impl Evaluate<'_> {
    pub(crate) fn at(
        &self,
        doc: &Value,
        t: i64,
        look: &Look3,
        labels: &mut Labels,
    ) -> Result<Scene, Value> {
        evaluate_with_meshes(
            (doc, self.written),
            t,
            look,
            labels,
            self.assets,
            self.outlines,
            self.planted,
        )
    }
}

pub(crate) struct Moments<'a> {
    pub(crate) evaluate: Evaluate<'a>,
    pub(crate) args: &'a Args,
    pub(crate) look: &'a Look3,
    pub(crate) composed: &'a Value,
    pub(crate) cuts: &'a Cuts,
    pub(crate) frame: &'a Scene,
    pub(crate) t: i64,
    pub(crate) azimuth: f64,
    pub(crate) marked: Vec<String>,
    pub(crate) paint: Option<&'a Paint>,
    pub(crate) edge_plant: Option<&'a str>,
    pub(crate) outlines: Option<(&'a Status, &'a [status::Binding])>,
    pub(crate) chosen: &'a Chosen,
}

impl Moments<'_> {
    pub(crate) fn in_look(
        &self,
        (frame, at): (i64, i64),
        look: &Look3,
        labels: &mut Labels,
    ) -> Result<Scene, Refusal> {
        let (doc, at) = self.cuts.at(frame, at, self.composed);
        let mut scene = self.evaluate.at(&doc, at, look, labels)?;
        let plants = |plant: Planted| self.evaluate.planted == Some(plant);
        if plants(Planted::DropsDispersion) {
            scene.plant_drops_dispersion();
        }
        icons::select(&mut scene, &self.marked);
        view3d_args::turn(&doc, &mut scene, at, self.azimuth)?;
        sea::plant(&mut scene, self.evaluate.planted);
        scene.texels.clone_from(&self.frame.texels);
        if let Some(paint) = self.paint {
            paint.lay(look, &mut scene)?;
        }
        if self.args.window.is_some() {
            scene.ground = self.frame.ground;
        }
        self.args.apply_cutaway(&mut scene, &doc)?;
        scene.plant_edges(
            plants(Planted::EdgesUnwelded),
            plants(Planted::EdgesSkipDepth),
            (self.edge_plant, labels.memo()),
        );
        Ok(scene)
    }

    pub(crate) fn at_time(&self, at: (i64, i64), labels: &mut Labels) -> Result<Scene, Refusal> {
        self.in_look(at, self.look, labels)
    }

    pub(crate) fn dressed<'b>(&'b self, look: &'b Look3) -> Moments<'b> {
        let marked = self.marked.clone();
        Moments {
            look,
            marked,
            ..*self
        }
    }

    pub(crate) fn outlined(&self, scene: &mut Scene) -> Result<(), Refusal> {
        if let Some((status, bindings)) = self.outlines {
            let drawn_in = (status, self.args.drawn_in);
            status::strokes(scene, drawn_in, bindings, &self.args.states)?;
        }
        Ok(())
    }

    pub(crate) fn moment(
        &self,
        (at, exclude): (i64, &[String]),
        selection: &Selection,
        labels: &mut Labels,
    ) -> Result<Scene, Refusal> {
        let mut scene = self.at_time((self.t, at), labels)?;
        selection.follow(&mut scene, self.chosen);
        self.outlined(&mut scene)?;
        blur::hold(&mut scene, self.frame, exclude);
        Ok(scene)
    }

    pub(crate) fn sides(
        &self,
        (half, exclude): (i64, &[String]),
        selection: &Selection,
        labels: &mut Labels,
    ) -> Result<(Scene, Scene), Refusal> {
        let open = self.moment((self.t - half, exclude), selection, labels)?;
        let close = self.moment((self.t + half, exclude), selection, labels)?;
        Ok((open, close))
    }

    pub(crate) fn over_the_shutter(
        &self,
        times: &[i64],
        blur: &Blur,
        selection: &Selection,
        labels: &mut Labels,
    ) -> Result<Vec<Scene>, Refusal> {
        let mut timed = Vec::with_capacity(times.len());
        for at in times {
            let mut scene = self.moment((*at, &blur.exclude), selection, labels)?;
            if self.evaluate.planted == Some(Planted::SamplerHoldsCamera) {
                scene.camera = self.frame.camera.clone();
            }
            timed.push(scene);
        }
        if !blur::moves(&timed, blur.adaptive) {
            timed.clear();
        }
        Ok(timed)
    }

    pub(crate) fn effects(
        &self,
        scene: &Scene,
        (json, look): (&Value, &Look3),
        t: f64,
        dirt: Option<&Arc<Image>>,
    ) -> Result<Settings, Refusal> {
        let (args, planted, item) = (self.args, self.evaluate.planted, Seeding::Item);
        let seed = deep_canvas::document::seed(&args.doc);
        let mut settings = effects::settings(scene, json, look, &args.selection, t, seed, item);
        particles::frame(&mut settings, &args.doc, scene, t, &args.call, planted)?;
        particles::effects(&mut settings, &args.doc, scene, t, planted, item)?;
        if let Some(dirt) = dirt {
            settings.dirt = Some(dirt.clone());
        }
        Ok(settings)
    }
}
