//! Wrong-program switches used only by the proof binary. Public entry remains the crate root.

use crate::{
    ao, captures, cull, dof, fill, flare, held_items, local, local_tone, mirror, motion, shafts,
    surface, volumes, water,
};
use deep_gpu::counted::CountedView as _;

/// The wrong programs, each reachable only through the binary's `--planted`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    /// Depth cleared to 1, compared less, with a finite far plane at 10 km.
    pub forward_z: bool,
    /// #177's wrong HDR passes (hdr.wgsl's `plant`): 0 none.
    pub hdr: u32,
    /// #506: keep the preceding view's backdrop or mirror (see [`crate::Renderer::keep_first`]).
    pub keeps_backdrop: bool,
    pub keeps_mirror: bool,
    pub skips_cascades_prepare: bool,
    /// #2516: the main loop, uniform directions, or endpoints alone instead of visibility.
    pub ao: ao::Planted,
    pub clears_whole_target: bool,
    pub guard_passes_local_tone: bool,
    pub guard_refuses_dof: bool,
    pub lens: crate::lens_resample::Planted,
    pub motion: motion::Planted,
    /// #431: the emission target is the color target's excess over 1, never the emitted radiance.
    pub emission_thresholds_color: bool,
    pub normal_through_bias: bool,
    pub emission_through_bias: bool,
    pub hair_over_base: bool,
    pub slabs_unattenuated: bool,
    pub slabs_clear: bool,
    pub brush_reads_round: bool,
    pub emission_outside_coat: bool,
    pub emission_under_full_coat: bool,
    pub emission_dimmed_without_coat: bool,
    pub emission_target_undimmed: bool,
    pub final_emission_outside_coat: bool,
    pub catch: crate::path::CatchPlanted,
    pub flakes_as_published: bool,
    pub lamp_from_its_nearest_point: bool,
    pub lamp_on_the_base_alone: bool,
    pub final_ignores_rotation: bool,
    pub final_reflects_round: bool,
    pub final_refracts_round: bool,
    pub spread_64: bool,
    /// #458: the core velocity target leaves out an instancer's elements.
    pub instanced_skips_velocity: bool,
    /// #2657: `ensure_casters` makes nothing once either caster kind's pipeline exists.
    pub casters_once_any: bool,
    /// #2657: once the sway pass has run, no later frame records or submits it.
    pub sway_first_frame_only: bool,
    /// #458: the normal target leaves out an instancer's elements.
    pub instances_skip_normal: bool,
    /// #458: the output pass applies exposure after the tone map.
    pub exposure_after_tone_map: bool,
    /// #458: every position is uploaded as the world has it, never about the view's origin.
    pub absolute_positions: bool,
    /// #431: a material operator's `sample_grad` takes implicit derivatives.
    pub sample_grad_implicit: bool,
    pub flattening: deep_canvas_effects::check::Flattening,
    pub cull_ignores_offset_max: bool,
    pub ids_without_offset: bool,
    /// #431: the opaque scene's copy is taken after the see-through parts draw.
    pub backdrop_after_see_through: bool,
    /// The output pass encodes its result twice.
    pub encodes_twice: bool,
    /// The output pass writes the tone-mapped linear value unencoded.
    pub skips_encode: bool,
    /// Every batch encodes again every frame; nothing replays.
    pub encodes_every_frame: bool,
    /// A batch keeps replaying its old encoding after its draw key changed.
    pub replays_after_add: bool,
    /// #383: every frame adds a pass that keeps the GPU busy for at least 10 ms.
    pub slow_gpu_frame: bool,
    /// #854: the renderer and its pipelines are compiled in the first frame, not when the view
    /// opens.
    pub builds_on_first_frame: bool,
    /// #386: the upscale's wrong programs.
    pub upscale: surface::Planted,
    /// #386: outlines draw at the internal size, before the upscale.
    pub outlines_before_upscale: bool,
    /// #173: outlines draw into each window frame, before frame history's resolve.
    pub outlines_in_history: bool,
    /// #386: status outlines draw at the internal size, before the upscale.
    pub status_before_upscale: bool,
    /// #386: status outlines draw with no depth test.
    pub status_without_depth: bool,
    /// #421: a solid's front faces chosen without its world determinant's sign.
    pub winding_ignores_determinant: bool,
    /// #465: the flare's wrong programs.
    pub flare: flare::Planted,
    /// #2691: the mirror's wrong programs.
    pub mirror: mirror::Planted,
    /// #468: the depth of field's wrong programs.
    pub dof: dof::Planted,
    /// #971: the local tone map's wrong programs.
    pub local_tone: local_tone::Planted,
    /// #166: the water's wrong program.
    pub water: water::Planted,
    pub shafts: shafts::Planted,
    pub volumes: volumes::Planted,
    pub data_volume: crate::data_volume::Planted,
    /// #421: opaque solids submitted in an order that turns over each frame, ties left to the
    /// depth test.
    pub ties_by_submission: bool,
    pub ties_rank_on_set_change: bool,
    pub ties_new_map_each_frame: bool,
    /// #421: a spot's lumens spread over its cone, cd = lm ÷ 2π(1 − cos outer).
    pub spot_counts_cone: bool,
    /// #421: status outlines drawn through the tone map.
    pub status_before_tone_map: bool,
    /// #423: every mipmapped map sampled at anisotropy 1, so the mip follows the footprint's
    /// long axis.
    pub anisotropy_one: bool,
    /// #422: the shading core mixes metallic into one F0 before shading.
    pub premixed_metallic: bool,
    /// #422: the specular lobes lose single scattering's missing energy.
    pub uncompensated_lobe: bool,
    /// #422: only environment light is compensated.
    pub compensates_environment_only: bool,
    /// #422: every final target black.
    pub draws_black: bool,
    /// #422: the puffs aren't drawn.
    pub drops_clouds: bool,
    /// #422: a cascade's map reused while the scene's solid count holds.
    pub cascade_cache_keeps_stale: bool,
    pub key_shadow_keeps_stale: bool,
    /// #422: the environment prefiltered one roughness mip per frame from the session's first.
    pub prefilter_over_frames: bool,
    pub prefilter_fast_always: bool,
    pub atmosphere_tables_every_frame: bool,
    /// #503: a video background's frame prefiltered into the environment, keyed per frame.
    pub video_background_prefiltered: bool,
    pub hdr_sky_as_srgb8: bool,
    /// #1174: screen-size labels draw in the geometry pass at the internal size, before the
    /// upscale, as the base drew them.
    pub labels_before_upscale: bool,
    /// #425: each band of an item inside its margin keeps pixels by its own hash.
    pub band_masks_independent: bool,
    /// #424: an additive part writes depth; one draws without the depth test.
    pub add_writes_depth: bool,
    pub add_without_depth_test: bool,
    /// #424: the object-ID pass writes an element's place in its draw, not its stable ID; it
    /// writes a mask part's ID through the holes its cutoff leaves.
    pub ids_by_draw_position: bool,
    pub ids_ignore_mask: bool,
    /// #424: a cutaway clips the color pass alone, never the shadow passes.
    pub cuts_color_only: bool,
    pub probe_grid_no_visibility: bool,
    /// #1173: the geometry pass draws one sample a pixel, as the base drew it.
    pub single_sample: bool,
    /// #1173: each frame's resolve blends in half of the previous frame's.
    pub resolve_accumulates: bool,
    /// #486: a material operator that writes a lobe its material lacks turns the lobe on, compiled
    /// the first time a frame draws its part, never in the warm-up.
    pub missing_lobe_turned_on: bool,
    /// #428's and #481's shading plants as the shader's bits (scene3d.wgsl: `P_*`), 0 for none.
    pub lobes: u32,
    /// #446: the local maps' wrong programs.
    pub local: local::Planted,
    /// #1634: the fill lights' wrong programs.
    pub fill: fill::Planted,
    pub captures: captures::Planted,
    pub colored: crate::colored::Planted,
    /// #484: the cull's wrong programs.
    pub cull: cull::Plants,
    /// #484: the object-ID pass writes a row's place in the compacted list.
    pub ids_by_compacted_place: bool,
    /// #484: a batch draws the count its last frame's cull read back to the CPU.
    pub count_read_back: bool,
    /// #1637: the occlusion test reads the pyramid the previous frame's prepass built.
    pub pyramid_from_previous_frame: bool,
    /// #1637: the camera's occlusion test also culls the cascades' lists.
    pub occlusion_in_cascades: bool,
    /// #1637: the camera's occlusion test also culls the probes' captures.
    pub occlusion_in_probe_captures: bool,
    /// #1903: one bind group made for each item every frame.
    pub bind_group_per_item: bool,
    /// #1903: every item's transform, 64 bytes, uploaded every frame.
    pub uploads_every_transform: bool,
    /// #1903: the warm-up at check makes a pipeline for each item, keyed by item, not by feature set.
    pub warms_per_item: bool,
    pub texture_per_frame: bool,
    pub sampler_per_frame: bool,
    pub view_per_frame: bool,
    /// #537: a terrain overlay keeps the grid it holds when a frame seeks to another step.
    pub overlay_keeps_grid_on_seek: bool,
    pub cover_keeps_planar_uv: bool,
    pub triplanar_by_shaded_normal: bool,
    /// #1381: a terrain plate's horizon table is never read: nothing past the cascades shadows it
    /// and nothing occludes its sky.
    pub horizon_unbaked: bool,
    /// #1381: a terrain plate's sky occlusion from its slope alone, (1 + n.y) ÷ 2.
    pub occlusion_from_slope: bool,
    /// #290: the hidden view's wrong programs.
    pub hidden: crate::hidden::Planted,
    pub held: held_items::Planted,
    /// #3016: the mirror's view compiles its own pipelines, listed in a log of its own, as each
    /// renderer did before a scene's views shared them.
    pub mirror_compiles_own: bool,
    /// #3016: the mirror's view culls its lists by the view's camera, not its own.
    pub mirror_takes_view_cull: bool,
    /// #3016: a view inset's cascades are fitted to the view's camera, not its own.
    pub inset_takes_view_cascades: bool,
    /// #3016: each view starts and ends a turn of the shared caches at its own prepare, so past a
    /// bound what an earlier view drew this frame is freed when the last view didn't draw it.
    pub frees_by_last_turn: bool,
    /// #3016: the estimate counts the scene's maps once for each view that draws them.
    pub estimate_maps_per_view: bool,
    pub occluders_own_depth: bool,
    pub estimate_counts_occluders_depth: bool,
    /// #3507: the overdraw view's count of what the geometry pass shades leaves the depth test
    /// out.
    pub shaded_count_skips_depth_test: bool,
    pub cutout_spread: u32,
    pub skins: crate::skins::Planted,
    pub rays: crate::rays::Planted,
    pub cascade_2_bias_doubled: bool,
    pub tone_map_changed: bool,
    pub left_out_casts_nothing: bool,
}

impl Planted {
    pub(crate) fn cutout(&self, source: String) -> String {
        source.replace(
            "const CUTOUT_PLANT: u32 = 0u;",
            &format!("const CUTOUT_PLANT: u32 = {}u;", self.cutout_spread),
        )
    }

    pub(crate) fn per_frame(&self, d: &deep_gpu::counted::Wgpu, kept: &mut Option<wgpu::Texture>) {
        if self.texture_per_frame {
            texture(d);
        }
        if self.sampler_per_frame {
            d.create_sampler(&wgpu::SamplerDescriptor::default());
        }
        if self.view_per_frame {
            let kept = kept.get_or_insert_with(|| texture(d));
            kept.counted_view(&Default::default());
        }
    }
}

fn texture(d: &deep_gpu::counted::Wgpu) -> wgpu::Texture {
    d.create_texture(&wgpu::TextureDescriptor {
        label: Some("planted per frame"),
        size: wgpu::Extent3d {
            width: 4,
            height: 4,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8Unorm,
        usage: wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
    })
}
