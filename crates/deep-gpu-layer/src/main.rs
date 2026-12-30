//! `deep-gpu run [--headless] [--backend noop] [--withhold <feature>]… [--validation]
//! [--planted <name>]` (issue #377; tests/acceptance/377/README.md, The surface under test; #379
//! adds the meter's calls, tests/acceptance/379/README.md; #140 the GPU seam's, with `--adapters
//! <file>` and `--quirks <file>` in test-seam builds, tests/acceptance/140/gpu/README.md): one JSON
//! scenario per stdin line, `{"out": dir, "calls":
//! [Call]}`, answered with one line `{"ok": true, "replies": [Reply]}`. Every call of a run uses one
//! app: one GPU (one wgpu device), one headless window, and each scene's session from call to call.
//! With `--headless` (#140, tests/acceptance/140/view/README.md, "deep-gpu: the live-headless
//! calls") the run is the headless canvas worker instead: it answers `snapshot` alone, with one GPU
//! and no app, so no window. #385 adds the 2D calls (`layers`, `window2d`, `vello_gpu`,
//! `spike2d`; tests/acceptance/385/README.md) and, in test-spike builds, `--spike-record <file>`.
//! #417 adds `film2d`: a 2D film in the window under a look, with its look switches timed.
//! #1056 adds `index_record` and `cross_index`: a pixel look's per-frame index records, compared
//! across GPU families (records.rs).

use deep_fonts as _;
use deep_scene3d_render::ao::Planted as AoPlant;

#[cfg(feature = "test-meter")]
mod allocations;
mod axes;
mod backend_name;
mod bad_input;
mod budget;
mod buffer_call;
mod bump_unbounded;
mod calibrate;
mod calls;
mod columns;
mod compare;
mod compile;
mod conformance;
mod counting;
mod cuts;
mod decision;
mod effects;
mod env_plant;
mod envelope;
#[cfg(feature = "test-faults")]
mod faults;
mod fed;
mod film;
mod finals;
mod fix;
mod fixtures;
mod flat;
mod flows2d;
mod frame_guard;
mod frames;
mod full_lane;
mod golden;
mod grids2d;
mod guard;
mod hdr;
mod hidden;
mod host;
use deep_groups_render::indexed;
mod collection_lod;
mod color_transform;
mod insets;
mod interp_suite;
mod kept;
mod levels;
mod live;
mod liveview;
mod lod;
mod look_ops;
mod marks2d;
mod marks2d_call;
mod material_at;
mod medium;
mod merge;
mod mesh_probe;
mod moments;
mod op_arrays;
mod op_transition;
mod opframe;
mod over_limit;
mod paint;
mod parity;
mod particles;
mod pass_trail;
mod passes;
mod physics;
mod planted_doc;
mod plants;
mod plugin;
mod print2d;
mod probes;
#[cfg(feature = "test-faults")]
mod raise_errors;
mod records;
mod reference;
mod refusal;
pub use refusal::{answered, refused};
mod regions;
mod relation;
mod reseed;
mod resources;
mod saved_frame;
mod scene;
mod sea;
mod seam;
mod serve;
mod session3;
mod shade_agree;
mod shader_layout;
mod simplify;
mod spawn;
mod status;
mod steps_ref;
mod surface_call;
#[cfg(feature = "test-meter")]
mod testgpu;
mod textures;
mod timing;
mod tone;
mod touches;
mod trails;
mod truth;
mod validation;
mod video;
mod view3d;
mod view3d_args;
mod view3d_reply;
mod view_rectangle;
mod waiver;
mod warm;
#[cfg_attr(not(any(target_os = "macos", windows)), path = "window_none.rs")]
mod window;
mod worker;

use std::collections::HashMap;
use std::sync::Arc;

use deep_gpu::device::Backend;
use deep_gpu::guard::Declarations;
use deep_gpu::seam::Startup;
use deep_gpu::surface::Path;
use serde_json::{json, Value};

// #1561: the 2D compositor and the drawn passes are a render crate's, which deep-show draws
// through too.
pub(crate) use deep_groups_render::{drawn, groups, lightfx};

use crate::bad_input::bad_input;
use crate::decision::Decision;
use crate::scene::Scene;
use crate::serve::serve;
use crate::window::{HeadlessAppContext, Win};
use crate::worker::Worker;

deep_gpu::named! {
    /// The wrong programs, each reachable only through `--planted` (README: Planted programs).
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum Planted {
        MaskSkipsFeather = "mask_skips_feather",
        MaskLuminanceAsAlpha = "mask_luminance_as_alpha",
        AllocatesEachFrame = "allocates_each_frame",
        /// #466: an operator transition aligned on its progress's half, not its output's coverage.
        MosaicRevealByProgress = "mosaic_reveal_by_progress",
        /// #432's wrong warm-ups (tests/acceptance/432/README.md: Planted programs): only the
        /// feature sets in use at t = 0; only each variant set's default option's fused chain; only
        /// the pipelines that draw into the view.
        WarmsInUseAtT0 = "warms_in_use_at_t0",
        KeepsUnreadDepth = "keeps_unread_depth",
        FusesDefaultOptions = "fuses_default_options",
        WarmsViewOnly = "warms_view_only",
        /// #431's wrong programs (tests/acceptance/431/README.md: Planted programs).
        VelocityFromPreviousFrame = "velocity_from_previous_frame",
        EmissionThresholdsColor = "emission_thresholds_color",
        BuildsUnreadTargets = "builds_unread_targets",
        SampleGradImplicit = "sample_grad_implicit",
        NoDivergenceRule = "no_divergence_rule",
        BackdropAfterSeeThrough = "backdrop_after_see_through",
        PeriodFirstOctave = "period_first_octave",
        VoronoiTrigHash = "voronoi_trig_hash",
        /// #458's wrong programs (tests/acceptance/458/pairs/README.md: Planted programs): an
        /// `instance@1`'s elements write nothing to the velocity target; the GPU layer composites a
        /// group whose blend is multiply as screen.
        InstancedSkipsVelocity = "instanced_skips_velocity",
        GpuLayerMultiplyAsScreen = "gpu_layer_multiply_as_screen",
        VelocityTargetFourF32 = "velocity_target_four_f32",
        VelocityTarget8bit = "velocity_target_8bit",
        /// #458's wrong programs (tests/acceptance/458/relations/README.md: Planted programs).
        LightSumClamped = "light_sum_clamped",
        ExposureAfterToneMap = "exposure_after_tone_map",
        ExposedHalfBeforeExposure = "exposed_half_before_exposure",
        OrthoCameraSnapsToGrid = "ortho_camera_snaps_to_grid",
        ShadesByLocalTangent = "shades_by_local_tangent",
        ShadowBrightens = "shadow_brightens",
        InstancesSkipNormalTarget = "instances_skip_normal_target",
        LaneAdapterFromConfiguration = "lane_adapter_from_configuration",
        LaneReadsDeviceTypeOnly = "lane_reads_device_type_only",
        AbsoluteF32WorldPositions = "absolute_f32_world_positions",
        LightCutAbsoluteIlluminance = "light_cut_absolute_illuminance",
        /// #2054's: a local light faded by (1 − (d ÷ range)²)², not the design's window.
        LightWindowSquared = "light_window_squared",
        /// #430's wrong programs (tests/acceptance/430/README.md: Planted programs).
        BackdropReadsOtherWriter = "backdrop_reads_other_writer",
        BackdropReadsStatus = "backdrop_reads_status",
        DissolveReadsPlayback = "dissolve_reads_playback",
        DividesAlpha = "divides_alpha",
        DrawsSurfacesAfterScene = "draws_surfaces_after_scene",
        SubmitsOnCompletion = "submits_on_completion",
        ReleasesBeforeCompletion = "releases_before_completion",
        WaitsOnGpu = "waits_on_gpu",
        /// #177's wrong HDR output: the surface carries the SDR curve; the shoulder replaced by the
        /// identity clipped at the headroom; the whole curve scaled by it; what draws over the scene
        /// scaled by it; the headroom read once; an export drawn from the HDR surface; the HDR layer
        /// above the window's; a view drawing 3D over 2D presenting HDR.
        ClipsAtOne = "clips_at_one",
        ClipsAtHeadroom = "clips_at_headroom",
        MovesToe = "moves_toe",
        StatusOverPaperWhite = "status_over_paper_white",
        ReadsHeadroomOnce = "reads_headroom_once",
        ExportReadsHdrSurface = "export_reads_hdr_surface",
        HdrLayerAboveChrome = "hdr_layer_above_chrome",
        CatcherViewGoesHdr = "catcher_view_goes_hdr",
        CompilesOnUiThread = "compiles_on_ui_thread",
        ExposesGpuToPanels = "exposes_gpu_to_panels",
        /// #537's wrong programs (tests/acceptance/537/README.md: Planted twins).
        InstancerAddressesBySlot = "instancer_addresses_by_slot",
        OverlayKeepsGridOnSeek = "overlay_keeps_grid_on_seek",
        LineReadsPreviousStep = "line_reads_previous_step",
        PartPoseInWorldSpace = "part_pose_in_world_space",
        /// #1381's wrong programs (tests/acceptance/1381/README.md: Assumed surfaces 5): a terrain
        /// plate whose horizon table is never read, and its sky occlusion from its slope alone.
        TerrainNoHorizonBake = "terrain_no_horizon_bake",
        TerrainOcclusionFromSlope = "terrain_occlusion_from_slope",
        /// #3036's wrong program: a plate that keeps the surface the frame before drew.
        TracksKeepLastFrame = deep_canvas_scene3d::tracks::KEEPS_LAST_FRAME,
        /// #2215's wrong program (tests/acceptance/2215/README.md: Assumed surfaces 3): the frame's
        /// receipt lists no part that refracts through the round lobe.
        RasterListsNothing = "raster_lists_nothing",
        /// #378's wrong programs (tests/acceptance/378/README.md: Planted programs).
        ForwardZ = "forward_z",
        EncodesTwice = "encodes_twice",
        SkipsEncode = "skips_encode",
        EncodesEveryFrame = "encodes_every_frame",
        ReplaysAfterAdd = "replays_after_add",
        PairsNewestSlot = "pairs_newest_slot",
        /// #2516's, #2704's and #2706's wrong ao programs (tests/acceptance/2516, 2704, 2706).
        Composed(deep_groups_render::Planted),
        Ao(AoPlant),
        /// #380's wrong programs (tests/acceptance/380/README.md: Planted programs).
        HostUnclipped = "host_unclipped",
        SlowGlow = "slow_glow",
        ComparesAnyEnvironment = "compares_any_environment",
        FailsMissingSnapshot = "fails_missing_snapshot",
        GoldensOwnFlip = "goldens_own_flip",
        TrailSkipsCascades = "trail_skips_cascades",
        ShadowBiasDoubledCascade2 = "shadow_bias_doubled_cascade_2",
        ToneMapChanged = "tone_map_changed",
        TrailReadbackResamples = "trail_readback_resamples",
        ReportsLastEncoded = "reports_last_encoded",
        SkipsOperatorCheck = "skips_operator_check",
        NoiseFromFrameCounter = "noise_from_frame_counter",
        NoiseFromClock = "noise_from_clock",
        PassOffByTwo = "pass_off_by_two",
        BloomWithoutKaris = "bloom_without_karis",
        PassesOneGpu = "passes_one_gpu",
        /// #161's wrong programs (tests/acceptance/161/README.md: Planted programs).
        FxLevelsGpuOffByTwo = "fx_levels_gpu_off_by_two",
        /// #508's wrong programs (tests/acceptance/508/README.md: Surfaces this job invents, 10): a
        /// plume's haze run before the check readbacks are taken, so they read its bent pixels; and
        /// the film effects taking their time from the wall clock instead of the frame's t.
        HazeFeedsCheckReadback = "haze_feeds_check_readback",
        EffectReadsWallClock = "effect_reads_wall_clock",
        /// #379's wrong programs (tests/acceptance/379/README.md: Planted programs).
        SumsPassIntervals = "sums_pass_intervals",
        AllocatesPerFrame = "allocates_per_frame",
        CompilesAtSwap = "compiles_at_swap",
        ChargesFirstHolder = "charges_first_holder",
        KeepsUnreadResults = "keeps_unread_results",
        FormulaCount = "formula_count",
        StepsOnFirstSlowFrame = "steps_on_first_slow_frame",
        SkipsARung = "skips_a_rung",
        StepsEveryWriter = "steps_every_writer",
        SharesMeterWithWorker = "shares_meter_with_worker",
        /// #381's: labels shaped at a fixed em for masks of their own, nothing in the atlas.
        LabelMask = "label_mask",
        /// #382's wrong programs (tests/acceptance/382/README.md: Planted programs).
        GuardEverywhere = "guard_everywhere",
        GuardHalfDistance = "guard_half_distance",
        HostKeepsDocumentLook = "host_keeps_document_look",
        HostCacheByDocId = "host_cache_by_doc_id",
        HostCheckOnce = "host_check_once",
        GuardToGrey = "guard_to_grey",
        /// #383's wrong programs (tests/acceptance/383/README.md: Planted programs).
        LoadsEverything = "loads_everything",
        SlowGpuFrame = "slow_gpu_frame",
        /// #465: each ghost at a fixed place, whatever its light.
        FlareFixedGhosts = "flare_fixed_ghosts",
        /// #465: the flare built as if nothing covered its light.
        FlareIgnoresOcclusion = "flare_ignores_occlusion",
        /// #2691's wrong programs (tests/acceptance/2691/README.md: Planted programs): the mirror's
        /// pass at half of half the internal size; a plain mirror's lookup by the pixel's place over
        /// the frame's full size.
        MirrorHalvesTwice = "mirror_halves_twice",
        MirrorSamplesFullFrame = "mirror_samples_full_frame",
        /// #468: a circle of confusion linear in |d − s|, matched to the physical one at 10 m.
        CocLinearInDistance = "coc_linear_in_distance",
        DofReadsSharedBeforeWrite = "dof_reads_shared_before_write",
        /// #166: the water's foam carried from frame to frame as simulation state.
        WaterFoamKeepsState = "water_foam_keeps_state",
        /// #268: the shore's field measured from each item's centre, not where it meets the water.
        ShoreFieldFromCentre = "shore_field_from_centre",
        /// #268: waves at full amplitude by the shore, ignoring its field.
        ShoreCalmIgnoresField = "shore_calm_ignores_field",
        /// #968: the flow's noise moved in one phase, jumping back at every wrap.
        WaterFlowSinglePhase = "water_flow_single_phase",
        /// #2760: each touch's ring centred where the rain's hash puts a drop.
        WaterRingsAtRainHash = "water_rings_at_rain_hash",
        /// #2760: a ring started when a drawn frame first passes its occurrence, kept as state.
        WaterRingsStartOnDrawnFrame = "water_rings_start_on_drawn_frame",
        /// #3034: the water's surface from below drawn with an index of 1: no cone.
        WaterBelowIorOne = "water_below_ior_one",
        /// #3034: under water, a color dimmed by its point's depth below the surface.
        WaterBelowTintByDepth = "water_below_tint_by_depth",
        /// #3034: the water's surface from below showing what is above it at every angle.
        WaterBelowSkyAtEveryAngle = "water_below_sky_at_every_angle",
        WaterPlanarMirror = "water_planar_mirror",
        /// #290's wrong hidden views (tests/acceptance/290/README.md: Planted programs).
        HiddenViewDrawsWhereVisible = "hidden_view_draws_where_visible",
        HiddenViewWithoutOwnDepth = "hidden_view_without_own_depth",
        HiddenViewWritesIds = "hidden_view_writes_ids",
        HiddenViewAfterStatus = "hidden_view_after_status",
        /// #3033's wrong seas (tests/acceptance/3033/README.md: Planted programs): every amplitude
        /// of the table halved; every row at the longest wave's speed; only its four longest kept.
        WaterSeaAmplitudesHalved = "water_sea_amplitudes_halved",
        WaterSeaSpeedOfLongest = "water_sea_speed_of_longest",
        WaterSeaDrawsFourLongest = "water_sea_draws_four_longest",
        /// #971: the local tone map's base brought back up with a range weight of 1 at every tap.
        LocalBaseIgnoresEdges = "local_base_ignores_edges",
        /// #971: the local tone map's pyramid has the look's `levels` at every output size.
        LocalPyramidFixedLevels = "local_pyramid_fixed_levels",
        /// #854's wrong program: the renderer compiles its pipelines in the first frame.
        CompilesOnFirstFrame = "compiles_on_first_frame",
        /// #777's wrong programs (tests/acceptance/777/README.md: Planted programs).
        BudgetsEachWindow = "budgets_each_window",
        StepsMainWindow = "steps_main_window",
        TellsFirstStepOnly = "tells_first_step_only",
        /// #140's wrong programs (tests/acceptance/140/gpu/README.md: Planted programs).
        WithholdsInCode = "withholds_in_code",
        PicksFirstAdapter = "picks_first_adapter",
        InstallsStalePipelines = "installs_stale_pipelines",
        ReadsPastBuffer = "reads_past_buffer",
        WritesNan = "writes_nan",
        ReadsPixelsOnly = "reads_pixels_only",
        /// #140's (tests/acceptance/140/view/README.md: Planted programs): the live GPU layer's
        /// read-back has one pixel one code value off in one channel.
        ShiftsGpuPixel = "shifts_gpu_pixel",
        /// #386's wrong programs (tests/acceptance/386/README.md: Planted programs).
        BilinearOnly = "bilinear_only",
        UpscaleReadsPreviousFrame = "upscale_reads_previous_frame",
        ExportsLiveSurface = "exports_live_surface",
        SlowUpscale = "slow_upscale",
        StatusBeforeUpscale = "status_before_upscale",
        StatusWithoutDepth = "status_without_depth",
        OutlinesBeforeUpscale = "outlines_before_upscale",
        /// #1174's wrong program: screen-size labels drawn in the geometry pass, before the upscale.
        LabelsBeforeUpscale = "labels_before_upscale",
        /// #1173's wrong programs (tests/acceptance/1173/README.md: Planted programs).
        SingleSampleTargets = "single_sample_targets",
        ClaimsMsaaOverSingleSample = "claims_msaa_over_single_sample",
        PuffBlockCopy = "puff_block_copy",
        ResolveAccumulatesFrames = "resolve_accumulates_frames",
        EnvironmentTextureRace = "environment_texture_race",
        /// #385's wrong programs (tests/acceptance/385/README.md: Planted programs): the GPU layer's
        /// solid fills two codes redder; GPUI's glyph quads half a device px right; Vello GPU on
        /// whatever its spike record says; each sector of a group composited on its own.
        ShiftsFillTwoCodes = "shifts_fill_two_codes",
        ShiftsGlyphQuads = "shifts_glyph_quads",
        PathsWithoutEdgeCoverage = "paths_without_edge_coverage",
        TrianglesCoveredApart = "triangles_covered_apart",
        IgnoresSpike = "ignores_spike",
        SectorsSourceOver = "sectors_source_over",
        NinePatchStretchesWhole = deep_canvas_marks::nine_patch::STRETCHES_WHOLE,
        /// #420's wrong programs (tests/acceptance/420/README.md: Planted programs): particles
        /// stepped from the last frame; mesh edges read unwelded, or drawn without the depth test;
        /// a shared result released when a revision drops its last reader.
        ParticlesIntegrate = "particles_integrate",
        /// #419's wrong programs (tests/acceptance/419/README.md: Assumed surfaces 11).
        VelocityFromTransform = "velocity_from_transform",
        SamplerStepsWorld = "sampler_steps_world",
        VelocityPairsByIndex = "velocity_pairs_by_index",
        SettleResetsEachFrame = "settle_resets_each_frame",
        SamplerHoldsCamera = "sampler_holds_camera",
        ShutterSamplesOutgoingCamera = "shutter_samples_outgoing_camera",
        VelocityOpenOutgoingCamera = "velocity_open_outgoing_camera",
        ShutterZeroesMotion = "shutter_zeroes_motion",
        /// #173's wrong programs (tests/acceptance/173/README.md: Planted programs): a resolve that
        /// keeps the grid frame before its window; a determinism check that hashes the live view's
        /// resolved frames; a window grid at the display's refresh; outlines drawn into the window.
        KeepsFramePastWindow = "keeps_frame_past_window",
        DeterminismHashesLiveView = "determinism_hashes_live_view",
        GridAtRefresh = "grid_at_refresh",
        OutlinesInHistory = "outlines_in_history",
        EdgesUnwelded = "edges_unwelded",
        EdgesSkipDepth = "edges_skip_depth",
        /// #1640's: crease lines keep the edges below their angle, derive their set every frame, or
        /// read their dash in the other size space.
        CreaseBelowAngle = "crease_below_angle",
        EdgesDeriveEveryFrame = "edges_derive_every_frame",
        EdgesDashOtherSpace = "edges_dash_other_space",
        /// By name: #1782's (tests/acceptance/1782/README.md: Planted programs), a crease line's wrong
        /// picker and a hidden style's span classifiers, cache, edge IDs and dash; and #853's two.
        Named(&'static str),
        ReleasesAtRevision = "releases_at_revision",
        /// #417's: the look switch's clock stops at the request, before the new look is on screen.
        StopsAtRequest = "stops_at_request",
        /// #462's (tests/acceptance/462/README.md: Planted programs): strokes at the last frame's
        /// camera; a region edge's sides clipped apart; status in the look; motifs in the document.
        StrokesFromPreviousFrame = "strokes_from_previous_frame",
        RegionSidesClipIndependently = "region_sides_clip_independently",
        StatusInLook = "status_in_look",
        MotifsWriteDocument = "motifs_write_document",
        /// #421's (tests/acceptance/421/README.md: Planted programs): winding without the world
        /// determinant; ties by a turning submission order; lumens over a cone; status tone mapped.
        WindingIgnoresDeterminant = "winding_ignores_determinant",
        TiesBySubmission = "ties_by_submission",
        TiesRankOnSetChange = "ties_rank_on_set_change",
        SpotCountsCone = "spot_counts_cone",
        StatusBeforeToneMap = "status_before_tone_map",
        /// #418's: the bloom's lens dirt laid over the frame instead of multiplying its light.
        DirtOverlay = "dirt_overlay",
        /// #429's wrong programs (tests/acceptance/429/README.md: Planted programs).
        RenderBackDrawsLiveOnly = "render_back_draws_live_only",
        TakesDeclaredClass = "takes_declared_class",
        AttributeStride16 = "attribute_stride_16",
        PartialUpdate2Bytes = "partial_update_2_bytes",
        RecopiesWholeColumn = "recopies_whole_column",
        F32CompareFloorExact = "f32_compare_floor_exact",
        TrustsWriteIndex = "trusts_write_index",
        DropsSwizzleLast = "drops_swizzle_last",
        NoiseWeightHalved = "noise_weight_halved",
        AddsWholeIntervals = "adds_whole_intervals",
        JudgesAddedIntervals = "judges_added_intervals",
        SettlesWithFallback = "settles_with_fallback",
        /// #423's wrong programs: the metallic-roughness map decoded from sRGB; a PNG's gAMA applied as
        /// it decodes; every map sampled at anisotropy 1; a KTX2 normal map transcoded as sRGB color.
        MrFromSrgb = "mr_from_srgb",
        AppliesImageGamma = "applies_image_gamma",
        AnisotropyOne = "anisotropy_one",
        NormalMapAsSrgb = "normal_map_as_srgb",
        ThicknessFromSrgb = "thickness_from_srgb",
        /// #422's wrong programs (tests/acceptance/422/README.md: Planted programs): every final
        /// target black; the puffs not drawn; a cascade kept while the solid count holds; the
        /// environment prefiltered one mip a frame; the specular lobe uncompensated, or compensated on
        /// environment light alone; metallic premixed into one F0 before shading.
        DrawsBlack = "draws_black",
        /// #463's wrong program: `art.halftone_pop` drawn with `art.dot`'s passes.
        HalftonePopTakesDotPasses = "halftone_pop_takes_dot_passes",
        /// #1857's wrong program: a look's check admits a line profile's break of 0, and draws it.
        ProfileAdmitsZeroBreaks = "profile_admits_zero_breaks",
        /// #1561's wrong programs (tests/acceptance/1561/README.md: Planted programs): a live window
        /// that hands a 2D document's frames no page and none of its look's drawn fields; and a
        /// frame that reuses the last frame's marks drawn with no page.
        LivePassesNoPage = "live_passes_no_page",
        ReuseDropsPage = "reuse_drops_page",
        DropsClouds = "drops_clouds",
        /// #424's wrong programs.
        AddWritesDepth = "add_writes_depth",
        AddWithoutDepthTest = "add_skips_depth_test",
        IdsByDrawPosition = "ids_by_draw_position",
        GpuCullByCenter = "gpu_cull_by_center",
        CountReadBack = "count_read_back",
        CompactInReverse = "compact_in_reverse",
        IdsByCompactedRow = "ids_by_compacted_row",
        RowAsElement = "row_as_element",
        DispatchWithoutGuard = "dispatch_without_guard",
        /// #1637's wrong programs (tests/acceptance/1637/README.md: Planted programs).
        PyramidFromPreviousFrame = "pyramid_from_previous_frame",
        OcclusionByCentre = "occlusion_by_centre",
        OcclusionInCascades = "occlusion_in_cascades",
        OcclusionInProbeCaptures = "occlusion_in_probe_captures",
        IdsIgnoreMask = "ids_ignore_mask",
        CutsColorOnly = "cut_color_only",
        SoftNoiseFromFrame = "soft_noise_from_frame",
        LocalMapStale = "local_map_stale",
        /// #2034's twins: slots in arrival order, the fixed caps kept, hysteresis, a filter in the
        /// tile's texels, a tile's key without its size.
        TileArrivalOrder = "tile_arrival_order",
        TileKeepsFixedCaps = "tile_keeps_fixed_caps",
        TileHysteresis = "tile_hysteresis",
        TileFilterInTexels = "tile_filter_in_texels",
        TileKeyWithoutSize = "tile_key_without_size",
        IesPeakNormalized = "ies_peak_normalized",
        CascadeUnsnapped = "cascade_unsnapped",
        CascadeFilterInTexels = "cascade_filter_in_texels",
        SunShadowAcne = "sun_shadow_acne",
        SunShadowDroppedAtGrazing = "sun_shadow_dropped_at_grazing",
        CascadeNoPenumbraReach = "cascade_no_penumbra_reach",
        LocalMapIgnoresT = "local_map_ignores_t",
        LocalMapRekeysOnAnyT = "local_map_rekeys_on_any_t",
        CutKeyOmitsPlanes = "cut_key_omits_planes",
        SinglePixelPick = "single_pixel_pick",
        /// #1976's: a hit's point put back from the depth target.
        HitFromDepth = "hit_from_depth",
        CascadeCacheKeepsStale = "cascade_cache_keeps_stale",
        PrefilterOverFrames = "prefilter_over_frames",
        UncompensatedLobe = "uncompensated_lobe",
        CompensatesEnvironmentOnly = "compensates_environment_only",
        PremixedMetallic = "premixed_metallic",
        /// #425's wrong programs (tests/acceptance/425/README.md: Planted programs): a band or the
        /// light cut held by session hysteresis; a band change faded over wall-clock time; a mesh
        /// level chosen from the previous frame's view; band masks keyed per band; the blend level
        /// computed in f32 from the drawn frame; a climb that never steps down; canonical renders at
        /// the live rung; a frame-health drop climbed again without a view change.
        BandHysteresis = "band_hysteresis",
        LightCutHysteresis = "light_cut_hysteresis",
        /// #506's wrong programs (tests/acceptance/506/README.md: Planted programs): an eye inset
        /// drawn from the eye through a frustum centred on the window, its picture laid on the face's
        /// corners; a view overlay that reads the main view's backdrop, mirror or light cut from the
        /// same frame; an inset's premultiplied render sampled as straight alpha.
        EyeInsetCentredFrustum = "eye_inset_centred_frustum",
        OneBackdropPerFrame = "one_backdrop_per_frame",
        OneMirrorPerFrame = "one_mirror_per_frame",
        OneLightCutPerFrame = "one_light_cut_per_frame",
        InsetPremultipliedAsStraight = "inset_premultiplied_as_straight",
        /// #298's wrong programs (tests/acceptance/298/README.md: Planted programs): a clamp of each
        /// axis on its own, of an unmirrored behind-camera projection, and to the frame instead of the
        /// safe frame; a driver that reads the frame before's `edge` and `edge_angle`; a leader that
        /// draws while its overlay is clamped.
        ClampEachAxis = "clamp_each_axis",
        ClampUnmirroredBehind = "clamp_unmirrored_behind",
        ClampToFrame = "clamp_to_frame",
        EdgeFromPreviousFrame = "edge_from_previous_frame",
        LeaderDrawsWhileClamped = "leader_draws_while_clamped",
        BandFadeByWallClock = "band_fade_by_wall_clock",
        LevelByEarlierFrame = "level_by_earlier_frame",
        BandMasksIndependent = "band_masks_independent",
        BlendLevelOnGpu = "blend_level_on_gpu",
        ClimbNeverStepsDown = "climb_never_steps_down",
        CanonicalClimbs = "canonical_climbs",
        ReclimbsWithoutViewChange = "reclimbs_without_view_change",
        /// #2017's wrong programs (tests/acceptance/2017/README.md: Assumed surfaces 8): a terrain
        /// tile's level by its distance alone, as a 1920 × 1080 view would choose it at every size;
        /// each tile shaded from its level's own vertex normals.
        TerrainLodByDistance = "terrain_lod_by_distance",
        TerrainShadesOwnLevelNormals = "terrain_shades_own_level_normals",
        /// #428's wrong programs (tests/acceptance/428/README.md: Planted programs).
        DropsDispersion = "drops_dispersion",
        AbsorptionIgnoresThickness = "absorption_ignores_thickness",
        TransmissionIgnoresRoughness = "transmission_ignores_roughness",
        DispersionSamplesOnce = "dispersion_samples_once",
        SpecularColorIgnored = "specular_color_ignored",
        IridescenceIgnoresThickness = "iridescence_ignores_thickness",
        DiffuseLambert = "diffuse_lambert",
        OrenNayarUncompensated = "oren_nayar_uncompensated",
        RetroreflectionIgnored = "retroreflection_ignored",
        FlakesByPixel = "flakes_by_pixel",
        // #481: the subsurface spread takes every tap, whatever part it lands on; the spread light is
        // added to the whole diffuse.
        SubsurfaceAcrossParts = "subsurface_across_parts",
        SubsurfaceAddsToDiffuse = "subsurface_adds_to_diffuse",
        // #486: a lobe output multiplies its field; occlusion scales the direct light and emission
        // too; core.bump@1 ignores the tangent's handedness; coat_normal bends the base lobes too;
        // the check admits a lobe the material lacks, which the frame it first runs compiles.
        LobeOutputScalesField = "lobe_output_scales_field",
        OcclusionScalesDirect = "occlusion_scales_direct",
        BumpIgnoresHandedness = "bump_ignores_handedness",
        CoatNormalBendsBase = "coat_normal_bends_base",
        MissingLobeTurnedOn = "missing_lobe_turned_on",
        BumpUnbounded = "bump_unbounded",
        // #485: core.light@1 without its Fresnel term; core.ambient@1 adding 0.01 × n.z; the light
        // loop handing `light` a shadow of 1, calling it for the lights the policy cut too, handing
        // `ambient` the world-space normal, and handing both `v` away from the eye.
        LightDropsFresnel = "light_drops_fresnel",
        AmbientAddsNz = "ambient_adds_nz",
        LoopShadowOne = "loop_shadow_one",
        LoopCallsCutLights = "loop_calls_cut_lights",
        LoopWorldNormal = "loop_world_normal",
        LoopViewAway = "loop_view_away",
        // #1634 (tests/acceptance/1634/README.md: Planted programs): fill lights under the key
        // lights' 32; a cluster pass that appends lights as they arrive; a cluster's cap that keeps
        // the first of the document's order; an automatic range cut at a fixed 0.05 lx.
        FillTop32 = "fill_top_32",
        ClusterArrivalOrder = "cluster_arrival_order",
        ClusterCapByListOrder = "cluster_cap_by_list_order",
        AutoRangeFixedCut = "auto_range_fixed_cut",
        CoverKeepsPlanarUv = "cover_keeps_planar_uv",
        TriplanarByShadedNormal = "triplanar_by_shaded_normal",
        // #483: the structural steps' wrong programs.
        IterateFeedsFirst = "iterate_feeds_first",
        SortTiesDecreasing = "sort_ties_decreasing",
        CompactByAtomic = "compact_by_atomic",
        IndexWraps = "index_wraps",
        MipsLevel0Only = "mips_level0_only",
        MipsKeptUnderOldKey = "mips_kept_under_old_key",
        PoolWithoutClear = "pool_without_clear",
        // #252: stepped carried state's wrong programs.
        StepsPerFrame = "steps_per_frame",
        RingKeepsEveryCheckpoint = "ring_keeps_every_checkpoint",
        CarriedClassExact = "carried_class_exact",
        // #1993: stepped grids' and fields' wrong programs (tests/acceptance/1993/*/README.md).
        StepReadsLivePointer = "step_reads_live_pointer",
        RingCheckpointsTexturesOnAlternateSteps = "ring_checkpoints_textures_on_alternate_steps",
        RestoreStartsFromClearValue = "restore_starts_from_clear_value",
        CheckSkipsBound = "check_skips_bound",
        // #464: print and pixel looks' wrong programs (tests/acceptance/464/README.md).
        VignettePixels = "vignette_pixels",
        GrainFromT = "grain_from_t",
        PartialCoverage = "partial_coverage",
        PuffFullOpacity = "puff_full_opacity",
        LightAfterUpscale = "light_after_upscale",
        FlickerWallTime = "flicker_wall_time",
        PixelFontOutlined = "pixel_font_outlined",
        // #1619: the screen's wrong programs (tests/acceptance/1619/README.md: Planted programs).
        ConvergenceAngleIgnored = "convergence_angle_ignored",
        TrackingWallTime = "tracking_wall_time",
        /// #1413's wrong programs (tests/acceptance/1413/README.md: Planted programs).
        KeepsLatestError = "keeps_latest_error",
        ReopensTightLoop = "reopens_tight_loop",
        ResizeLeavesRendering = "resize_leaves_rendering",
        /// #1899's wrong programs (tests/acceptance/1899/README.md: Planted programs).
        RepeatsLastReading = "repeats_last_reading",
        DropsUnresolvedFrames = "drops_unresolved_frames",
        LadderActsInBudgetRun = "ladder_acts_in_budget_run",
        ReaderCountsEveryProcess = "reader_counts_every_process",
        JudgeIgnoresGpuOthers = "judge_ignores_gpu_others",
        ReaderZeroWhenUnread = "reader_zero_when_unread",
        JudgesTimeAlone = "judges_time_alone",
        CountsClearAsWritten = "counts_clear_as_written",
        /// #1903's wrong programs (tests/acceptance/1903/README.md: Planted programs).
        TimesEachPassAlone = "times_each_pass_alone",
        TakesFirstMeasurementAsLimit = "takes_first_measurement_as_limit",
        HoldsInput = "holds_input",
        HeldInputMeterAtEncode = "held_input_meter_at_encode",
        BindGroupPerItem = "bind_group_per_item",
        UploadsEveryTransform = "uploads_every_transform",
        WarmsPerItem = "warms_per_item",
        TimesOnlyScene = "times_only_scene",
        WaitClockAfterWarmup = "wait_clock_after_warmup",
        /// #1937's wrong chooser (tests/acceptance/1937/README.md: Planted programs).
        PicksLargestGain = "picks_largest_gain",
        /// #503's wrong programs: a point set's video frame chosen at a time that advances only on a
        /// played step, so a session opened later or a seek keeps the frame decoded before it; the
        /// video background's frame prefiltered into the environment, keyed per frame.
        PointVideoKeepsFrameBeforeSeek = "point_video_keeps_frame_before_seek",
        VideoBackgroundPrefiltered = "video_background_prefiltered",
        /// #449's wrong programs (tests/acceptance/449/README.md: Planted programs).
        CountCap65536EveryClass = "count_cap_65536_every_class",
        CountCap1048576EveryClass = "count_cap_1048576_every_class",
        BounceFirstTwoPlanes = "bounce_first_two_planes",
        LandFloorPlaneOnly = "land_floor_plane_only",
        DragFirstOrder = "drag_first_order",
        DragEuler120 = "drag_euler_120",
        TurbulenceTableZeros = "turbulence_table_zeros",
        BoundsEmitRegionOnly = "bounds_emit_region_only",
        HidesAtSpanEnd = "hides_at_span_end",
        SurfaceTrianglesUniform = "surface_triangles_uniform",
        SurfaceBindPose = "surface_bind_pose",
        InheritPreviousFrame = "inherit_previous_frame",
        BoundsBindPose = "bounds_bind_pose",
        LandDownMapOnly = "land_down_map_only",
        LandOneLayer = "land_one_layer",
        LandLayersAnyFacing = "land_layers_any_facing",
        LandUpFacesAlong = "land_up_faces_along",
        StretchByFrameInterval = "stretch_by_frame_interval",
        StretchNormalsByScale = "stretch_normals_by_scale",
        /// #450's: a whole trail drawn from the frames drawn so far (tests/acceptance/450/README.md).
        TrailAppendsPerFrame = "trail_appends_per_frame",
        /// #265's (tests/acceptance/265/README.md: Planted programs): a world-space emitter's anchor
        /// kept from the frames drawn, a trail through a linear array's stored steps, and a wake
        /// that keeps the last frame's samples.
        AnchorKeptFromFrame = "anchor_kept_from_frame",
        TrailReadsStoredSteps = "trail_reads_stored_steps",
        WakeKeepsLastFrame = "wake_keeps_last_frame",
        /// #451's: particles on a vector field's stream move instead in a straight line along the
        /// field's arrow at their birth point (tests/acceptance/451/README.md: The planted program).
        ParticlesFollowArrows = "particles_follow_arrows",
        /// #226's wrong programs (tests/acceptance/226/README.md: The planted programs).
        AxesModAppliesTransform = "axes_mod_applies_transform",
        Axes3dOwnTickRule = "axes3d_own_tick_rule",
        AxesModMapsEveryFrame = "axes_mod_maps_every_frame",
        /// #269's wrong programs (tests/acceptance/269/README.md: Plants): a played frame's grid image
        /// holds the step before its own; a pixel takes its cell's role before the rebuild.
        GridKeepsPreviousStep = "grid_keeps_previous_step",
        GridRoleBeforeRebuild = "grid_role_before_rebuild",
        SimplifyKeepsFallingLevel = "simplify_keeps_falling_level",
        ProbeCopiesReportedErrors = "probe_copies_reported_errors",
        MergeSharesByPositions = "merge_shares_by_positions",
        CollectionProxyIgnoresMemberEdit = "collection_proxy_ignores_member_edit",
        StatusColorsInDark = "status_colors_in_dark",
        PrintsHiddenCoverage = "prints_hidden_coverage",
        KnockoutPassPerMark = "knockout_pass_per_mark",
        TransformAfterStatusMarks = "transform_after_status_marks",
        TransformReadsAmbientOcio = "transform_reads_ambient_ocio",
        StatusCheckSkipsTransform = "status_check_skips_transform",
    }
}

impl Planted {
    fn parse(name: &str) -> Option<Planted> {
        let composed = || deep_groups_render::Planted::named(name).map(Planted::Composed);
        let ao = || AoPlant::named(name).map(Planted::Ao);
        let listed = || {
            let named = deep_canvas_scene3d::spans::PLANTED.iter().map(|p| p.0);
            named
                .chain(particles::PLANTED)
                .chain(paint::PLANTED)
                .chain(frames::PLANTED)
                .chain(budget::PLANTED)
                .chain(liveview::PLANTED)
                .chain(view_rectangle::PLANTED)
                .chain(flat::PLANTED)
                .chain(passes::planted_names())
                .chain(deep_canvas_effects::source::PLANTED.iter().copied())
                .chain(deep_scene3d_render::cull::PLANTED)
                .chain(deep_scene3d_render::air::PLANTED)
                .chain(deep_scene3d_render::colored::PLANTED)
                .chain([deep_canvas_scene3d::atmosphere::PLANTED])
                .chain([deep_canvas_scene3d::shade::SHIFTED])
                .chain([deep_canvas_scene3d::inset::LIT_DRAPE])
                .chain([deep_canvas_scene3d::volume::PLANTED_BACKGROUND_FOG])
                .chain(deep_scene3d_render::volumes::PLANTED)
                .chain(deep_scene3d_render::data_volume::PLANTED)
                .chain(deep_scene3d_render::targets::PLANTED)
                .chain(deep_scene3d_render::lens_resample::PLANTED)
                .chain([deep_canvas_scene3d::volume::PLANTED_WINDOW_UNMEASURED])
                .chain(deep_canvas_scene3d::logic_mesh::PLANTED)
                .chain(deep_canvas_scene3d::cycle::PLANTED)
                .chain(deep_canvas_scene3d::light::PLANTED_SUNS)
                .chain(deep_canvas_scene3d::icons::PLANTED)
                .chain(worker::PLANTED)
                .chain(effects::PLANTED)
                .chain(deep_canvas_effects::check::FLATTENING_PLANTED)
                .chain(deep_canvas_scene3d::bake::PLANTED)
                .chain(deep_effects_render::emission::PLANTED)
                .chain(session3::PLANTED)
                .chain(deep_canvas_scene3d::gltf::PLANTED)
                .chain(deep_canvas_motion::states::PLANTED)
                .chain(deep_canvas_scene3d::gltf::groom::PLANTED)
                .chain(envelope::OPENS_PLANTED)
                .chain(op_arrays::PLANTED)
                .chain(deep_physics_rapier::ragdoll::PLANTED)
                .chain(finals::PLANTED)
                .chain(planted_doc::PLANTED)
                .chain(deep_scene3d_render::path::PLANTED.map(|p| p.0))
                .chain(deep_scene3d_render::path::CATCH_PLANTED)
                .find(|p| *p == name)
                .map(Planted::Named)
        };
        Planted::named(name)
            .or_else(composed)
            .or_else(ao)
            .or_else(listed)
    }

    pub(crate) fn composed(self) -> Option<deep_groups_render::Planted> {
        match self {
            Planted::Composed(planted) => Some(planted),
            _ => None,
        }
    }
}

pub struct App {
    pub cx: HeadlessAppContext,
    pub worker: Worker,
    pub backend: Backend,
    pub planted: Option<Planted>,
    /// The `--planted` name, which a process the app starts runs under too (#1903).
    pub planted_name: Option<String>,
    pub decision: Decision,
    pub declarations: Declarations,
    /// Dark declarations in the order they were recorded.
    pub dark: Vec<(String, String)>,
    pub window: Option<Win>,
    pub scenes: HashMap<String, Arc<Scene>>,
    /// Each scene session's UI side, routed GPUI's surface reports.
    pub watched: HashMap<String, deep_gpu::view::Ui>,
    /// The compile-thread job held open, and how many jobs were held (#140).
    pub held: Option<compile::Held>,
    pub jobs: u64,
    /// A validation lane's run (`--validation`, #140).
    pub validation: bool,
    /// Whether Vello GPU draws 2D writer layers, by its spike record (#385).
    pub vello: marks2d::Gate,
    /// The run's decode worker and the maps it made (#423).
    pub made: textures::Made,
    /// #458: what a `relation` call's draw reads beside view3d's own targets (`exposed`,
    /// `geometry_normal`, `lighting`); empty for every other call.
    pub relation_reads: std::collections::BTreeSet<&'static str>,
    pub rectangle: Option<view_rectangle::Rectangle>,
    /// #458: the adapter the full lane's configuration names, which only the planted lane reads.
    pub lane_adapter: Option<full_lane::Adapter>,
    pub memo: Arc<deep_canvas_scene3d::memo::Memo>,
    given_light: Option<Vec<[f32; 4]>>,
    pub training_threads: Option<usize>,
    pub guiding_probe: Option<(u64, Option<deep_scene3d_render::path::guiding::Tree>)>,
}

impl App {
    /// The app's planted program as the compositor's render crate names it (#1561).
    pub(crate) fn composed(&self) -> Option<deep_groups_render::Planted> {
        self.planted.and_then(Planted::composed)
    }

    pub fn scene(&mut self, path: &str) -> Result<Arc<Scene>, Value> {
        if let Some(s) = self.scenes.get(path) {
            return Ok(s.clone());
        }
        let scene = Arc::new(Scene::load(path).map_err(|e| refused("bad_input", e))?);
        self.scenes.insert(path.to_string(), scene.clone());
        Ok(scene)
    }

    /// The run's window at `size`, opened (or reopened at another size).
    pub fn window(&mut self, size: [u32; 2]) -> Result<&Win, Value> {
        if self.window.as_ref().is_none_or(|w| w.size != size) {
            if let Some(old) = self.window.take() {
                old.close(&mut self.cx);
            }
            self.window = Some(Win::open(&mut self.cx, size).map_err(|e| refused("no_window", e))?);
        }
        Ok(self.window.as_ref().expect("opened above"))
    }

    fn health(&self) -> Value {
        json!({"readings": self.decision.readings})
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    // #423: a copy of this binary started as the run's decode worker (deep-codecs).
    let first = args.next();
    if first.as_deref() == Some("decode-worker") {
        let rest: Vec<String> = args.collect();
        std::process::exit(mesh_probe::serve(&rest));
    }
    // #149: a copy of this binary started as a film's encode tool.
    if first.as_deref() == Some("encode-tool") {
        let rest: Vec<String> = args.collect();
        std::process::exit(deep_codecs::serve(deep_codecs::ENCODE_TOOL, &rest));
    }
    if first.as_deref() != Some("run") {
        bad_input();
    }
    let (mut backend, mut planted, mut planted_name) = (Backend::Gpu, None, None);
    let (mut startup, mut validation) = (Startup::default(), false);
    let mut headless = false;
    #[allow(unused_mut)]
    let mut training_threads = None;
    // The planted reopen (#1413, test-faults): the first n reopens fail, or every one.
    #[allow(unused_mut)]
    let mut fail_reopen: Option<Option<u64>> = None;
    // The shipped record, or in test-spike builds the one `--spike-record` names.
    #[allow(unused_mut)]
    let mut spike = marks2d::SPIKE.to_string();
    while let Some(a) = args.next() {
        match a.as_str() {
            #[cfg(feature = "test-spike")]
            "--spike-record" => match args.next().map(std::fs::read_to_string) {
                Some(Ok(text)) => spike = text,
                _ => bad_input(),
            },
            "--headless" => headless = true,
            "--backend" => match args.next().as_deref() {
                Some("noop") => backend = Backend::Noop,
                _ => bad_input(),
            },
            "--planted" => match args.next().and_then(|n| Some((Planted::parse(&n)?, n))) {
                Some((p, name)) => {
                    planted_name = Some(name);
                    planted = Some(p)
                }
                None => bad_input(),
            },
            "--withhold" => match args.next().as_deref().and_then(deep_gpu::seam::row) {
                Some(r) => startup.withhold.push(r.feature),
                None => bad_input(),
            },
            "--validation" => validation = true,
            #[cfg(feature = "test-faults")]
            "--fail-reopen" => match args.next().as_deref() {
                Some("always") => fail_reopen = Some(None),
                Some(n) => match n.parse() {
                    Ok(n) => fail_reopen = Some(Some(n)),
                    Err(_) => bad_input(),
                },
                None => bad_input(),
            },
            #[cfg(feature = "test-seam")]
            "--ray-verdicts" => match args.next().map(std::fs::read_to_string) {
                Some(Ok(text)) => match deep_gpu::seam::Verdicts::parse(&text) {
                    Ok(v) => startup.verdicts = v,
                    Err(_) => bad_input(),
                },
                _ => bad_input(),
            },
            #[cfg(feature = "test-seam")]
            "--training-threads" => match args
                .next()
                .and_then(|n| n.parse::<usize>().ok())
                .filter(|n| *n > 0)
            {
                Some(n) => training_threads = Some(n),
                None => bad_input(),
            },
            #[cfg(feature = "test-seam")]
            "--adapters" => match args.next().as_deref().and_then(seam::test_adapters) {
                Some(a) => startup.adapters = Some(a),
                None => bad_input(),
            },
            #[cfg(feature = "test-seam")]
            "--quirks" => match args.next().map(std::fs::read_to_string) {
                Some(Ok(text)) => match deep_gpu::seam::Quirks::parse(&text) {
                    Ok(q) => startup.quirks = q,
                    Err(_) => bad_input(),
                },
                _ => bad_input(),
            },
            _ => bad_input(),
        }
    }
    if let Some(p) = env_plant::lit_drape().filter(|_| planted.is_none()) {
        (planted, planted_name) = (Planted::parse(&p), Some(p));
    }
    let Ok(vello) = marks2d::Gate::read(&spike, planted == Some(Planted::IgnoresSpike)) else {
        bad_input();
    };
    startup.picks_first = planted == Some(Planted::PicksFirstAdapter);
    startup.withholds_in_code = planted == Some(Planted::WithholdsInCode);
    startup.class_by = match planted {
        Some(Planted::Named(session3::AUTO_BY_NAME)) => deep_gpu::seam::ClassBy::Name,
        Some(Planted::Named(session3::AUTO_UNNAMED_AS_HARDWARE)) => {
            deep_gpu::seam::ClassBy::UnnamedAsHardware
        }
        _ => deep_gpu::seam::ClassBy::Table,
    };
    if validation {
        // Metal reads these as the device opens, so they're set before it does (README: The
        // validation lane).
        for var in validation::ENV {
            std::env::set_var(var, "1");
        }
    }
    #[cfg(target_os = "macos")]
    {
        use deep_shell::ui::gpu_surfaces::{plant, Planted as Patch};
        use deep_shell::ui::path_atlas::Planted as PathPatch;
        plant(match planted {
            Some(Planted::DividesAlpha) => Patch::DividesAlpha,
            Some(Planted::DrawsSurfacesAfterScene) => Patch::AfterScene,
            _ => Patch::None,
        });
        deep_shell::ui::path_atlas::plant(match planted {
            Some(Planted::PathsWithoutEdgeCoverage) => PathPatch::OneSample,
            Some(Planted::TrianglesCoveredApart) => PathPatch::TrianglesApart,
            _ => PathPatch::None,
        });
    }
    let worker = match Worker::start(
        backend,
        &startup,
        planted == Some(Planted::SubmitsOnCompletion),
        planted == Some(Planted::ReleasesBeforeCompletion),
    ) {
        Ok(w) => w,
        Err(r) if r.code == "missing_feature" => {
            println!(
                "{}",
                json!({"ok": false, "code": r.code, "adapter": r.adapter, "missing": r.missing, "reason": r.reason})
            );
            std::process::exit(1);
        }
        Err(r) => {
            println!(
                "{}",
                json!({"ok": false, "code": "no_device", "reason": r.reason})
            );
            std::process::exit(1);
        }
    };
    if let Some(n) = fail_reopen {
        worker.run(move |state| state.gpu.fail_reopens(n));
    }
    let gpu = match worker.call(|state| state.gpu.clone()) {
        Ok(gpu) => gpu,
        Err(reason) => {
            println!(
                "{}",
                json!({"ok": false, "code": "no_device", "reason": reason})
            );
            std::process::exit(1);
        }
    };
    if let Some(Planted::Named(name)) = planted {
        worker.plant(name);
    }
    if headless {
        // The headless canvas worker opens no window and holds no app: no GPUI context, the GPU
        // layer drawn into its offscreen slots (#140).
        serve(|out, call| match call["call"].as_str() {
            Some("snapshot") => {
                worker.serve("snapshot");
                if let Some(stopped) = calls::stopped(&worker) {
                    return stopped;
                }
                let reply = parity::snapshot(&worker, backend, out, call);
                calls::stopped(&worker).unwrap_or(reply)
            }
            _ => refused("bad_input", "the headless worker answers snapshot alone"),
        });
        return;
    }
    // The platform's handoff as this task ships it: macOS passed the conformance fixture, so it
    // hands off zero copy until a conformance run on this machine says otherwise; the noop backend
    // has no surface to share, so it copies.
    let path = if cfg!(target_os = "macos") && backend == Backend::Gpu {
        Path::ZeroCopy
    } else {
        Path::Copy
    };
    let mut app = App {
        cx: window::headless_context(gpu),
        worker,
        backend,
        planted,
        planted_name,
        decision: Decision {
            path,
            fps_cap: None,
            internal_scale: 1.,
            readings: Vec::new(),
        },
        declarations: Declarations::default(),
        dark: Vec::new(),
        window: None,
        scenes: HashMap::new(),
        watched: HashMap::new(),
        held: None,
        jobs: 0,
        validation,
        vello,
        made: Default::default(),
        relation_reads: Default::default(),
        rectangle: None,
        lane_adapter: None,
        memo: Arc::default(),
        given_light: None,
        training_threads,
        guiding_probe: None,
    };
    serve(|out, call| app.call(out, call));
}
