//! A `view3d` or `host` call's session on the render thread (issues #378, #382): one GPU-layer
//! view drawing scene3d through the shipped effects and, where status can show, the status stage
//! after the finish; and one frame drawn into a free slot, its bytes and targets read back.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use deep_canvas_effects::interp::Image;
use deep_canvas_scene3d::light;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Scene;
use deep_effects_render::frame::{self as fx, Effects};
use deep_gpu::device::Backend;
use deep_gpu::encode::Pool;
use deep_gpu::failed::{PlantedBuffer, Status};
use deep_gpu::stamps::resolve_after_passes;
use deep_gpu::surface::Path;
use deep_gpu::view::{Config, Ui, View};
use deep_scene3d_render::held_items::Planted as Held;
use deep_scene3d_render::status::{self, SharedStage, Stage};
use deep_scene3d_render::surface::{Surface, Upscale};
use deep_scene3d_render::{Counts, Module3, Planted as Planted3, Profiler};
use serde_json::{json, Value};

use crate::worker::{Scene3Session, Worker, SLOTS, WORKERS};
use crate::{effects, refused, App, Planted};

const SAMPLE_FAILS: &str = "sample_fails_on_the_gpu";
pub(crate) const PLANTED: [&str; 65] = [
    SAMPLE_FAILS,
    "shafts_ignore_shadow",
    "shafts_offset_from_frames_drawn",
    "probe_key_influence_only",
    "probe_key_omits_lights",
    "probe_capture_ignores_far",
    "probe_parallax_none",
    crate::particles::light_fn::BY_MAX,
    "cull_ignores_offset_max",
    "ids_without_offset",
    "texture_per_frame",
    "sampler_per_frame",
    "view_per_frame",
    "mask_cutoff_fixed",
    "mask_spread_by_level",
    "mask_hash_by_pixel",
    deep_scene3d_render::skins::PLANTED[0],
    deep_scene3d_render::skins::PLANTED[1],
    deep_scene3d_render::skins::PLANTED[2],
    deep_scene3d_render::skins::strands::PLANTED[0],
    deep_scene3d_render::skins::strands::PLANTED[1],
    crate::view3d::budget_notices::FALLBACK_EVERY_FRAME[0],
    deep_scene3d_render::skins::strands::PLANTED[2],
    deep_scene3d_render::sss::PLANTED,
    crate::view3d::budget_notices::FALLBACK_EVERY_FRAME[1],
    deep_scene3d_render::skins::strands::PLANTED[3],
    deep_scene3d_render::skins::strands::PLANTED[4],
    deep_scene3d_render::rays::PLANTED[0],
    deep_scene3d_render::rays::PLANTED[1],
    deep_scene3d_render::rays::PLANTED[2],
    deep_scene3d_render::rays::PLANTED[3],
    deep_scene3d_render::rays::PLANTED[4],
    deep_scene3d_render::rays::PLANTED[5],
    deep_scene3d_render::rays::PLANTED[6],
    deep_scene3d_render::rays::PLANTED[7],
    AUTO_BY_NAME,
    AUTO_UNNAMED_AS_HARDWARE,
    SNAPSHOT_KEY_OMITS_LIGHT,
    deep_scene3d_render::skins::UPLOADS_EVERY_ITEM,
    deep_scene3d_render::rays::PLANTED[8],
    deep_scene3d_render::rays::PLANTED[12],
    deep_scene3d_render::rays::PLANTED[13],
    deep_scene3d_render::rays::PLANTED[14],
    deep_scene3d_render::rays::PLANTED[15],
    deep_scene3d_render::rays::PLANTED[16],
    deep_scene3d_render::rays::PLANTED[17],
    deep_scene3d_render::rays::PLANTED[18],
    deep_scene3d_render::skins::PLANTED[3],
    deep_scene3d_render::skins::PLANTED[4],
    deep_scene3d_render::skins::PLANTED[5],
    deep_scene3d_render::skins::PLANTED[6],
    deep_scene3d_render::skins::PLANTED[7],
    deep_scene3d_render::skins::PLANTED[8],
    deep_scene3d_render::rays::PLANTED[9],
    deep_scene3d_render::rays::PLANTED[10],
    deep_scene3d_render::rays::PLANTED[11],
    KEEPS_WINDOW_AT_REST,
    LEAVES_OUT_DROPS_SHADOW_CASTERS,
    LEAVES_OUT_REACHES_MIRRORS,
    "water_reads_resolved_bed",
    Held::NAMED[0].0,
    Held::NAMED[1].0,
    Held::NAMED[2].0,
    Held::NAMED[3].0,
    Held::NAMED[4].0,
];

pub(crate) const AUTO_BY_NAME: &str = "auto_by_name";
pub(crate) const AUTO_UNNAMED_AS_HARDWARE: &str = "auto_unnamed_as_hardware";
pub(crate) const SNAPSHOT_KEY_OMITS_LIGHT: &str = "snapshot_key_omits_light";
pub(crate) const KEEPS_WINDOW_AT_REST: &str = "window_reuse_at_rest";
const LEAVES_OUT_DROPS_SHADOW_CASTERS: &str = "leaves_out_drops_shadow_casters";
const LEAVES_OUT_REACHES_MIRRORS: &str = "leaves_out_reaches_mirrors";

pub use deep_scene3d_render::status::lock;

pub(crate) fn previous_pose(p: Option<Planted>) -> bool {
    [19, 24, 25]
        .map(|i| Some(Planted::Named(PLANTED[i])))
        .contains(&p)
}

pub(crate) fn planted3(p: Option<Planted>) -> Planted3 {
    Planted3 {
        forward_z: p == Some(Planted::ForwardZ),
        hdr: match p {
            Some(Planted::ClipsAtOne) => 1,
            Some(Planted::ClipsAtHeadroom) => 2,
            Some(Planted::MovesToe) => 3,
            Some(Planted::StatusOverPaperWhite) => 4,
            _ => 0,
        },
        ao: match p {
            Some(Planted::Ao(a)) => a,
            Some(Planted::Named(n)) if n == crate::view_rectangle::PLANTED[1] => {
                deep_scene3d_render::ao::Planted::ScalesByTarget([0, 0])
            }
            _ => deep_scene3d_render::ao::Planted::None,
        },
        clears_whole_target: p == Some(Planted::Named(crate::view_rectangle::PLANTED[2])),
        guard_passes_local_tone: p == Some(Planted::Named(crate::view_rectangle::PLANTED[3])),
        guard_refuses_dof: p == Some(Planted::Named(crate::view_rectangle::PLANTED[4])),
        emission_thresholds_color: p == Some(Planted::EmissionThresholdsColor),
        normal_through_bias: p == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[0])),
        emission_through_bias: p == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[1])),
        hair_over_base: p == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[2])),
        slabs_unattenuated: p == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[3])),
        slabs_clear: p == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[4])),
        brush_reads_round: p == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[5])),
        emission_outside_coat: p == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[6])),
        emission_under_full_coat: p
            == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[7])),
        emission_dimmed_without_coat: p
            == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[8])),
        emission_target_undimmed: p
            == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[9])),
        final_emission_outside_coat: p
            == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[10])),
        final_ignores_rotation: p
            == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[11])),
        final_reflects_round: p == Some(Planted::Named(deep_scene3d_render::targets::PLANTED[12])),
        final_refracts_round: [13, 14]
            .map(|i| Some(Planted::Named(deep_scene3d_render::targets::PLANTED[i])))
            .contains(&p),
        instanced_skips_velocity: p == Some(Planted::InstancedSkipsVelocity),
        motion: match p {
            Some(Planted::VelocityTargetFourF32) => deep_scene3d_render::motion::Planted::FourF32,
            Some(Planted::VelocityTarget8bit) => deep_scene3d_render::motion::Planted::EightBit,
            _ => deep_scene3d_render::motion::Planted::None,
        },
        instances_skip_normal: p == Some(Planted::InstancesSkipNormalTarget),
        exposure_after_tone_map: p == Some(Planted::ExposureAfterToneMap),
        absolute_positions: p == Some(Planted::AbsoluteF32WorldPositions),
        sample_grad_implicit: p == Some(Planted::SampleGradImplicit),
        flattening: effects::operator_plants(p).1.flattening,
        cull_ignores_offset_max: p == Some(Planted::Named(PLANTED[7])),
        ids_without_offset: p == Some(Planted::Named(PLANTED[8])),
        backdrop_after_see_through: p == Some(Planted::BackdropAfterSeeThrough),
        encodes_twice: p == Some(Planted::EncodesTwice),
        skips_encode: p == Some(Planted::SkipsEncode),
        encodes_every_frame: p == Some(Planted::EncodesEveryFrame),
        replays_after_add: p == Some(Planted::ReplaysAfterAdd),
        slow_gpu_frame: p == Some(Planted::SlowGpuFrame),
        builds_on_first_frame: p == Some(Planted::CompilesOnFirstFrame),
        upscale: upscale_planted(p),
        outlines_before_upscale: p == Some(Planted::OutlinesBeforeUpscale),
        outlines_in_history: p == Some(Planted::OutlinesInHistory),
        status_before_upscale: p == Some(Planted::StatusBeforeUpscale),
        status_without_depth: p == Some(Planted::StatusWithoutDepth),
        winding_ignores_determinant: p == Some(Planted::WindingIgnoresDeterminant),
        water: deep_scene3d_render::water::Planted {
            foam_keeps_state: p == Some(Planted::WaterFoamKeepsState),
            calm_ignores_shore: p == Some(Planted::ShoreCalmIgnoresField),
            flow_single_phase: p == Some(Planted::WaterFlowSinglePhase),
            no_cone: matches!(
                p,
                Some(Planted::WaterBelowIorOne | Planted::WaterBelowSkyAtEveryAngle)
            ),
            tint_by_depth: p == Some(Planted::WaterBelowTintByDepth),
            planar_mirror: p == Some(Planted::WaterPlanarMirror),
            resolved_bed: p == Some(Planted::Named("water_reads_resolved_bed")),
        },
        flare: deep_scene3d_render::flare::Planted {
            fixed_ghosts: p == Some(Planted::FlareFixedGhosts),
            ignores_occlusion: p == Some(Planted::FlareIgnoresOcclusion),
        },
        shafts: deep_scene3d_render::shafts::Planted {
            ignores_shadow: p == Some(Planted::Named(PLANTED[0])),
            offset_from_frames_drawn: p == Some(Planted::Named(PLANTED[1])),
        },
        volumes: match p {
            Some(Planted::Named(name)) => deep_scene3d_render::volumes::Planted::of(name),
            _ => deep_scene3d_render::volumes::Planted::default(),
        },
        data_volume: match p {
            Some(Planted::Named(name)) => deep_scene3d_render::data_volume::Planted::of(name),
            _ => deep_scene3d_render::data_volume::Planted::default(),
        },
        mirror: deep_scene3d_render::mirror::Planted {
            halves_twice: p == Some(Planted::MirrorHalvesTwice),
            samples_full_frame: p == Some(Planted::MirrorSamplesFullFrame),
            leaves_out_as_its_camera: p == Some(Planted::Named(LEAVES_OUT_REACHES_MIRRORS)),
        },
        left_out_casts_nothing: p == Some(Planted::Named(LEAVES_OUT_DROPS_SHADOW_CASTERS)),
        dof: deep_scene3d_render::dof::Planted {
            linear_coc: p == Some(Planted::CocLinearInDistance),
            reads_shared_before_write: p == Some(Planted::DofReadsSharedBeforeWrite),
        },
        local_tone: deep_scene3d_render::local_tone::Planted {
            edge_blind: p == Some(Planted::LocalBaseIgnoresEdges),
            fixed_levels: p == Some(Planted::LocalPyramidFixedLevels),
        },
        ties_by_submission: p == Some(Planted::TiesBySubmission),
        ties_rank_on_set_change: p == Some(Planted::TiesRankOnSetChange),
        spot_counts_cone: p == Some(Planted::SpotCountsCone),
        status_before_tone_map: p == Some(Planted::StatusBeforeToneMap),
        labels_before_upscale: p == Some(Planted::LabelsBeforeUpscale),
        band_masks_independent: p == Some(Planted::BandMasksIndependent),
        anisotropy_one: p == Some(Planted::AnisotropyOne),
        premixed_metallic: p == Some(Planted::PremixedMetallic),
        uncompensated_lobe: p == Some(Planted::UncompensatedLobe),
        compensates_environment_only: p == Some(Planted::CompensatesEnvironmentOnly),
        draws_black: p == Some(Planted::DrawsBlack),
        drops_clouds: p == Some(Planted::DropsClouds),
        cascade_cache_keeps_stale: p == Some(Planted::CascadeCacheKeepsStale),
        prefilter_over_frames: p == Some(Planted::PrefilterOverFrames),
        prefilter_fast_always: p == Some(Planted::Named("prefilter_fast_always")),
        atmosphere_tables_every_frame: p == Some(Planted::Named("atmosphere_tables_every_frame")),
        video_background_prefiltered: p == Some(Planted::VideoBackgroundPrefiltered),
        add_writes_depth: p == Some(Planted::AddWritesDepth),
        add_without_depth_test: p == Some(Planted::AddWithoutDepthTest),
        ids_by_draw_position: p == Some(Planted::IdsByDrawPosition),
        overlay_keeps_grid_on_seek: p == Some(Planted::OverlayKeepsGridOnSeek),
        cover_keeps_planar_uv: p == Some(Planted::CoverKeepsPlanarUv),
        triplanar_by_shaded_normal: p == Some(Planted::TriplanarByShadedNormal),
        horizon_unbaked: p == Some(Planted::TerrainNoHorizonBake),
        occlusion_from_slope: p == Some(Planted::TerrainOcclusionFromSlope),
        ids_ignore_mask: p == Some(Planted::IdsIgnoreMask),
        hidden: deep_scene3d_render::hidden::Planted {
            draws_visible: p == Some(Planted::HiddenViewDrawsWhereVisible),
            stacks_layers: p == Some(Planted::HiddenViewWithoutOwnDepth),
            writes_ids: p == Some(Planted::HiddenViewWritesIds),
            after_status: p == Some(Planted::HiddenViewAfterStatus),
        },
        held: match p {
            Some(Planted::Named(name)) => Held::of(name),
            _ => Held::None,
        },
        cuts_color_only: p == Some(Planted::CutsColorOnly),
        probe_grid_no_visibility: p
            == Some(Planted::Named(deep_canvas_scene3d::bake::NO_VISIBILITY)),
        local: deep_scene3d_render::local::Planted {
            stale: p == Some(Planted::LocalMapStale),
            ignores_t: p == Some(Planted::LocalMapIgnoresT),
            any_t: p == Some(Planted::LocalMapRekeysOnAnyT),
            ignores_cut: p == Some(Planted::CutKeyOmitsPlanes),
            ies_peak: p == Some(Planted::IesPeakNormalized),
            unsnapped: p == Some(Planted::CascadeUnsnapped),
            no_reach: p == Some(Planted::CascadeNoPenumbraReach),
            noise_from_frame: p == Some(Planted::SoftNoiseFromFrame),
            filter_in_texels: p == Some(Planted::CascadeFilterInTexels),
            sun_acne: p == Some(Planted::SunShadowAcne),
            sun_dropped_grazing: p == Some(Planted::SunShadowDroppedAtGrazing),
            binds_first_sun: p == Some(Planted::Named(light::BINDS_FIRST_SUN)),
            swaps_shadow_ids: p == Some(Planted::Named(light::SWAPS_SHADOW_IDS)),
            tile_arrival_order: p == Some(Planted::TileArrivalOrder),
            tile_keeps_fixed_caps: p == Some(Planted::TileKeepsFixedCaps),
            tile_hysteresis: p == Some(Planted::TileHysteresis),
            tile_filter_in_texels: p == Some(Planted::TileFilterInTexels),
            tile_key_without_size: p == Some(Planted::TileKeyWithoutSize),
        },
        colored: deep_scene3d_render::colored::Planted::of(match p {
            Some(Planted::Named(n)) => Some(n),
            _ => None,
        }),
        captures: deep_scene3d_render::captures::Planted {
            influence_only: p == Some(Planted::Named(PLANTED[2])),
            omits_lights: p == Some(Planted::Named(PLANTED[3])),
            ignores_far: p == Some(Planted::Named(PLANTED[4])),
            parallax_none: p == Some(Planted::Named(PLANTED[5])),
        },
        fill: deep_scene3d_render::fill::Planted {
            top_32: p == Some(Planted::FillTop32),
            arrival_order: p == Some(Planted::ClusterArrivalOrder),
            cap_by_list_order: p == Some(Planted::ClusterCapByListOrder),
        },
        cull: deep_scene3d_render::cull::Plants {
            centers: p == Some(Planted::GpuCullByCenter),
            reversed: p == Some(Planted::CompactInReverse),
            row_as_element: p == Some(Planted::RowAsElement),
            occlusion_by_centre: p == Some(Planted::OcclusionByCentre),
            compact_writes_rows_plus_one: matches!(
                p,
                Some(Planted::Named(
                    "compact_rows_plus_one" | "draw_count_unbounded"
                ))
            ),
            draw_takes_count_unbounded: p == Some(Planted::Named("draw_count_unbounded")),
        },
        ids_by_compacted_place: p == Some(Planted::IdsByCompactedRow),
        count_read_back: p == Some(Planted::CountReadBack),
        pyramid_from_previous_frame: p == Some(Planted::PyramidFromPreviousFrame),
        occlusion_in_cascades: p == Some(Planted::OcclusionInCascades),
        occlusion_in_probe_captures: p == Some(Planted::OcclusionInProbeCaptures),
        // #428's and #481's shading plants, a bit each in scene3d.wgsl's order.
        lobes: [
            Planted::AbsorptionIgnoresThickness,
            Planted::TransmissionIgnoresRoughness,
            Planted::DispersionSamplesOnce,
            Planted::SpecularColorIgnored,
            Planted::IridescenceIgnoresThickness,
            Planted::DiffuseLambert,
            Planted::OrenNayarUncompensated,
            Planted::RetroreflectionIgnored,
            Planted::FlakesByPixel,
            // #481's.
            Planted::SubsurfaceAcrossParts,
            Planted::SubsurfaceAddsToDiffuse,
            // #486's.
            Planted::LobeOutputScalesField,
            Planted::OcclusionScalesDirect,
            Planted::BumpIgnoresHandedness,
            Planted::CoatNormalBendsBase,
            // #485's.
            Planted::LightDropsFresnel,
            Planted::AmbientAddsNz,
            Planted::LoopShadowOne,
            Planted::LoopCallsCutLights,
            Planted::LoopWorldNormal,
            Planted::LoopViewAway,
        ]
        .iter()
        .position(|q| p == Some(*q))
        .map_or(0, |i| 16 << i)
            // #458's, above #1381's bit: scene3d.wgsl's `P_SUM_CLAMPED` and the two after it, then
            // #2054's `P_WINDOW_SQUARED`.
            | [
                Planted::LightSumClamped,
                Planted::ShadesByLocalTangent,
                Planted::ShadowBrightens,
                Planted::LightWindowSquared,
            ]
            .iter()
            .position(|q| p == Some(*q))
            .map_or(0, |i| (1 << 26) << i),
        cutout_spread: PLANTED[12..15]
            .iter()
            .position(|&q| p == Some(Planted::Named(q)))
            .map_or(0, |k| k as u32 + 1),
        cascade_2_bias_doubled: p == Some(Planted::ShadowBiasDoubledCascade2),
        tone_map_changed: p == Some(Planted::ToneMapChanged),
        ..msaa_planted(p)
    }
}

/// #1173's wrong programs alone, which every scene3d render takes, the live window's and the
/// canonical ones too.
pub(crate) fn msaa_planted(p: Option<Planted>) -> Planted3 {
    Planted3 {
        single_sample: matches!(
            p,
            Some(
                Planted::SingleSampleTargets
                    | Planted::ClaimsMsaaOverSingleSample
                    | Planted::EnvironmentTextureRace
            )
        ),
        resolve_accumulates: p == Some(Planted::ResolveAccumulatesFrames),
        missing_lobe_turned_on: p == Some(Planted::MissingLobeTurnedOn),
        bind_group_per_item: p == Some(Planted::BindGroupPerItem),
        uploads_every_transform: p == Some(Planted::UploadsEveryTransform),
        warms_per_item: p == Some(Planted::WarmsPerItem),
        skins: deep_scene3d_render::skins::Planted {
            per_pass: p == Some(Planted::Named(PLANTED[15])),
            previous_palette: p == Some(Planted::Named(PLANTED[16])),
            tangent_xyz_only: p == Some(Planted::Named(PLANTED[17])),
            skin_roots: p == Some(Planted::Named(PLANTED[18])),
            previous_pose: previous_pose(p),
            drawn_16: p == Some(Planted::Named(PLANTED[21])),
            uploads_every_item: p == Some(Planted::Named(PLANTED[37])),
            steps_per_pass: p == Some(Planted::Named(PLANTED[39])),
            invalid_written: p == Some(Planted::Named(PLANTED[40])),
            unscaled: p == Some(Planted::Named(PLANTED[41])),
            after_skin: p == Some(Planted::Named(PLANTED[42])),
            unturned: p == Some(Planted::Named(PLANTED[43])),
            posed_bind: p == Some(Planted::Named(PLANTED[44])),
        },
        texture_per_frame: p == Some(Planted::Named(PLANTED[9])),
        sampler_per_frame: p == Some(Planted::Named(PLANTED[10])),
        view_per_frame: p == Some(Planted::Named(PLANTED[11])),
        skips_cascades_prepare: p == Some(Planted::Named(crate::liveview::SKIPS_CASCADES_PREPARE)),
        spread_64: p == Some(Planted::Named(PLANTED[22])),
        rays: match p {
            Some(Planted::Named(name)) => deep_scene3d_render::rays::Planted::named(name),
            _ => Default::default(),
        },
        ..Default::default()
    }
}

/// The upscale's wrong programs (#386).
pub fn upscale_planted(p: Option<Planted>) -> deep_scene3d_render::surface::Planted {
    deep_scene3d_render::surface::Planted {
        bilinear_only: p == Some(Planted::BilinearOnly),
        reads_previous_frame: p == Some(Planted::UpscaleReadsPreviousFrame),
        slow: p == Some(Planted::SlowUpscale),
    }
}

/// The session's handles the driver keeps.
pub struct Opened {
    pub ui: Ui,
    pub fx: Arc<Mutex<Effects>>,
    pub profiler: Option<Profiler>,
    /// The status stage, attached only where status can show.
    pub stage: Option<SharedStage>,
    /// #149: what a drawing look lays over this frame's surfaces.
    pub drawn: Arc<Mutex<crate::drawn::Frame3>>,
}

/// Opens the session: a view at `size` whose render module is scene3d with the effects between
/// geometry and output and, with `with_stage`, the status guard and the status colors after.
pub fn open(
    app: &mut App,
    size: [u32; 2],
    timings: bool,
    with_stage: bool,
) -> Result<Opened, Value> {
    open_on(&On::of(app), size, timings, with_stage)
}

/// [`open`] for a document whose composed operators (#429) the effects chain runs: their passes
/// are the view's from its first frame; with `first_sample`, its geometry pass draws one a pixel
/// (#173: under frame history's temporal upscale), and with `one_sample` every pass draws one.
pub fn open_doc(
    app: &mut App,
    size: [u32; 2],
    timings: bool,
    with_stage: bool,
    (doc, images): (&Value, BTreeMap<String, Image>),
    (first_sample, one_sample): (bool, bool),
) -> Result<Opened, Value> {
    let (options, planted) = effects::operator_plants(app.planted);
    let hooks = effects::operator_hooks(app.planted);
    let sky = holds_sky(doc);
    let doc = doc.clone();
    let linear = crate::relation::linear(app);
    let on = On::of(app);
    let sampling = (first_sample.then_some(1), one_sample, linear);
    let opened = open_with(&on, size, timings, with_stage, sampling, move |fx| {
        fx.op_doc = Some((doc, options, planted));
        fx.op_hooks = hooks;
        fx.op_images = images;
    })?;
    if sky {
        compile_sky(app)?;
    }
    Ok(opened)
}

fn holds_sky(doc: &Value) -> bool {
    doc["items"]
        .as_object()
        .is_some_and(|items| items.values().any(|item| item["kind"] == "sky@1"))
}

/// What a session runs on: the render thread, the handoff its slots take, the backend and the
/// planted program. The headless canvas worker has these and no app (#140).
pub struct On<'a> {
    pub worker: &'a Worker,
    pub path: Path,
    pub backend: Backend,
    pub planted: Option<Planted>,
}

impl On<'_> {
    pub fn of(app: &App) -> On<'_> {
        On {
            worker: &app.worker,
            path: app.decision.path,
            backend: app.backend,
            planted: app.planted,
        }
    }
}

/// [`open`] on `on`.
pub fn open_on(on: &On, size: [u32; 2], timings: bool, with_stage: bool) -> Result<Opened, Value> {
    open_with(
        on,
        size,
        timings,
        with_stage,
        (None, false, deep_scene3d_render::LINEAR),
        |_| {},
    )
}

fn open_with(
    on: &On,
    size: [u32; 2],
    timings: bool,
    with_stage: bool,
    (samples, one_sample, linear): (Option<u32>, bool, wgpu::TextureFormat),
    setup: impl FnOnce(&mut Effects) + Send + 'static,
) -> Result<Opened, Value> {
    let mut planted = planted3(on.planted);
    planted.single_sample |= one_sample;
    let reports_last_encoded = on.planted == Some(Planted::ReportsLastEncoded);
    let path = on.path;
    let fx_planted = effects::planted_fx(on.planted);
    let timings = timings && on.backend != Backend::Noop;
    let drawn3 = Arc::new(Mutex::new(crate::drawn::Frame3::default()));
    let opened3 = drawn3.clone();
    on.worker
        .run(move |state| -> Result<Opened, String> {
            let (module, shared) = Module3::new(planted);
            lock(&shared).linear = linear;
            if let Some(n) = samples {
                lock(&shared).samples = n;
            }
            // The shipped effects run between scene3d's geometry and its output (#380).
            let mut effects = Effects::new(Default::default(), fx_planted);
            setup(&mut effects);
            let fx = Arc::new(Mutex::new(effects));
            let drawn = crate::drawn::Post3::new(
                Box::new(fx::Shared(fx.clone())),
                drawn3.clone(),
                fx.clone(),
            );
            lock(&shared).post = Some(Box::new(drawn));
            let stage = if with_stage {
                let device = state.gpu.recover()?;
                let stage = Arc::new(Mutex::new(Stage::new(&device)));
                lock(&shared).after = Some(Box::new(status::Shared(stage.clone())));
                Some(stage)
            } else {
                None
            };
            let profiler = if timings {
                let p =
                    wgpu_profiler::GpuProfiler::new(&state.gpu.device().device, Default::default())
                        .map_err(|e| e.to_string())?;
                Some(Arc::new(Mutex::new(p)))
            } else {
                None
            };
            let config = Config {
                path,
                slots: SLOTS,
                size,
                upload_bytes_per_frame: 64 << 20,
            };
            let mut view = View::new(
                state.gpu.clone(),
                config,
                Box::new(module),
                Pool::new(WORKERS),
            )?;
            if reports_last_encoded {
                view.plant_reports_last_encoded();
            }
            let ui = view.ui();
            state.scene3d = Some(Scene3Session {
                view,
                shared,
                hdr: None,
                last: None,
            });
            Ok(Opened {
                ui,
                fx,
                profiler,
                stage,
                drawn: opened3,
            })
        })
        .map_err(|e| refused("no_session", e))
}

/// Sets the GPU surface the session's view draws through, compiling the upscale's pipelines
/// before its first frame below scale 1 (#386).
pub fn surface(app: &mut App, surface: Surface) -> Result<(), Value> {
    app.worker
        .run(move |state| -> Result<(), String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            lock(&s.shared).setup(&device, move |renderer, device| {
                renderer.surface = surface;
                if surface.scale < 1.0 && renderer.upscale.is_none() {
                    renderer.upscale = Some(Arc::new(Upscale::new(device)));
                }
            });
            Ok(())
        })
        .map_err(|e| refused("no_session", e))
}

/// What the session's next frame does with frame history (#173): with `frame`, it draws into a
/// layer of the window at `surface`'s scale, jittered by the frame's offset, lines and labels
/// after the resolve; without, it draws as any frame does through `surface`.
pub fn history(
    app: &mut App,
    frame: Option<deep_scene3d_render::history::Frame>,
    surface: Surface,
    size: [u32; 2],
) -> Result<(), Value> {
    app.worker
        .run(move |state| -> Result<(), String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            s.last = None;
            let device = s.view.device().clone();
            let mut shared = lock(&s.shared);
            if shared.renderer.is_none() && !shared.planted.builds_on_first_frame {
                return Err("no renderer".into());
            }
            shared.setup(&device, move |r, _| {
                r.surface = surface;
                r.history = frame.is_some();
                let internal = r.internal_size(size);
                r.jitter = frame.as_ref().map_or([0.0; 2], |f| {
                    let k = |i: usize| f64::from(size[i]) / f64::from(internal[i].max(1));
                    [f.jitter[0] * k(0), f.jitter[1] * k(1)]
                });
                r.frame_history.frame = frame;
            });
            Ok(())
        })
        .map_err(|e| refused("no_session", e))
}

pub(crate) fn moving(app: &mut App, moving: bool) -> Result<(), Value> {
    app.worker
        .run(move |state| -> Result<(), String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let mut shared = lock(&s.shared);
            if moving != (shared.renderer.as_ref()).is_some_and(|r| r.rays.moving) {
                s.last = None;
                shared.setup(s.view.device(), move |r, _| r.rays.moving = moving);
            }
            Ok(())
        })
        .map_err(|e| refused("no_session", e))
}

/// The core targets the session's frames build (#431): only those its operators read.
pub fn core_targets(app: &mut App, want: deep_scene3d_render::targets::Want) -> Result<(), Value> {
    app.worker
        .run(move |state| -> Result<(), String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            lock(&s.shared).setup(&device, move |renderer, _| renderer.core.want = want);
            Ok(())
        })
        .map_err(|e| refused("no_session", e))
}

fn compile_sky(app: &mut App) -> Result<(), Value> {
    app.worker
        .run(move |state| -> Result<(), String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            lock(&s.shared).setup(&device, |renderer, device| renderer.compile_sky(device));
            Ok(())
        })
        .map_err(|e| refused("no_session", e))
}

/// Each pass's band masks of the item called `item` at blend `level`, as the last frame's
/// draws evaluate them (#425): `(pass, size, one byte a pixel)`.
pub fn masks(app: &mut App, item: &str, level: u32) -> Vec<(&'static str, [u32; 2], Vec<u8>)> {
    use deep_scene3d_render::MaskPass;
    let item = item.to_string();
    app.worker.run(move |state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        let Some(r) = shared.renderer.as_ref() else {
            return Vec::new();
        };
        [
            ("color", MaskPass::Color),
            ("depth", MaskPass::Depth),
            ("shadow", MaskPass::Shadow),
            ("ids", MaskPass::Ids),
        ]
        .into_iter()
        .filter_map(|(name, pass)| {
            let (size, bytes) = r.mask_dump(&device, pass, &item, level)?;
            Some((name, size, bytes))
        })
        .collect()
    })
}

pub fn fog_points(app: &App, at: Vec<[f64; 2]>, view: [u32; 2]) -> Result<Vec<[f32; 4]>, Value> {
    app.worker
        .run(move |state| -> Result<Vec<[f32; 4]>, String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            let shared = lock(&s.shared);
            let r = shared.renderer.as_ref().ok_or("no renderer")?;
            Ok(r.fog_points(&device, &at, view))
        })
        .map_err(|e| refused("render_failed", e))
}

pub fn volumes_key(app: &App) -> Option<deep_scene3d_render::volumes::Key> {
    app.worker.run(|state| {
        let s = state.scene3d.as_ref()?;
        let shared = lock(&s.shared);
        shared.renderer.as_ref().map(|r| r.counts().volumes.clone())
    })
}

/// Culls the camera's lists by occlusion too or by the frustum alone (`occlusion: off`, #1637),
/// and draws volumes or, under a rung without effects, their fallbacks (#478).
pub fn set_switches(app: &mut App, occlusion: bool, volumes: bool) {
    app.worker.run(move |state| {
        if let Some(s) = state.scene3d.as_ref() {
            let mut shared = lock(&s.shared);
            if shared.renderer.is_some() || shared.planted.builds_on_first_frame {
                shared.setup(s.view.device(), move |r, _| {
                    r.set_occlusion(occlusion);
                    r.set_volumes(volumes);
                });
            }
        }
    })
}

pub type AskedFinal = (
    deep_scene3d_render::path::Final,
    Option<Vec<[f32; 4]>>,
    Option<deep_scene3d_render::path::Finish>,
    deep_scene3d_render::path::Shutter,
);

pub fn ask_final(app: &mut App, asked: Option<AskedFinal>) {
    app.worker.run(move |state| {
        if let Some(s) = state.scene3d.as_mut() {
            if asked.is_some() {
                s.last = None;
            }
            lock(&s.shared).setup(s.view.device(), move |r, _| {
                let p = &mut r.paths;
                p.traced = None;
                p.failed = None;
                (p.asked, p.light, p.finish, p.shutter) = match asked {
                    Some((f, light, finish, shutter)) => (Some(f), light, finish, shutter),
                    None => (None, None, None, Vec::new()),
                };
            });
        }
    })
}

pub fn draw_as_reference(app: &mut App, reference: bool) {
    app.worker.run(move |state| {
        if let Some(s) = state.scene3d.as_ref() {
            lock(&s.shared).setup(s.view.device(), move |r, _| r.paths.reference = reference);
        }
    })
}

pub type TakenFinal = (
    Option<deep_scene3d_render::path::Traced>,
    Option<Vec<[f32; 4]>>,
    Option<deep_scene3d_render::path::Failure>,
);

pub fn take_final(app: &mut App) -> TakenFinal {
    app.worker.run(|state| {
        let Some(s) = state.scene3d.as_ref() else {
            return (None, None, None);
        };
        let mut shared = lock(&s.shared);
        let Some(r) = shared.renderer.as_mut() else {
            return (None, None, None);
        };
        let p = &mut r.paths;
        p.asked = None;
        p.finish = None;
        (p.traced.take(), p.light.take(), p.failed.take())
    })
}

pub fn aov(app: &App) -> Option<deep_scene3d_render::aov::Aov> {
    app.worker.run(|state| {
        let s = state.scene3d.as_ref()?;
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        shared.renderer.as_ref()?.read_aov(&device)
    })
}

/// Which whole solids each pass of the frame just drawn drew (#1637).
pub fn kept_items(app: &mut App) -> Vec<(String, Vec<String>)> {
    app.worker.run(|state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        shared
            .renderer
            .as_ref()
            .map_or(Vec::new(), |r| r.read_kept_items(&device))
    })
}

pub fn motion_targets(app: &mut App) -> Vec<(&'static str, [u32; 2], Option<u64>)> {
    app.worker.run(|state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        shared.renderer.as_ref().map_or(Vec::new(), |r| {
            r.motion_rows()
                .into_iter()
                .map(|(name, t)| {
                    let size = [t.width(), t.height()];
                    (name, size, deep_gpu::memory::texture(&device, t))
                })
                .collect()
        })
    })
}

/// Each tiled light's texels as the frame just drawn read them, by light ID (#2034).
pub fn map_texels(app: &mut App) -> Vec<(String, Vec<u8>)> {
    app.worker.run(|state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        (shared.renderer.as_ref()).map_or(Vec::new(), |r| r.map_texels(&device))
    })
}

/// Draws the session from the CPU's f64 cull (#484).
pub fn cull_on_cpu(app: &mut App) {
    app.worker.run(|state| {
        if let Some(s) = state.scene3d.as_ref() {
            let mut shared = lock(&s.shared);
            if shared.renderer.is_some() || shared.planted.builds_on_first_frame {
                shared.setup(s.view.device(), move |r, _| r.cull_on_cpu());
            }
        }
    })
}

/// #506's planted cores: the next draws keep the backdrop copy and the mirror's picture the draw
/// before them left.
pub fn keep_first(app: &mut App, backdrop: bool, mirror: bool) {
    app.worker.run(move |state| {
        if let Some(s) = state.scene3d.as_ref() {
            if let Some(r) = lock(&s.shared).renderer.as_mut() {
                r.keep_first(backdrop, mirror);
            }
        }
    })
}

/// What each culled list of the frame just drawn kept (#484).
pub fn kept(app: &mut App) -> Vec<deep_scene3d_render::KeptRow> {
    app.worker.run(|state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        shared
            .renderer
            .as_ref()
            .map_or(Vec::new(), |r| r.read_kept(&device))
    })
}

/// What the GPU drew for each of `ids` in the frame just drawn (#2016): the gust its sway used,
/// with one, and its mesh's vertices in world m; none for an item with no solid.
pub fn sway(
    app: &mut App,
    scene: Arc<Scene>,
    ids: Vec<String>,
) -> Vec<(String, Option<f32>, Vec<[f64; 3]>)> {
    app.worker.run(move |state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        let Some(r) = shared.renderer.as_ref() else {
            return Vec::new();
        };
        let solids: Vec<&deep_canvas_scene3d::scene::Solid> = scene.every_solid().collect();
        ids.into_iter()
            .map(|id| {
                let read = solids
                    .iter()
                    .find(|s| s.id == id)
                    .and_then(|s| r.read_sway(&device, s));
                let (gust, positions) = read.unwrap_or_default();
                (id, gust, positions)
            })
            .collect()
    })
}

pub fn preskin(app: &mut App, scene: Arc<Scene>, ids: Vec<String>) -> Vec<(String, Value)> {
    app.worker.run(move |state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        let Some(r) = shared.renderer.as_ref() else {
            return Vec::new();
        };
        ids.into_iter()
            .map(|id| {
                let rows = (scene.every_solid())
                    .filter_map(|s| Some((s, s.skin.as_ref().filter(|k| k.item == id)?)))
                    .filter_map(|(s, k)| {
                        let v = r.read_skinned(&device, s)?;
                        let node = &k.skeleton.bones[k.skeleton.skinned[k.node].node].id;
                        Some(json!({
                            "node": node,
                            "primitive": k.influences().index,
                            "positions": v.positions,
                            "normals": v.normals,
                            "tangents": v.tangents,
                        }))
                    })
                    .collect();
                (id, Value::Array(rows))
            })
            .collect()
    })
}

pub fn strand_roots(app: &mut App, scene: Arc<Scene>, ids: Vec<String>) -> Vec<(String, Value)> {
    app.worker.run(move |state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        let Some(r) = shared.renderer.as_ref() else {
            return Vec::new();
        };
        ids.into_iter()
            .map(|id| {
                let roots: Vec<[f64; 3]> = (scene.every_solid())
                    .filter(|s| s.strands.as_ref().is_some_and(|k| k.item == id))
                    .filter_map(|s| r.read_strand_roots(&device, s))
                    .flatten()
                    .collect();
                (id, json!({"roots": roots}))
            })
            .collect()
    })
}

/// The pipelines the session's renderer compiled so far, by name (#854).
pub fn pipelines(app: &mut App) -> Vec<&'static str> {
    app.worker.run(|state| {
        state.scene3d.as_ref().map_or_else(Vec::new, |s| {
            lock(&s.shared)
                .renderer
                .as_ref()
                .map_or_else(Vec::new, |r| r.compiled_names().to_vec())
        })
    })
}

/// The surface's `msaa`, the targets the session's geometry pass draws into (#1173) and the size
/// its mirror's pass drew its last frame's picture at, null with no mirror (#2691).
pub fn render_targets(app: &mut App) -> (Value, Value, Value) {
    let claims = app.planted == Some(Planted::ClaimsMsaaOverSingleSample);
    app.worker
        .run(move |state| {
            let s = state.scene3d.as_ref()?;
            let shared = lock(&s.shared);
            let renderer = shared.renderer.as_ref()?;
            let (count, targets) = msaa(renderer, claims);
            Some((count, targets, json!(renderer.mirror_px())))
        })
        .unwrap_or((Value::Null, Value::Null, Value::Null))
}

/// `renderer`'s sample count, as the surface reports it (4 under the planted claim), and its
/// geometry pass's targets.
pub(crate) fn msaa(renderer: &deep_scene3d_render::Renderer, claims: bool) -> (Value, Value) {
    let targets = renderer.render_targets();
    let count = if claims {
        deep_scene3d_render::MSAA
    } else {
        targets[0].1
    };
    let listed: Vec<Value> = targets
        .iter()
        .map(|(name, n)| json!({"name": name, "sample_count": n}))
        .collect();
    (json!(count), json!(listed))
}

pub fn close(app: &mut App) {
    close_on(&app.worker);
}

/// [`close`] on the render thread `worker`.
pub fn close_on(worker: &Worker) {
    worker.run(|state| state.scene3d = None);
}

/// Forces the session's device lost (#1993: view3d's `lose_device_at`); its next frame draws on
/// the device that replaces it.
pub fn lose_device(app: &App) {
    app.worker.run(|state| {
        if let Some(s) = state.scene3d.as_ref() {
            s.view.lose_device();
        }
    });
}

/// What the render thread answers for one frame.
#[derive(Clone)]
pub struct Drawn {
    pub slot: usize,
    /// The frame reports settling: uploads were still pending when it drew (#140).
    pub settling: bool,
    pub counts: Counts,
    pub picks: Vec<(String, u32)>,
    /// The slot's BGRA bytes.
    pub bytes: Option<Vec<u8>>,
    pub targets: Option<(Vec<u8>, Vec<u8>)>,
    /// The linear image the output pass read, f32 RGBA, read with the targets (#418).
    pub pre_tone: Option<Vec<u8>>,
    /// #971: that image as the look's local tone map left it, in a frame that has one.
    pub toned: Option<Vec<u8>>,
    /// The frame's GPU time and each pass's share, ms.
    pub timing: Option<(f64, std::collections::BTreeMap<String, f64>)>,
    /// What the passes' declared costs price this frame at, ms (#1637).
    pub declared: Vec<(&'static str, f64)>,
    /// How many pixels the status guard moved, when the stage ran and the frame asked.
    pub moved: Option<u32>,
    /// With timings: the GPU memory the device holds as the frame draws (#383).
    pub gpu_bytes: Option<u64>,
    /// The depth target, f32 per pixel, read with the targets, and whether it grows nearer: what
    /// a 3D pick's ties read (#424).
    pub depth: Option<(Vec<u8>, bool)>,
    /// The opaque scene's copy with its mips, read with the targets while the frame holds one
    /// (#431): each level's size and f32 RGBA texels.
    pub backdrop: Option<Vec<([u32; 2], Vec<u8>)>>,
    /// #166: the view-axis depth, f32 a pixel, and each mirror part's lookup, f32 RGBA.
    pub view_depth: Option<Vec<u8>>,
    pub reflection: Option<Vec<u8>>,
    /// #268: the water's foam share, f32 a pixel.
    pub foam: Option<Vec<u8>>,
    pub ao: Option<Vec<u8>>,
    pub rays: deep_scene3d_render::rays::Receipt,
    /// #968: the water's shaded normal, f32 x, y, z a pixel.
    pub normal: Option<Vec<u8>>,
    pub reflection_hit: Option<Vec<u8>>,
    /// #468: the depth of field's signed circle of confusion in px, f32 a pixel.
    pub coc: Option<Vec<u8>>,
    /// #458: the core's velocity target while the frame builds it, f32 x, y a pixel.
    pub velocity: Option<Vec<u8>>,
    /// #458: the solids' world normals while the frame builds that target, f32 RGBA.
    pub geometry_normal: Option<Vec<u8>>,
    pub aov: Option<deep_scene3d_render::aov::Aov>,
    pub trail: Option<(Vec<deep_gpu::trail::Row>, std::time::Duration)>,
}

/// Draws frame `n` of `scene` under `look`: the frame is rendered into a free slot and waited
/// for; `delay` holds the slot (#377's latency fixture); `read_targets` reads the linear and ID
/// targets back; `read_moved` reads the guard's count.
#[allow(clippy::too_many_arguments)]
pub fn draw(
    app: &mut App,
    opened: &Opened,
    scene: Arc<Scene>,
    look: Look3,
    n: u64,
    delay: u64,
    read_targets: bool,
    read_moved: bool,
) -> Result<Drawn, Value> {
    let again = app
        .rectangle
        .is_some()
        .then(|| (scene.clone(), look.clone()));
    let drawn = draw_on(
        &On::of(app),
        opened,
        scene,
        look,
        n,
        delay,
        read_targets,
        read_moved,
    )?;
    if let Some(again) = again {
        crate::view_rectangle::drawn(app, &drawn, again, n)?;
    }
    Ok(drawn)
}

/// #463: the view depth of the frame the session drew last, read back alone: what a look region's
/// coverage reads, without the frame's other targets.
pub fn view_depth(app: &App) -> Result<Option<Vec<u8>>, Value> {
    if app.backend == Backend::Noop {
        return Ok(None);
    }
    app.worker
        .run(move |state| -> Result<Option<Vec<u8>>, String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            let shared = lock(&s.shared);
            let r = shared.renderer.as_ref().ok_or("no renderer")?;
            Ok(r.read_view_depth(&device))
        })
        .map_err(|e| refused("render_failed", e))
}

/// #290: the shadow maps the frame the session drew last read, f32 depths: view3d's `shadow`
/// target.
pub fn shadows(app: &App) -> Result<Vec<u8>, Value> {
    app.worker
        .run(move |state| -> Result<Vec<u8>, String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            let shared = lock(&s.shared);
            let r = shared.renderer.as_ref().ok_or("no renderer")?;
            r.read_shadows(&device)
                .ok_or("no shadow map read back".into())
        })
        .map_err(|e| refused("render_failed", e))
}

pub fn probe_irradiance(app: &App, at: Vec<([f64; 3], [f64; 3])>) -> Result<Vec<[f64; 3]>, Value> {
    app.worker
        .run(move |state| -> Result<Vec<[f64; 3]>, String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            let mut shared = lock(&s.shared);
            let r = shared.renderer.as_mut().ok_or("no renderer")?;
            r.probe_irradiance(&device, &at)
                .ok_or("no probe points read back".into())
        })
        .map_err(|e| refused("render_failed", e))
}

pub fn rays_allowed(app: &App) -> bool {
    app.backend != Backend::Noop
        && app
            .worker
            .run(move |state| {
                (state.scene3d.as_ref())
                    .filter(|s| deep_scene3d_render::rays::allowed(s.view.device()))
                    .map(|_| ())
            })
            .is_some()
}

pub fn traced_probes(app: &App) -> Vec<String> {
    if app.backend == Backend::Noop {
        return Vec::new();
    }
    app.worker.run(move |state| {
        let Some(s) = state.scene3d.as_ref() else {
            return Vec::new();
        };
        let shared = lock(&s.shared);
        (shared.renderer.as_ref()).map_or_else(Vec::new, |r| r.traced_probes())
    })
}

pub fn gi_points(
    app: &App,
    at: Vec<([f64; 3], [f64; 2])>,
    size: [u32; 2],
) -> Option<Vec<[f64; 3]>> {
    if app.backend == Backend::Noop {
        return None;
    }
    app.worker.run(move |state| {
        let s = state.scene3d.as_mut()?;
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        shared.renderer.as_ref()?.gi_points(&device, &at, size)
    })
}

pub fn shafts(app: &App) -> Result<Vec<u8>, Value> {
    app.worker
        .run(move |state| -> Result<Vec<u8>, String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let device = s.view.device().clone();
            let shared = lock(&s.shared);
            let r = shared.renderer.as_ref().ok_or("no renderer")?;
            r.read_shafts(&device).ok_or("no shafts read back".into())
        })
        .map_err(|e| refused("render_failed", e))
}

/// #1634: each cluster's fill lights as the frame the session drew last walked them, read back
/// from the cluster pass's lists: nothing on the noop lane, which runs no pass.
pub fn clusters(app: &App) -> Vec<deep_scene3d_render::fill::Cluster> {
    if app.backend == Backend::Noop {
        return Vec::new();
    }
    app.worker.run(move |state| {
        let Some(s) = state.scene3d.as_mut() else {
            return Vec::new();
        };
        let device = s.view.device().clone();
        let shared = lock(&s.shared);
        (shared.renderer.as_ref()).map_or_else(Vec::new, |r| r.read_clusters(&device))
    })
}

fn still(s: &Scene3Session, slot: usize, timed: bool, noop: bool) -> Result<Drawn, String> {
    let mut shared = lock(&s.shared);
    let r = shared.renderer.as_mut().ok_or("no renderer")?;
    r.rest();
    Ok(Drawn {
        slot,
        settling: false,
        counts: r.counts().at_rest(),
        picks: r.picks().iter().map(|(k, v)| (k.clone(), *v)).collect(),
        bytes: (!noop).then(|| s.view.read(slot)).flatten(),
        targets: None,
        pre_tone: None,
        toned: None,
        timing: timed.then(|| (0.0, Default::default())),
        declared: Vec::new(),
        moved: None,
        gpu_bytes: None,
        depth: None,
        backdrop: None,
        view_depth: None,
        reflection: None,
        foam: None,
        ao: None,
        rays: r.rays.receipt.clone(),
        normal: None,
        reflection_hit: None,
        coc: None,
        velocity: None,
        geometry_normal: None,
        aov: None,
        trail: None,
    })
}

/// [`draw`] on `on`.
#[allow(clippy::too_many_arguments)]
pub fn draw_on(
    on: &On,
    opened: &Opened,
    scene: Arc<Scene>,
    look: Look3,
    n: u64,
    delay: u64,
    read_targets: bool,
    read_moved: bool,
) -> Result<Drawn, Value> {
    let noop = on.backend == Backend::Noop;
    let fails = on.planted == Some(Planted::Named(SAMPLE_FAILS)) && scene.sample == 1;
    let (fx2, profiler2, stage) = (
        opened.fx.clone(),
        opened.profiler.clone(),
        opened.stage.clone(),
    );
    on.worker
        .run(move |state| -> Result<Drawn, String> {
            let s = state.scene3d.as_mut().ok_or("no session")?;
            let same =
                |(drawn, was, _): &(Arc<Scene>, Look3, usize)| **drawn == *scene && *was == look;
            if let Some(&(_, _, slot)) = (s.last.as_ref())
                .filter(|last| !read_targets && !read_moved && delay == 0 && same(last))
                .filter(|_| !s.view.trailed())
                .filter(|_| !lock(&fx2).moves())
            {
                return still(s, slot, profiler2.is_some(), noop);
            }
            s.last = None;
            let again = (scene.clone(), look.clone());
            {
                let mut shared = lock(&s.shared);
                shared.next = Some((scene, look));
                if let Some(r) = shared.renderer.as_mut() {
                    r.profiler = profiler2.clone();
                }
            }
            lock(&fx2).profiler = profiler2.clone();
            if let Some(stage) = &stage {
                lock(stage).profiler = profiler2.clone();
            }
            if delay > 0 {
                s.view.hold_next();
            }
            let failure = PlantedBuffer {
                label: SAMPLE_FAILS.into(),
                statuses: vec![Status::Error],
            };
            let plants = fails.then(|| (n, vec![failure]));
            s.view.plant_buffers(plants.into_iter().collect());
            let mut waits = 0;
            let mut drawn = loop {
                if let Some(d) = s.view.render(n)? {
                    break d;
                }
                s.view.wait_free(&mut waits)?;
            };
            s.view.wait_done(drawn.slot);
            let device = s.view.device().clone();
            // #424: per-pixel items that ran out of room below the class's cap draw the frame
            // again with more room; at the cap they drew sorted and the frame says so.
            while !noop
                && lock(&s.shared)
                    .renderer
                    .as_mut()
                    .is_some_and(|r| r.check_fragments(&device))
            {
                lock(&s.shared).next = Some(again.clone());
                waits = 0;
                drawn = loop {
                    if let Some(d) = s.view.render(n)? {
                        break d;
                    }
                    s.view.wait_free(&mut waits)?;
                };
                s.view.wait_done(drawn.slot);
            }
            if let Some(buffer) = s.view.failure(drawn.slot) {
                return Err(buffer.describe());
            }
            // #485: the light responses that returned a negative or non-finite value; #1634: the
            // clusters that dropped a fill light.
            if !noop {
                if let Some(r) = lock(&s.shared).renderer.as_mut() {
                    r.check_responses(&device);
                    r.check_clusters(&device);
                }
            }
            // The frame's GPU time, as its passes' timestamp queries measured it.
            let timing = profiler2.as_ref().map(|p| {
                let mut p = lock(p);
                let wait = "session3::draw_on";
                resolve_after_passes(&device.device, &device.queue, wait, |enc| {
                    p.resolve_queries(enc)
                });
                let _ = p.end_frame();
                let _ = deep_gpu::wait::poll(&device.device, "session3::draw_on");
                p.process_finished_frame(device.queue.get_timestamp_period())
                    .map(|r| fx::timings(&r))
                    .unwrap_or_default()
            });
            let trail = s.view.take_trail(drawn.slot);
            let bytes = (!noop).then(|| s.view.read(drawn.slot)).flatten();
            let moved = match (&stage, read_moved && !noop) {
                (Some(stage), true) => lock(stage).moved(&device),
                _ => None,
            };
            if !drawn.settling {
                s.last = Some((again.0.clone(), again.1.clone(), drawn.slot));
            }
            let mut shared = lock(&s.shared);
            shared.next = None;
            let r = shared.renderer.as_ref().ok_or("no renderer")?;
            Ok(Drawn {
                slot: drawn.slot,
                settling: drawn.settling,
                counts: r.counts().clone(),
                picks: r.picks().iter().map(|(k, v)| (k.clone(), *v)).collect(),
                bytes,
                targets: if read_targets && !noop {
                    r.read_targets(&device)
                } else {
                    None
                },
                pre_tone: if read_targets && !noop {
                    r.read_pre_tone(&device)
                } else {
                    None
                },
                toned: if read_targets && !noop {
                    r.read_toned(&device)
                } else {
                    None
                },
                view_depth: if read_targets && !noop {
                    r.read_view_depth(&device)
                } else {
                    None
                },
                reflection: if read_targets && !noop {
                    r.read_reflection(&device)
                } else {
                    None
                },
                foam: if read_targets && !noop {
                    r.read_foam(&device)
                } else {
                    None
                },
                ao: if read_targets && !noop {
                    r.read_ao(&device)
                } else {
                    None
                },
                rays: r.rays.receipt.clone(),
                normal: if read_targets && !noop {
                    r.read_normal(&device)
                } else {
                    None
                },
                reflection_hit: if read_targets && !noop {
                    r.read_reflection_hit(&device)
                } else {
                    None
                },
                coc: if read_targets && !noop {
                    r.read_coc(&device)
                } else {
                    None
                },
                velocity: if read_targets && !noop {
                    r.read_velocity(&device)
                } else {
                    None
                },
                geometry_normal: if read_targets && !noop {
                    r.read_geometry_normal(&device)
                } else {
                    None
                },
                aov: None,
                backdrop: if read_targets && !noop {
                    r.read_backdrop(&device)
                } else {
                    None
                },
                depth: if read_targets && !noop {
                    r.read_depth(&device).map(|d| (d, r.depth_grows_nearer()))
                } else {
                    None
                },
                gpu_bytes: profiler2
                    .as_ref()
                    .and_then(|_| deep_gpu::memory::allocated(&device)),
                timing: timing.map(|(gpu_ms, mut passes)| {
                    passes.extend(r.counts().apart_ms.clone());
                    (gpu_ms, passes)
                }),
                declared: r.declared_ms(),
                moved,
                trail,
            })
        })
        .map_err(|e| refused("render_failed", e))
}

pub fn raised(app: &App) -> Vec<String> {
    app.worker.run(|state| {
        (state.gpu.device().take_raised().into_iter())
            .map(|r| format!("{}: {}", r.kind, r.error))
            .collect()
    })
}

pub fn rays(app: &App) -> Option<deep_scene3d_render::rays::Receipt> {
    app.worker.run(|state| {
        let s = state.scene3d.as_ref()?;
        let shared = lock(&s.shared);
        shared.renderer.as_ref().map(|r| r.rays.receipt.clone())
    })
}

pub fn trail(app: &App, on: bool) {
    app.worker.run(move |state| {
        if let Some(s) = state.scene3d.as_mut() {
            s.view.trail(on);
        }
    });
}

pub fn passes(app: &App, slot: usize) -> Vec<String> {
    app.worker.run(move |state| {
        (state.scene3d.as_ref()).map_or_else(Vec::new, |s| s.view.passes(slot).to_vec())
    })
}
