//! Issue #501: exports. A timeline leaves as a file through a sealed `export.target@1` entry:
//! its frames evaluated on a virtual clock in a fresh session with the document's default view
//! (no selection, cutaway or hover reaches them), each raster the one a still draws, hashed with
//! BLAKE3 on the GPU, its audio the mix's samples over the frame's span, the file written by the
//! target's writer under a temporary name and renamed only when whole.
//!
//! Issue #157: an export is all or nothing. Its sound is rendered and held to its profile before
//! any frame; its frames stream to the encode tool as they are drawn, none stored raw, while the
//! GPU hashes and reads each one for film.blank and film.wrap; it holds the machine's GPU lease
//! while it runs; and the delivery is read back from its own bytes in a fresh decode worker
//! (export.color, export.fidelity) before it takes its name. Any failure leaves no file.

mod autoplay;
mod dieline;
mod draft;
mod exr;
mod feed;
mod fidelity;
mod frames;
mod gltf;
mod guards;
mod gzip;
mod lottie;
mod mattes;
mod mesh_files;
mod page;
mod paths;
mod pdf;
mod planes;
mod pptx;
mod printed;
mod program;
mod qualify;
mod reuse;
mod share;
pub(crate) mod sheet;
pub(crate) mod shells;
#[cfg(feature = "test-export-guards")]
pub(crate) mod test_guards;
#[cfg(feature = "test-encode-tools")]
pub(crate) mod test_tools;
pub(crate) mod tools;
// #2892: `ship.bytes` and the ship checks' test server.
pub(crate) mod ship;
mod sources;
mod subset;
mod usd;
mod web;
mod web_gpu;
mod web_sound;
mod wide;
mod work;
pub(crate) use web::full_player;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use deep_canvas::document::frame_rate_of;
use deep_canvas::schedule::{default_view, Scheduler, Session as DocSession};
use deep_canvas::time as clock;
use deep_canvas::timecode;
use deep_canvas_media::analysis::loudness::{self, Loudness};
use deep_canvas_media::captions::{self, Caption};
use deep_canvas_media::delivery::{self, Miss};
use deep_canvas_media::export_checks as rules;
use deep_canvas_media::mix::{amp, Mix, Player};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::frames::drawing_of;
use crate::hub::{EvalTime, Hub, Planted};
use crate::snapshot::Unfit;
use crate::time::{context_of, sample_rate_of};
use frames::{Run, Sink};

/// The export guards' wrong programs (#157), each only to prove its acceptance test fails on it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Guard {
    /// The export's limiter leaves no codec margin.
    NoCodecMargin,
    /// A shard's first sample is rounded instead of floored.
    ShardStartRounds,
    /// The readiness gate counts no disk.
    NoDiskGate,
    /// Each raw frame is kept on disk.
    StoresRawFrames,
    /// export.fidelity compares the frames kept from the export's own pass.
    FidelityKeepsFrames,
    /// film.blank counts only the pixels under its luma floor.
    BlankDarkOnly,
    /// film.wrap compares the last frame with the second.
    WrapAgainstSecond,
    /// #507: the pdf handout's writer leaves stage 4's page out.
    PdfSkipsStage4,
    /// #732: the pptx writer draws each slide's first text item as a picture.
    PptxTitleAsPicture,
    /// #732: the pptx writer leaves the deck's first picture out.
    PptxDropsPicture,
    /// #732: the pptx writer draws every picture of a slide as one, under its native parts.
    PptxFlattens,
    /// #732: the pptx writer writes a status-bound item and its chip as native shapes.
    PptxChipAsShape,
    /// #732: the pptx receipt leaves an item of a picture out.
    PptxReceiptFewer,
    /// #169: the page keys each state by its picture and its controls alone.
    PageKeysByPicture,
    SheetCropsEachFrame,
    SheetDropsBeats,
    /// #169: the page draws its targets only as boxes on each still.
    PageTargetsOnImage,
    /// #468: the glTF export drops a camera's lens shift without a warning.
    GltfDropsShift,
    /// #518: the hand-off never gives the encode job the last frame's buffer.
    HandoffDropsLast,
    /// #518: a frame waits for a free slot with no deadline.
    WaitsForSlotForever,
    /// #518: the conversion pass rounds each block's chroma down, not to nearest.
    Nv12RoundsDown,
    /// #518: the export removes what is at the destination before it finds its tool.
    ClearsDestinationFirst,
    /// #518: the encode tool's session opens only after the first frame is drawn.
    OpensAfterFirstFrame,
    /// #518: a slot's index is sent before the GPU has put the frame in it.
    SendsBeforeHash,
    /// #172: the web export writes the export's time into the index page.
    WebIndexExportTime,
    /// #172: the web export writes a test variant of the player, which alone has probe().
    WebProbeTestVariant,
    /// #172: the web player's device request asks for the adapter's own limits.
    WebRequestsAdapterLimits,
    /// #172: the web player writes a fragment `control.<ID>=<value>` as an input entry.
    WebFragmentWritesEntry,
    WebViewPushesHistory,
    WebViewSetsControl,
    /// #1041: the web player keys its saves by the page's origin alone.
    WebSavesKeyedByOrigin,
    /// #1041: the web player never asks the browser to keep the origin's storage persistent.
    WebSavesNeverAskPersistence,
    /// #189: the web player's Import record takes a record without holding it to its name's hash.
    WebCarryImportSkipsHash,
    /// #1040: the web export leaves out one font it names.
    WebLeavesOutFont,
    /// #1040: the page keys each logic item by its step hash alone.
    PageKeysLogicByStepHash,
    /// #1040: the page keys each state by its picture and the logic module's carried state alone.
    PageKeysByPictureAndLogic,
    /// #1040: the index page starts the player wherever WebGPU is.
    WebIndexChecksWebgpuOnly,
    /// #1040: the index page needs every feature of each `any_of` set.
    WebIndexRequiresEveryAnyOf,
    /// #1490: the web export takes the smallest player set whatever modules the document uses.
    WebPicksSmallestSet,
    /// #1490: the web export takes the full player set whatever modules the document uses.
    WebPicksFullSet,
    /// #1045: the web player keeps no accessibility tree beside its canvas, and no live region.
    WebNoTree,
    /// #1045: the web player announces each readout on every frame it draws, changed or not.
    WebAnnouncesEveryFrame,
    /// #2776: the web export reads no refused web answer, so it carries an entry its answer refuses.
    WebCarriesRefused,
    /// #2856: the web player catches a throw from the core while a piece plays and plays on.
    WebPlaysOnFailure,
    /// #2856: the web player leaves the index page's line that it hasn't started in place.
    WebElementLeavesLine,
    /// #2892: the web export stores the player's WebAssembly as it is.
    WebStoresPlayerAsIs,
    /// #2892: the web player inflates each stored file whole as it arrives, then checks it.
    WebInflatesBeforeCheck,
    /// #2892: the web export writes its time into each stored file's gzip header.
    WebGzipHeaderTime,
    /// #2892: the web export pads the player with 13,000,000 seeded pseudo-random bytes.
    WebPlayerOver12mb,
    /// #2892: the `ship` call's `bytes` sums each file's inflated bytes, not its stored bytes.
    ShipBytesSumsInflated,
    /// #231: the reuse compares what frames show with every reading and status binding left out.
    ReuseAcrossReadings,
    /// #231: the receipt's `wall` is the sum of its eight phases.
    WallSumsPhases,
    /// #231: pipeline compiles are timed under `draw`, not `prepare`.
    BooksCompilesUnderDraw,
    /// #231: a frame that shows what the frame before it showed reuses it whatever that frame's
    /// `valid_until`.
    ReuseIgnoresValidUntil,
    /// #231: one export guard waits 8.4 ms on every frame.
    ExportGuardWaits,
    /// #231: the content key of an item that reads a spectrum array leaves the band levels out.
    KeyWithoutSpectrumBand,
    /// #231: each frame is read back and hashed with BLAKE3 on the CPU.
    HashesOnCpu,
    WebDecodesWithBrowser,
    WebOpusOtherArithmetic,
    WebCountsCompressedBytes,
    WebPassesMp3,
    WebDecodesOnFirstPlay,
    WebSkipsWorkerDecode,
    WebShipsOpusDecoded,
    WebMixesInFrameLoop,
    WebPutsTokenInQuery,
    WebConnectsAtLoad,
    ShareRelativeImage,
    ShareUnescaped,
    ShareEmptyStillAllowed,
    ShareReadsAiField,
    ExrWritesToneMapped,
    ExrDepthHalf,
    MatteFromIdLayer,
    MatteIgnoresFront,
    MatteAtShutterCentre,
    MatteSrgbCurve,
    ManifestByDocumentOrder,
    ManifestLacksValue,
    /// A wrong encoder, muxer or reader in the helper processes, by its name there.
    Codec(&'static str),
    Gltf(&'static str),
}

/// #518: the encode job that reads every frame before it codes the first: the export hands a
/// tool each frame as soon as it is hashed, and the PNG sequence writer keeps them all.
pub(crate) const READS_ALL_FIRST: Guard = Guard::Codec("encode_reads_all_frames_first");

/// The helper processes' wrong programs (#157), by the names they answer to.
const CODEC_PLANTS: [&str; 28] = [
    "opus_other_arithmetic",
    "encode_reads_all_frames_first",
    "encode_full_range_bt601",
    "h264_full_range_under_limited_tags",
    "prores_fed_full_range",
    "prores_premultiplies_straight",
    "encoder_starves_bitrate",
    "encoder_ignores_chapters",
    "video_writer_drops_frame",
    "writer_drops_frame_700",
    "writer_repeats_frame_701",
    "muxer_strips_audio_edit_list",
    "muxer_edit_list_1024",
    "muxer_swaps_channels",
    "muxer_keeps_end_padding",
    "muxer_writes_moov_last",
    "muxer_timescale_600",
    "muxer_timescale_1000",
    "muxer_drops_video_edit_list",
    "reader_pads_last_packet",
    // #1488: every still decoder ignores a photo's EXIF orientation (media::plant_images).
    "decoder_ignores_orientation",
    "hdr_tags_bt709",
    "hdr_video_clamps",
    "intake_keeps_profile_bytes",
    "intake_converts_every_tagged",
    "intake_ignores_gamma",
    "intake_raises_no_notice",
    "probe_decodes_for_tag",
];

/// #501's wrong programs, #1897's and #157's, by the names their acceptance suites give them.
pub(crate) fn planted(name: &str) -> Option<Planted> {
    use Guard as G;
    Some(match name {
        "hash_xors_without_position" => Planted::HashXorsWithoutPosition,
        "span_rounds_each_frame" => Planted::SpanRoundsEachFrame,
        "span_rounds_start" => Planted::SpanRoundsStart,
        "chunk_tree_wrong_order" => Planted::ChunkTreeWrongOrder,
        "range_restarts_timecode" => Planted::RangeRestartsTimecode,
        "export_starts_then_stops" => Planted::ExportStartsThenStops,
        "target_exports_selection" => Planted::TargetExportsSelection,
        "target_writes_baked_channel" => Planted::TargetWritesBakedChannel,
        "target_reader_is_writer" => Planted::TargetReaderIsWriter,
        "mixer_linux_one_step" => Planted::MixerLinuxOneStep,
        "drop_frame_every_tenth_minute" => Planted::DropFrameEveryTenthMinute,
        "timecode_track_zero" => Planted::TimecodeTrackZero,
        "png_premultiplies_straight" => Planted::PngPremultipliesStraight,
        "video_drops_frame_300" => Planted::VideoDropsFrame300,
        "range_starts_one_frame_late" => Planted::RangeStartsOneFrameLate,
        // #525's, reached by `--planted`: a golden verifier and a receipt writer.
        "golden_compares_across_digests" => Planted::GoldenComparesAcrossDigests,
        "receipt_omits_runtime_digest" => Planted::ReceiptOmitsRuntimeDigest,
        // #189's, reached by `--planted`: a restore and a save's binding.
        "restore_loads_old_world" => {
            Planted::Physics(crate::physics::Planted::RestoreLoadsOldWorld)
        }
        "content_leaves_out_worlds" => {
            Planted::Physics(crate::physics::Planted::ContentLeavesOutWorlds)
        }
        "limiter_without_codec_margin" => Planted::Export(G::NoCodecMargin),
        "shard_rounds_first_sample" => Planted::Export(G::ShardStartRounds),
        "export_without_disk_gate" => Planted::Export(G::NoDiskGate),
        "export_stores_raw_frames" => Planted::Export(G::StoresRawFrames),
        "fidelity_keeps_frames" => Planted::Export(G::FidelityKeepsFrames),
        "sheet_crops_each_frame" => Planted::Export(G::SheetCropsEachFrame),
        "sheet_drops_beats" => Planted::Export(G::SheetDropsBeats),
        "blank_counts_dark_only" => Planted::Export(G::BlankDarkOnly),
        "wrap_compares_second_frame" => Planted::Export(G::WrapAgainstSecond),
        "pdf_writer_skips_stage_4" => Planted::Export(G::PdfSkipsStage4),
        "pptx_title_as_picture" => Planted::Export(G::PptxTitleAsPicture),
        "pptx_drops_picture" => Planted::Export(G::PptxDropsPicture),
        "pptx_flattens_behind_text" => Planted::Export(G::PptxFlattens),
        "pptx_chip_as_shape" => Planted::Export(G::PptxChipAsShape),
        "pptx_receipt_lists_fewer" => Planted::Export(G::PptxReceiptFewer),
        "page_keys_by_picture" => Planted::Export(G::PageKeysByPicture),
        "page_targets_on_image" => Planted::Export(G::PageTargetsOnImage),
        "gltf_drops_shift" => Planted::Export(G::GltfDropsShift),
        "handoff_drops_last_buffer" => Planted::Export(G::HandoffDropsLast),
        "export_waits_for_slot_forever" => Planted::Export(G::WaitsForSlotForever),
        "nv12_rounds_chroma_down" => Planted::Export(G::Nv12RoundsDown),
        "export_clears_destination_first" => Planted::Export(G::ClearsDestinationFirst),
        "export_opens_tool_after_first_frame" => Planted::Export(G::OpensAfterFirstFrame),
        "handoff_sends_before_hash" => Planted::Export(G::SendsBeforeHash),
        "web_index_export_time" => Planted::Export(G::WebIndexExportTime),
        "web_probe_test_variant" => Planted::Export(G::WebProbeTestVariant),
        "web_requests_adapter_limits" => Planted::Export(G::WebRequestsAdapterLimits),
        "web_fragment_writes_entry" => Planted::Export(G::WebFragmentWritesEntry),
        "web_view_pushes_history" => Planted::Export(G::WebViewPushesHistory),
        "web_view_sets_control" => Planted::Export(G::WebViewSetsControl),
        "web_saves_keyed_by_origin" => Planted::Export(G::WebSavesKeyedByOrigin),
        "web_saves_never_ask_persistence" => Planted::Export(G::WebSavesNeverAskPersistence),
        "web_carry_import_skips_hash" => Planted::Export(G::WebCarryImportSkipsHash),
        "web_leaves_out_font" => Planted::Export(G::WebLeavesOutFont),
        "page_keys_logic_by_step_hash" => Planted::Export(G::PageKeysLogicByStepHash),
        "page_keys_by_picture_and_logic" => Planted::Export(G::PageKeysByPictureAndLogic),
        "web_index_checks_webgpu_only" => Planted::Export(G::WebIndexChecksWebgpuOnly),
        "web_index_requires_every_any_of" => Planted::Export(G::WebIndexRequiresEveryAnyOf),
        "web_picks_smallest_set" => Planted::Export(G::WebPicksSmallestSet),
        "web_picks_full_set" => Planted::Export(G::WebPicksFullSet),
        "web_no_tree" => Planted::Export(G::WebNoTree),
        "web_announces_every_frame" => Planted::Export(G::WebAnnouncesEveryFrame),
        "web_export_carries_refused" => Planted::Export(G::WebCarriesRefused),
        "web_plays_on_failure" => Planted::Export(G::WebPlaysOnFailure),
        "web_element_leaves_line" => Planted::Export(G::WebElementLeavesLine),
        "web_stores_player_as_is" => Planted::Export(G::WebStoresPlayerAsIs),
        "web_inflates_before_check" => Planted::Export(G::WebInflatesBeforeCheck),
        "web_gzip_header_time" => Planted::Export(G::WebGzipHeaderTime),
        "web_player_over_12mb" => Planted::Export(G::WebPlayerOver12mb),
        "ship_bytes_sums_inflated" => Planted::Export(G::ShipBytesSumsInflated),
        "reuse_across_readings" => Planted::Export(G::ReuseAcrossReadings),
        "receipt_wall_sums_phases" => Planted::Export(G::WallSumsPhases),
        "receipt_books_compiles_under_draw" => Planted::Export(G::BooksCompilesUnderDraw),
        "reuse_ignores_valid_until" => Planted::Export(G::ReuseIgnoresValidUntil),
        "guard_waits_8_4_ms" => Planted::Export(G::ExportGuardWaits),
        "content_key_without_spectrum_band" => Planted::Export(G::KeyWithoutSpectrumBand),
        "export_hashes_on_cpu" => Planted::Export(G::HashesOnCpu),
        "web_decodes_with_browser" => Planted::Export(G::WebDecodesWithBrowser),
        "web_opus_other_arithmetic" => Planted::Export(G::WebOpusOtherArithmetic),
        "web_counts_compressed_bytes" => Planted::Export(G::WebCountsCompressedBytes),
        "web_passes_mp3" => Planted::Export(G::WebPassesMp3),
        "web_decodes_on_first_play" => Planted::Export(G::WebDecodesOnFirstPlay),
        "web_skips_worker_decode" => Planted::Export(G::WebSkipsWorkerDecode),
        "web_ships_opus_decoded" => Planted::Export(G::WebShipsOpusDecoded),
        "web_mixes_in_frame_loop" => Planted::Export(G::WebMixesInFrameLoop),
        "page_puts_token_in_query" => Planted::Export(G::WebPutsTokenInQuery),
        "player_connects_at_load" => Planted::Export(G::WebConnectsAtLoad),
        "share_relative_image" => Planted::Export(G::ShareRelativeImage),
        "share_unescaped" => Planted::Export(G::ShareUnescaped),
        "share_empty_still_allowed" => Planted::Export(G::ShareEmptyStillAllowed),
        "share_reads_ai_field" => Planted::Export(G::ShareReadsAiField),
        "exr_writes_tone_mapped" => Planted::Export(G::ExrWritesToneMapped),
        "exr_depth_half" => Planted::Export(G::ExrDepthHalf),
        "matte_from_id_layer" => Planted::Export(G::MatteFromIdLayer),
        "matte_ignores_front" => Planted::Export(G::MatteIgnoresFront),
        "matte_at_shutter_centre" => Planted::Export(G::MatteAtShutterCentre),
        "matte_srgb_curve" => Planted::Export(G::MatteSrgbCurve),
        "manifest_by_document_order" => Planted::Export(G::ManifestByDocumentOrder),
        "manifest_lacks_value" => Planted::Export(G::ManifestLacksValue),
        other => Planted::Export(match gltf::PLANTS.iter().find(|p| **p == other) {
            Some(p) => G::Gltf(p),
            None => G::Codec(CODEC_PLANTS.iter().find(|p| **p == other)?),
        }),
    })
}

impl Hub<'_> {
    /// Whether #157's wrong program `g` is planted.
    pub(crate) fn guard_planted(&self, g: Guard) -> bool {
        self.scenario.planted == Some(Planted::Export(g))
    }
}

impl Hub<'_> {
    /// The export frame at `t` in `session` on `sched`: straight RGBA rows top-down at `size`
    /// (the drawing's frame when none), over the look's ground when `opaque`. The raster the
    /// still at `t` stores, by construction: 3D writer layers with their 2D items over them, a
    /// film's sides finished and blended, or the canonical 2D raster.
    pub(crate) fn export_frame(
        &mut self,
        sched: &mut Scheduler<'_>,
        session: &mut DocSession,
        doc: &Value,
        t: i64,
        size: Option<[u16; 2]>,
        opaque: bool,
    ) -> Result<(Vec<u8>, [u16; 2]), Unfit> {
        let drawing = self.export_evaluated(sched, session, doc, t)?;
        self.export_drawn(sched, session, doc, t, drawing, size, opaque)
    }

    /// #231: what the export frame at `t` draws, evaluated and not yet drawn: the session's
    /// drawing under the look's boil, with the frame's videos and caption set on the renderer.
    pub(crate) fn export_evaluated(
        &mut self,
        sched: &mut Scheduler<'_>,
        session: &mut DocSession,
        doc: &Value,
        t: i64,
    ) -> Result<crate::frames::Painted, Unfit> {
        // #504: each variant set's pick at `t`, loaded only on the frame it changes.
        crate::played::load_at(sched, session, doc, t);
        let shown = crate::played::at(doc, t);
        let doc = shown.as_ref();
        // #231: the record as the film's clock has it at `t`.
        if !self.media.readings.is_empty() {
            session.set_readings(self.readings_at(t));
        }
        session.frame_leaving(sched, t, &default_view(doc), &["scene3d.lights"]);
        let (block, pictures) = self.videos_at(doc, t, true);
        // #157: a video the decode worker couldn't decode at this frame stops the frame.
        if let Some(id) = undecoded(doc, &block, t) {
            return Err(Unfit {
                code: "decode_error",
                path: format!("items/{id}"),
            });
        }
        self.renderer.videos = pictures;
        self.caption_at(doc, t);
        let drawing = drawing_of(sched, session).ok_or_else(|| Unfit {
            code: "no_drawing",
            path: "frames".into(),
        })?;
        Ok(self.boiled(doc, t, false, drawing))
    }

    /// #231: the record's readings a frame at `t` reads: the scenario's record, then each of the
    /// export's `readings` whose time has come, in the order given.
    fn readings_at(&self, t: i64) -> BTreeMap<String, Value> {
        let mut record = self.readings();
        let t = self.media.readings_until.map_or(t, |until| t.min(until));
        let come = |r: &&Value| r["t"].as_i64().is_some_and(|at| at <= t);
        for change in self.media.readings.iter().filter(come) {
            let Some(handle) = change["handle"].as_str() else {
                continue;
            };
            let object = record
                .entry(handle.to_string())
                .or_insert_with(|| json!({}));
            for field in ["value", "state", "as_of"] {
                if let Some(v) = change.get(field) {
                    object[field] = v.clone();
                }
            }
        }
        record
    }

    /// #231: the frame [`Hub::export_evaluated`] gave `drawing` for, drawn.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn export_drawn(
        &mut self,
        sched: &mut Scheduler<'_>,
        session: &mut DocSession,
        doc: &Value,
        t: i64,
        drawing: crate::frames::Painted,
        size: Option<[u16; 2]>,
        opaque: bool,
    ) -> Result<(Vec<u8>, [u16; 2]), Unfit> {
        let shown = crate::played::at(doc, t);
        let doc = shown.as_ref();
        #[allow(unused_mut)]
        let (mut rgba, size) = if crate::geometry::popup::draws_3d(doc) {
            self.rgba3d(doc, t, &drawing, size)?
        } else {
            let sides = crate::film::program_of(sched, session)
                .and_then(|p| crate::film::sides(&p, doc, t, false));
            let (rgba, _, size) = match sides {
                Some(sides) => self.film_rgba(&drawing, size, &sides, doc, (opaque, Some(t)))?,
                None if opaque => self.printed_frame(doc, t, &drawing, size)?,
                None => self.canonical_rgba(&drawing, doc, size, opaque)?,
            };
            (rgba, size)
        };
        // #903: the tour's pointer, in the overlay above the document's layers.
        self.pointer_over(doc, t, &mut rgba, size);
        #[cfg(feature = "test-export-guards")]
        test_guards::paint(doc, test_guards::frame_of(doc, t), &mut rgba, size, |r| {
            self.look.light.get(r).copied()
        });
        // #1163: the planted renderer seeds its noise from the clock in exports too.
        if self.scenario.planted == Some(Planted::SeedsNoiseFromClock) {
            crate::hub::export_noise(&mut rgba, t);
        }
        Ok((rgba, size))
    }

    /// #157: an opaque 2D frame as the canvas shows it: when the document's look prints (its
    /// grain), its items through the print finish on the GPU, then the caption and the status
    /// marks over them; otherwise the canonical raster.
    fn printed_frame(
        &mut self,
        doc: &Value,
        t: i64,
        drawing: &crate::frames::Painted,
        size: Option<[u16; 2]>,
    ) -> Result<(Vec<u8>, crate::snapshot::Drawn, [u16; 2]), Unfit> {
        let Some(def) = self.print_look(doc, None) else {
            return self.canonical_rgba(drawing, doc, size, true);
        };
        let drawn = self
            .renderer
            .prepare_drawing(drawing, &self.scenario.evidence)?;
        let px = size.unwrap_or_else(|| crate::snapshot::px(drawn.frame.size));
        let Some(mut rgba) =
            self.print_part(&def, doc, &drawn.part(drawn.view, true, false), px, t)?
        else {
            return self.canonical_rgba(drawing, doc, size, true);
        };
        self.caption_over(&mut rgba, px);
        let status = self
            .renderer
            .raster(&drawn.part(drawn.view, false, true), px, None);
        crate::snapshot::over(&mut rgba, &status);
        Ok((rgba, drawn, px))
    }

    /// One shard's sound: the mix's samples over each of its frames' spans (frame k's span starts
    /// at ⌊k·Δ × hz ÷ flicks⌋), from a player sought to the shard's first sample, appended to
    /// `pcm`; each span's SHA-256 over f32le, and whether the master's limiter cut.
    fn export_sound(
        &mut self,
        shard: &Shard,
        mix: &Arc<Mix>,
        pcm: &mut Vec<u8>,
    ) -> (Vec<String>, bool) {
        let hz = mix.rate as u32;
        let span = |k: i64| self.span_start(k, shard.frame, hz);
        let mut player = Player::new(mix.clone(), crate::mixdown::export_planted(self.scenario));
        player.delivery = amp(shard.gain);
        if let Some(db) = shard.ceiling {
            player.set_ceiling(db);
        }
        let first = span(shard.frames.start);
        // Planted: the splitter rounds the shard's first sample instead of flooring it.
        let rounded = self.guard_planted(Guard::ShardStartRounds) && shard.frames.start > 0;
        player.seek(if rounded {
            round_start(shard.frames.start, shard.frame, hz)
        } else {
            first
        });
        let mut hashes = Vec::new();
        for k in shard.frames.clone() {
            let n = (span(k + 1) - span(k)).max(0) as usize;
            let mut buf = vec![0f32; 2 * n];
            player.read(&mut buf);
            let bytes: Vec<u8> = buf.iter().flat_map(|x| x.to_le_bytes()).collect();
            hashes.push(hex(Sha256::digest(&bytes)));
            pcm.extend_from_slice(&bytes);
        }
        (hashes, player.limited())
    }

    /// Frame k's first sample at `hz`: [`deep_canvas::time::span_start`], or the planted
    /// programs' wrong spans.
    pub(crate) fn span_start(&self, k: i64, frame: i64, hz: u32) -> i64 {
        match self.scenario.planted {
            Some(Planted::SpanRoundsEachFrame) => {
                let x = i128::from(frame) * i128::from(hz);
                let f = i128::from(deep_canvas::grammar::FLICKS_PER_SECOND);
                k * ((x + f / 2) / f) as i64
            }
            Some(Planted::SpanRoundsStart) => {
                let x = i128::from(k) * i128::from(frame) * i128::from(hz);
                let f = i128::from(deep_canvas::grammar::FLICKS_PER_SECOND);
                ((x + f / 2) / f) as i64
            }
            _ => deep_canvas::time::span_start(k, frame, hz),
        }
    }
}

pub const WEB_SYSTEMS_SWAPPED: &str = "web_systems_swapped";
pub const WEB_LIVE_DRAWS_TRACK: &str = "web_live_draws_track";
pub const WEB_TRANSFORM_DROPPED: &str = "web_transform_dropped";
pub const WEB_SHIPS_IMAGE_MARKS_ALONE: &str = "web_ships_image_marks_alone";
pub const WEB_PLANTED: [&str; 9] = [
    WEB_SYSTEMS_SWAPPED,
    WEB_LIVE_DRAWS_TRACK,
    WEB_TRANSFORM_DROPPED,
    WEB_SHIPS_IMAGE_MARKS_ALONE,
    autoplay::IGNORED,
    autoplay::EVERY_PIECE,
    autoplay::NOT_MUTED,
    autoplay::STAYS_PAUSED,
    autoplay::PLAYS_PAUSED,
];

/// What an export takes in: the request fields the issue names.
pub struct Job {
    pub doc: String,
    pub range: Span,
    pub size: Option<[u16; 2]>,
    pub frame_rate: Option<(u32, u32)>,
    /// `video.codec`: which target writes it (Export: a codec, or a target's own name).
    pub codec: String,
    pub alpha: bool,
    pub sample_rate: Option<u32>,
    pub audio_codec: String,
    pub shards: u8,
    pub timecode: String,
    pub drop_frame: bool,
    pub out: String,
    /// `adapter: "software"`: the frames drawn and hashed on the software adapter.
    pub software: bool,
    /// `readback: true`: each frame's raw BGRA8 bytes kept in the evidence store.
    pub readback: bool,
    /// #544: the input track the document's logic items read.
    pub track: Vec<Value>,
    /// #552: the side the export draws, `match.me` (1 to 8, or "none" for every side): a recorded
    /// match's own player unless the call names another, and a piece played alone's 1.
    pub me: Value,
    /// #502: `captions: {profile, files, mode}` and `loudness_profile`.
    pub captions: Captions,
    pub loudness_profile: Option<String>,
    /// #157: `video.quality` (draft, standard or master: export.fidelity's floor), `video.alpha:
    /// premultiplied` and `video.keyframe_interval`.
    pub quality: String,
    pub premultiplied: bool,
    pub keyframe_interval: Option<u32>,
    /// #157: `brief: {refuse: ["end_cut"]}`: a brief that refuses end cuts fails the export that
    /// has one.
    pub refuse_end_cuts: bool,
    /// #157: the agent session that asks for the export, which holds its GPU lease.
    pub session: Option<String>,
    /// #162: `lottie: {container, images}` (or `video.lottie`), the Lottie target's options.
    pub lottie: Value,
    /// #507: `pdf {notes}`: the handout prints each stage's notes under its still.
    pub notes: bool,
    /// #732: `pptx: {slide, notes, fonts}` (or `video.pptx`), the pptx target's options.
    pub pptx: Value,
    pub dieline: Value,
    /// #169: `page: {sample, orbit, still}` (or `video.page`), the playable page's options.
    pub page: Value,
    /// #169: the page's own clips are tagged with their pixels' transfer, sRGB, so a browser
    /// draws them as it draws the page's stills; never read from a request.
    pub srgb: bool,
    pub color: String,
    pub bit_depth: u64,
    pub mastering: Value,
    /// #518: `tool: name@version`, the encode tool that encodes in place of the first qualified
    /// one for the codec, and `brief: {tools}`, the tools the brief pins.
    pub tool: Option<String>,
    pub pins: Vec<String>,
    /// #1250: `gif: {scale}` (or `video.gif`), an indexed look's GIF's options.
    pub gif: Value,
    pub sheet: Value,
    pub gltf: Value,
    pub mattes: Option<Value>,
    /// #1042: `web: {sources}` (or `video.web`), the web player's public sources.
    pub web: Value,
    pub print: Option<Value>,
    pub series: Value,
    pub share: Value,
    /// #231: `purpose: draft`: an export that runs film.blank and frames.finite but not the
    /// delivery decode, stays in the app's store and is never shared, attached or sent.
    pub draft: bool,
    /// #231: `readings: [{t, handle, value?, state?, as_of?}]`: the record's changes on the
    /// film's clock, which a frame at or after `t` reads.
    pub readings: Vec<Value>,
}

impl Default for Job {
    fn default() -> Self {
        Job {
            doc: String::new(),
            range: Span::Whole,
            size: None,
            frame_rate: None,
            codec: "h264".into(),
            alpha: false,
            sample_rate: None,
            audio_codec: "pcm".into(),
            shards: 1,
            timecode: "00:00:00:00".into(),
            drop_frame: false,
            out: String::new(),
            software: false,
            readback: false,
            track: Vec::new(),
            me: Value::Null,
            captions: Captions::default(),
            loudness_profile: None,
            quality: "standard".into(),
            premultiplied: false,
            keyframe_interval: None,
            refuse_end_cuts: false,
            session: None,
            lottie: Value::Null,
            notes: false,
            pptx: Value::Null,
            dieline: Value::Null,
            page: Value::Null,
            srgb: false,
            color: "bt709".into(),
            bit_depth: 8,
            mastering: Value::Null,
            tool: None,
            pins: Vec::new(),
            gif: Value::Null,
            sheet: Value::Null,
            gltf: Value::Null,
            mattes: None,
            web: Value::Null,
            print: None,
            series: Value::Null,
            share: Value::Null,
            draft: false,
            readings: Vec::new(),
        }
    }
}

/// An export's `captions`: the profile that holds them, the sidecars to write (`[srt]` when left
/// out) and whether the frames carry them (`open` when left out).
pub struct Captions {
    pub profile: Option<String>,
    pub files: Vec<String>,
    pub mode: String,
}

impl Default for Captions {
    fn default() -> Self {
        Captions {
            profile: None,
            files: vec!["srt".into()],
            mode: "open".into(),
        }
    }
}

/// Which part of the timeline leaves.
pub enum Span {
    Whole,
    Between(EvalTime, EvalTime),
    Still(EvalTime),
    Marker(String),
    Asset(String),
    /// #507: each stage's settled still, the pdf handout's pages.
    Stages,
    /// A range form the issue lists that this build does not write, by its name.
    Unbuilt(&'static str),
}

/// A time given as flicks or a time literal.
fn at(v: &Value) -> Option<EvalTime> {
    match v {
        Value::Number(n) => n.as_i64().map(EvalTime::Flicks),
        Value::String(t) => Some(EvalTime::Literal(t.clone())),
        _ => None,
    }
}

/// An `export` line with an `out`, or `None` for a line lacking a field it needs.
pub fn parse(c: &Map<String, Value>) -> Option<Job> {
    let s = |v: Option<&Value>| v.and_then(Value::as_str).map(str::to_string);
    let range = match c.get("range") {
        None => Span::Whole,
        Some(Value::String(w)) if w == "whole" => Span::Whole,
        Some(Value::String(w)) if w == "stages" => Span::Stages,
        Some(Value::Array(a)) if a.len() == 2 => Span::Between(at(&a[0])?, at(&a[1])?),
        Some(Value::Object(o)) => match (o.get("still"), o.get("ranges"), o.get("frames")) {
            (Some(Value::Object(st)), _, _) => {
                match (st.get("t"), st.get("marker"), st.get("asset")) {
                    (Some(t), None, None) => Span::Still(at(t)?),
                    (None, Some(m), None) => Span::Marker(m.as_str()?.to_string()),
                    (None, None, Some(a)) => Span::Asset(a.as_str()?.to_string()),
                    _ => return None,
                }
            }
            (_, Some(_), _) => Span::Unbuilt("ranges"),
            (_, _, Some(_)) => Span::Unbuilt("frames"),
            _ => return None,
        },
        _ => return None,
    };
    let whole = |v: &Value| u32::try_from(v.as_u64()?).ok();
    let pair = |v: &Value| -> Option<(u32, u32)> {
        let a = v.as_array().filter(|a| a.len() == 2)?;
        Some((whole(&a[0])?, whole(&a[1])?))
    };
    let size = match c.get("size") {
        None => None,
        Some(v) => {
            let (w, h) = pair(v)?;
            Some([u16::try_from(w).ok()?, u16::try_from(h).ok()?])
        }
    };
    let video = c.get("video");
    let audio = c.get("audio");
    let tc = c.get("timecode");
    // `alpha`: `straight` (or true) keeps it; absent, `none` or false draws over the ground.
    let alpha = match video.and_then(|v| v.get("alpha")) {
        None | Some(Value::Null) | Some(Value::Bool(false)) => false,
        Some(Value::String(a)) => a != "none",
        Some(_) => true,
    };
    Some(Job {
        doc: s(c.get("doc"))?,
        range,
        size,
        frame_rate: crate::optional(c.get("frame_rate"), pair)?,
        codec: s(video.and_then(|v| v.get("codec"))).unwrap_or_else(|| "h264".into()),
        alpha,
        sample_rate: audio.and_then(|a| a.get("sample_rate")).and_then(whole),
        audio_codec: s(audio.and_then(|a| a.get("codec"))).unwrap_or_else(|| "pcm".into()),
        shards: match c.get("shards") {
            None => 1,
            Some(v) => u8::try_from(v.as_u64()?).ok().filter(|n| *n >= 1)?,
        },
        timecode: s(tc.and_then(|t| t.get("start"))).unwrap_or_else(|| "00:00:00:00".into()),
        drop_frame: tc
            .and_then(|t| t.get("drop_frame"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        out: s(c.get("out"))?,
        software: match c.get("adapter") {
            None => false,
            Some(a) => a.as_str()? == "software",
        },
        readback: c.get("readback").and_then(Value::as_bool).unwrap_or(false),
        // #552: a recorded match's merged track, which the export draws in place of the
        // document's.
        track: match (c.get("track"), c.get("record")) {
            (Some(t), _) => t.as_array().cloned()?,
            (None, Some(r)) => r.get("track")?.as_array().cloned()?,
            (None, None) => Vec::new(),
        },
        me: match (c.get("me"), c.get("record")) {
            (Some(Value::String(s)), _) if s == "none" => json!("none"),
            (Some(m), _) => json!(m.as_u64().filter(|p| (1..=8).contains(p))?),
            (None, Some(r)) => r.get("player").cloned().unwrap_or(Value::Null),
            (None, None) => Value::Null,
        },
        captions: {
            let cap = c.get("captions");
            Captions {
                profile: s(cap.and_then(|c| c.get("profile"))),
                files: match cap.and_then(|c| c.get("files")) {
                    None => vec!["srt".into()],
                    Some(Value::String(f)) => vec![f.clone()],
                    Some(f) => f
                        .as_array()?
                        .iter()
                        .map(|f| f.as_str().map(str::to_string))
                        .collect::<Option<_>>()?,
                },
                mode: s(cap.and_then(|c| c.get("mode"))).unwrap_or_else(|| "open".into()),
            }
        },
        loudness_profile: s(c.get("loudness_profile")),
        quality: match s(video.and_then(|v| v.get("quality"))) {
            None => "standard".into(),
            Some(q) => Some(q).filter(|q| rules::quality_floor(q).is_some())?,
        },
        premultiplied: video.and_then(|v| v.get("alpha")).and_then(Value::as_str)
            == Some("premultiplied"),
        keyframe_interval: crate::optional(video.and_then(|v| v.get("keyframe_interval")), whole)?,
        refuse_end_cuts: c
            .get("brief")
            .and_then(|b| b.get("refuse"))
            .and_then(Value::as_array)
            .is_some_and(|r| r.contains(&json!("end_cut"))),
        session: s(c.get("session")),
        lottie: c
            .get("lottie")
            .or_else(|| video.and_then(|v| v.get("lottie")))
            .cloned()
            .unwrap_or(Value::Null),
        notes: c
            .get("pdf")
            .and_then(|p| p.get("notes"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        pptx: c
            .get("pptx")
            .or_else(|| video.and_then(|v| v.get("pptx")))
            .cloned()
            .unwrap_or(Value::Null),
        dieline: c
            .get("dieline")
            .or_else(|| video.and_then(|v| v.get("dieline")))
            .cloned()
            .unwrap_or(Value::Null),
        page: c
            .get("page")
            .or_else(|| video.and_then(|v| v.get("page")))
            .cloned()
            .unwrap_or(Value::Null),
        srgb: false,
        color: match video.and_then(|v| v.get("color")) {
            None => "bt709".into(),
            Some(c) => c.as_str()?.to_string(),
        },
        bit_depth: match video.and_then(|v| v.get("bit_depth")) {
            None => 8,
            Some(d) => d.as_u64()?,
        },
        mastering: video
            .and_then(|v| v.get("mastering"))
            .cloned()
            .unwrap_or(Value::Null),
        tool: crate::optional(c.get("tool"), |t| Some(t.as_str()?.to_string()))?,
        pins: c
            .get("brief")
            .and_then(|b| b.get("tools"))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|t| t.as_str().map(str::to_string))
            .collect(),
        gif: c
            .get("gif")
            .or_else(|| video.and_then(|v| v.get("gif")))
            .cloned()
            .unwrap_or(Value::Null),
        sheet: c
            .get("sheet")
            .or_else(|| video.and_then(|v| v.get("sheet")))
            .cloned()
            .unwrap_or(Value::Null),
        gltf: c.get("gltf").cloned().unwrap_or(Value::Null),
        mattes: c.get("mattes").cloned(),
        web: c
            .get("web")
            .or_else(|| video.and_then(|v| v.get("web")))
            .cloned()
            .unwrap_or(Value::Null),
        print: c.get("target").and_then(|t| t.get("page")).cloned(),
        series: c.get("series").cloned().unwrap_or(Value::Null),
        share: c
            .get("share")
            .or_else(|| video.and_then(|v| v.get("share")))
            .cloned()
            .unwrap_or(Value::Null),
        draft: match c.get("purpose") {
            None => false,
            Some(p) => match p.as_str()? {
                "draft" => true,
                "delivery" => false,
                _ => return None,
            },
        },
        readings: match c.get("readings") {
            None => Vec::new(),
            Some(r) => r.as_array().cloned()?,
        },
    })
}

/// A declared span `[from, to]` as times.
fn pair_of(v: &Value) -> Option<(EvalTime, EvalTime)> {
    let a = v.as_array().filter(|a| a.len() == 2)?;
    Some((at(&a[0])?, at(&a[1])?))
}

/// The software adapter's refusal: no adapter draws without a GPU here (#230).
pub(crate) fn no_software_adapter() -> Value {
    json!({"outcome": "refused", "code": "software_adapter_unavailable", "adapter": "software",
        "why": "no software adapter opens in this build (#230); the frames draw and hash on the GPU only"})
}

pub(crate) fn adapter_named(a: &wgpu::AdapterInfo) -> Value {
    json!({"name": a.name, "driver": a.driver, "driver_info": a.driver_info, "backend": format!("{:?}", a.backend),
        "software": deep_gpu::seam::software_adapter(a)})
}

pub(crate) fn bundled_adapter_removed() -> Option<Value> {
    let refusal = deep_gpu::seam::pick(&deep_gpu::seam::Startup::default()).err()?;
    let adapter = (refusal.code == "software_adapter_missing")
        .then_some(refusal.adapter)
        .flatten()?;
    Some(
        json!({"outcome": "blocked", "state": "BLOCKED", "code": "software_adapter_unavailable", "adapter": adapter,
        "frames_drawn": 0, "frames_hashed": 0,
        "issues": [{"code": "software_adapter_unavailable", "severity": "error", "adapter": adapter, "what": refusal.reason}]}),
    )
}

mod run;

impl Hub<'_> {
    /// `session`: a document's session state, its selection and view inputs, after `set`
    /// replaces it when given. Nothing an export writes reads it.
    pub fn session_reply(&mut self, doc: &str, set: Option<&Value>) -> Value {
        if let Some(state) = set {
            let mut state = state.clone();
            for k in ["selection", "view"] {
                if state.get(k).is_none() {
                    state[k] = if k == "selection" {
                        json!([])
                    } else {
                        json!({})
                    };
                }
            }
            self.session_state.insert(doc.to_string(), state);
            // #504: a view value the session now holds shows at once.
            self.replay(doc, self.now);
        }
        let state = self
            .session_state
            .get(doc)
            .cloned()
            .unwrap_or_else(|| json!({"selection": [], "view": {}}));
        json!({"session": state})
    }

    /// `frame_hash`: the export's GPU hash pass on BGRA8 frames from the evidence store, each
    /// its own BLAKE3.
    pub(crate) fn draws_on_software_adapter(&mut self) -> bool {
        let adapter = self.gpu3().and_then(|g| g.device().adapter.clone());
        adapter.is_some_and(|a| a.device_type == wgpu::DeviceType::Cpu)
    }

    pub fn frame_hash(&mut self, frames: &[([u32; 2], String)], software: bool) -> Value {
        if software && !self.draws_on_software_adapter() {
            return no_software_adapter();
        }
        let mut hashes = Vec::new();
        for ([w, h], sha) in frames {
            let Some(bytes) = crate::evidence::read(&self.scenario.evidence, sha) else {
                return json!({"outcome": "refused", "code": "unknown_asset", "asset": sha});
            };
            if bytes.len() as u64 != u64::from(*w) * u64::from(*h) * 4 {
                return json!({"outcome": "refused", "code": "bad_frame", "asset": sha, "size": [w, h]});
            }
            match self.gpu_hash(&bytes, [*w, *h]) {
                Ok(d) => hashes.push(hex(d)),
                Err(e) => return e,
            }
        }
        let adapter = self
            .gpu3()
            .and_then(|g| g.device().adapter.as_ref().map(|a| a.name.clone()));
        let software = self.draws_on_software_adapter();
        json!({"outcome": "hashed", "hashes": hashes, "adapter": {"name": adapter, "software": software}})
    }

    /// One BGRA8 frame's BLAKE3 through the export's GPU pass.
    pub(crate) fn gpu_hash(&mut self, bgra: &[u8], size: [u32; 2]) -> Result<[u8; 32], Value> {
        let planted = deep_gpu::blake3::Planted {
            joins_right_left: self.scenario.planted == Some(Planted::ChunkTreeWrongOrder),
        };
        let gpu = self
            .gpu3()
            .map(|g| g.device().clone())
            .ok_or_else(|| json!({"outcome": "refused", "code": "gpu_unavailable"}))?;
        let mut frames = deep_gpu::blake3::Blake3::new(&gpu.device, planted).frames(
            &gpu.device,
            &gpu.queue,
            size,
        );
        let lost = |_| json!({"outcome": "refused", "code": "device_lost"});
        let first = frames.push(bgra).map_err(lost)?;
        match first {
            Some(d) => Ok(d),
            None => frames
                .finish()
                .map_err(lost)?
                .ok_or_else(|| json!({"outcome": "refused", "code": "gpu_unavailable"})),
        }
    }

    /// `cross_machine`: two renders of the same sound, as float or 16-bit WAVs in the evidence
    /// store, read against each other: the peak per-sample difference in dBFS (null when they
    /// are identical) and the audio result. Across architectures audio is a reading: at or below
    /// −96 dBFS it passes, above it is INCONCLUSIVE, never PASS and never FAIL.
    pub fn cross_machine(&self, wavs: &[String; 2]) -> Value {
        let mut read = Vec::new();
        for sha in wavs {
            match crate::evidence::read(&self.scenario.evidence, sha)
                .as_deref()
                .and_then(wav_samples)
            {
                Some(w) => read.push(w),
                None => {
                    return json!({"outcome": "refused", "code": "unreadable_audio", "audio": sha})
                }
            }
        }
        let (a, b) = (&read[0], &read[1]);
        if a.0 != b.0 || a.1 != b.1 || a.2.len() != b.2.len() {
            return json!({"outcome": "refused", "code": "audio_differs_in_shape",
                "audio": [{"rate": a.0, "channels": a.1, "samples": a.2.len()}, {"rate": b.0, "channels": b.1, "samples": b.2.len()}]});
        }
        let peak =
            a.2.iter()
                .zip(&b.2)
                .map(|(x, y)| (f64::from(*x) - f64::from(*y)).abs())
                .fold(0.0, f64::max);
        let db = (peak > 0.0).then(|| 20.0 * peak.log10());
        let verdict = match db {
            Some(d) if d > -96.0 => "INCONCLUSIVE",
            _ => "PASS",
        };
        json!({"outcome": "read", "peak_dbfs": db, "verdict": verdict, "threshold_dbfs": -96})
    }
}

/// A WAV's sample rate, channel count and interleaved samples: float 32-bit or PCM 16-bit.
fn wav_samples(bytes: &[u8]) -> Option<(u32, u16, Vec<f32>)> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return None;
    }
    let (mut fmt, mut data) = (None, None);
    let mut o = 12;
    while o + 8 <= bytes.len() {
        let len = u32::from_le_bytes(bytes[o + 4..o + 8].try_into().ok()?) as usize;
        let body = bytes.get(o + 8..(o + 8 + len).min(bytes.len()))?;
        match &bytes[o..o + 4] {
            b"fmt " if body.len() >= 16 => {
                let mut tag = u16::from_le_bytes([body[0], body[1]]);
                if tag == 0xfffe && body.len() >= 26 {
                    tag = u16::from_le_bytes([body[24], body[25]]);
                }
                let channels = u16::from_le_bytes([body[2], body[3]]);
                let rate = u32::from_le_bytes(body[4..8].try_into().ok()?);
                let bits = u16::from_le_bytes([body[14], body[15]]);
                fmt = Some((tag, channels, rate, bits));
            }
            b"data" => data = Some(body),
            _ => {}
        }
        o += 8 + len + len % 2;
    }
    let ((tag, channels, rate, bits), data) = (fmt?, data?);
    let samples = match (tag, bits) {
        (3, 32) => data
            .as_chunks::<4>()
            .0
            .iter()
            .map(|c| f32::from_le_bytes(*c))
            .collect(),
        (1, 16) => data
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| f32::from(i16::from_le_bytes(*c)) / 32_768.0)
            .collect(),
        _ => return None,
    };
    Some((rate, channels, samples))
}

/// The planted sidecar writer (#502): it times cues at 24 frames a second whatever the rate.
const SIDECAR_24: &str = "sidecar_times_at_24fps";
/// The planted normalizer (#502): it rides gain to −23 LUFS.
const NORMALIZER: &str = "normalizer_rides_gain";

/// The captions as a sidecar writes them: as they are, or, when `planted`, each time's frame
/// count at 1/24 s a frame.
fn sidecar_cues(captions: &[Caption], frame: i64, planted: bool) -> Vec<Caption> {
    if !planted {
        return captions.to_vec();
    }
    let at_24 = |t: i64| t / frame * (deep_canvas::grammar::FLICKS_PER_SECOND / 24);
    captions
        .iter()
        .map(|c| Caption {
            start: at_24(c.start),
            end: at_24(c.end),
            ..c.clone()
        })
        .collect()
}

/// The planted normalizer: each 10 ms of the PCM takes the gain that brings the short-term
/// loudness of the 3 s ending there to −23 LUFS, the first 3 s the first whole window's.
fn ride_gain(pcm: &mut [u8], hz: u32) {
    let samples: Vec<f32> = pcm
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| f32::from_le_bytes(*b))
        .collect();
    let short_term = loudness::measure(&samples, &[1.0, 1.0], i64::from(hz), 1).short_term;
    let Some(last) = short_term.len().checked_sub(1) else {
        return;
    };
    let block = (hz as usize / 100).max(1) * 8;
    for (k, bytes) in pcm.chunks_mut(block).enumerate() {
        let read = short_term[k.clamp(299.min(last), last)];
        if !read.is_finite() {
            continue;
        }
        let gain = amp(-23.0 - read);
        for b in bytes.as_chunks_mut::<4>().0 {
            *b = ((f64::from(f32::from_le_bytes(*b)) * gain) as f32).to_le_bytes();
        }
    }
}

/// A loudness bake's readings as a receipt carries them.
pub(crate) fn readings(l: &Loudness) -> serde_json::Map<String, Value> {
    let n = |x: f64| if x.is_finite() { json!(x) } else { Value::Null };
    let plr = l.true_peak - l.integrated;
    [
        ("integrated", n(l.integrated)),
        ("lra", n(l.range)),
        ("max_m", n(l.momentary_max)),
        ("max_s", n(l.short_term_max)),
        ("true_peak", n(l.true_peak)),
        ("sample_peak", n(l.sample_peak)),
        ("plr", n(plr)),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v))
    .collect()
}

/// An export whose sound lies outside its loudness profile: each measure that does, with its
/// reading and what it is held to, on the PCM or on the decoded delivery.
fn loudness_failed(profile: &str, on: &str, misses: &[Miss], read: &Loudness) -> Value {
    let issues: Vec<Value> = misses
        .iter()
        .map(|m| {
            let at = m.at.map(|s| (s * deep_canvas::grammar::FLICKS_PER_SECOND as f64).round() as i64);
            json!({"check": "loudness", "measure": m.measure, "reading": m.reading, "target": m.target, "tolerance": m.tolerance, "on": on, "at": at,
                "what": format!("{}: the {on} reads {:.2}, held to {:.2} within {:.2} by {profile}", m.measure, m.reading, m.target, m.tolerance)})
        })
        .collect();
    json!({"outcome": "failed", "code": "loudness", "loudness_profile": profile, "issues": issues, "readings": readings(read)})
}

/// A caption as a receipt lists it.
fn caption_json(c: &Caption) -> Value {
    json!({"name": c.id, "line": c.line, "text": c.lines.join("\n"), "in": c.start, "out": c.end})
}

/// The document's span, from its transport.
fn doc_span(doc: &Value) -> Option<i64> {
    let span = doc.pointer("/transport/span")?;
    deep_canvas_media::doc::time(doc, Some(span))
}

/// One shard of an export: its frames and how they are drawn and heard.
pub(crate) struct Shard {
    pub frames: std::ops::Range<i64>,
    pub frame: i64,
    pub size: Option<[u16; 2]>,
    pub opaque: bool,
    /// #502: the delivery gain on the master, dB.
    pub gain: f64,
    /// #157: the delivery limiter's ceiling, dBTP, when the profile sets one.
    pub ceiling: Option<f64>,
}

pub(crate) fn hex(d: impl AsRef<[u8]>) -> String {
    d.as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

/// The temporary name an export writes under, beside its output.
fn temp_of(out: &Path) -> PathBuf {
    out.with_file_name(format!(".{}.part", name_of(out)))
}

fn name_of(out: &Path) -> String {
    out.file_name()
        .map(|f| f.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// The document's own size in pixels, when it gives one.
fn doc_size(doc: &Value) -> Option<[u16; 2]> {
    let s = doc.get("size")?.as_array()?;
    Some(crate::snapshot::px([
        s.first()?.as_f64()?,
        s.get(1)?.as_f64()?,
    ]))
}

/// #157: the chapters, one per section marker inside `frames`, in order: its marker, its name and
/// its first frame, the first frame at or after the marker's start.
fn chapters_of(
    doc: &Value,
    frame: i64,
    frames: &std::ops::Range<i64>,
) -> Vec<(String, String, i64)> {
    let Some(motion) = doc
        .as_object()
        .and_then(|m| deep_canvas_motion::doc::read(m).ok())
    else {
        return Vec::new();
    };
    let mut out: Vec<(String, String, i64)> = motion
        .markers
        .iter()
        .filter(|m| m.kind == "section")
        .map(|m| {
            let name = doc
                .pointer(&format!("/markers/{}/name", m.id))
                .and_then(Value::as_str)
                .unwrap_or(&m.id)
                .to_string();
            (m.id.clone(), name, clock::index(m.start + frame - 1, frame))
        })
        .filter(|(_, _, k)| frames.contains(k))
        .collect();
    out.sort_by(|a, b| (a.2, &a.0).cmp(&(b.2, &b.0)));
    out
}

/// An export stopped at frame `k`: nothing is left, and the issue names the frame.
fn stopped(k: i64, code: &str, what: &str) -> Value {
    json!({"outcome": "stopped", "code": code, "frame": k, "issues": [{"code": code, "frame": k, "what": what}]})
}

impl Hub<'_> {
    pub(crate) fn begin_sent(&mut self) {
        self.media.sent.clear();
        if let Some(Some(gpu)) = &self.gpu3 {
            deep_gpu::failed::claim(gpu.device(), |_| true);
        }
    }

    pub(crate) fn unfailed(&mut self, k: i64) -> Result<(), Value> {
        let ignores =
            self.scenario.module_planted.as_deref() == Some(crate::scene3d::IGNORES_FAILED);
        let Some(gpu) = self.gpu3() else {
            return Ok(());
        };
        let sent = deep_gpu::failed::last_submission(gpu.device());
        let failed = deep_gpu::failed::claim(gpu.device(), |_| true);
        self.media.sent.push((k, sent));
        let Some(f) = failed.into_iter().next().filter(|_| !ignores) else {
            return Ok(());
        };
        let whose = self.media.sent.iter().find(|(_, to)| f.submission <= *to);
        let k = whose.map_or(k, |(k, _)| *k);
        let what = format!("frame {k}'s GPU work failed: {}", f.describe());
        let mut stop = stopped(k, "gpu_failed", &what);
        stop["issues"][0]["buffer"] = json!(f.label);
        Err(stop)
    }

    #[cfg(feature = "test-export-guards")]
    pub(crate) fn fails_next(&mut self, doc: &Value, k: i64, [pass, form, at]: [&str; 3]) -> bool {
        use deep_gpu::failed::{plant_next_submission, PlantedBuffer, Status};
        let fails = test_guards::fails_buffer(doc, k, pass, at);
        if let Some(gpu) = self.gpu3().filter(|_| fails) {
            let kind = test_guards::FAILED_BUFFER;
            let buffer = PlantedBuffer {
                label: format!("{kind} frame {k} {pass} {form} {at}"),
                statuses: vec![Status::Error],
            };
            plant_next_submission(gpu.device(), &[buffer]);
        }
        fails
    }
}

/// Frame k's first sample at `hz`: ⌊k·Δ × hz ÷ flicks⌋ (Time and the flick).
fn span_at(k: i64, frame: i64, hz: u32) -> i64 {
    deep_canvas::time::span_start(k, frame, hz)
}

/// The planted splitter's start for a shard's first frame: rounded to the nearest sample.
fn round_start(k: i64, frame: i64, hz: u32) -> i64 {
    let x = i128::from(k) * i128::from(frame) * i128::from(hz);
    let f = i128::from(deep_canvas::grammar::FLICKS_PER_SECOND);
    ((x + f / 2) / f) as i64
}

/// The first video item shown at a frame whose picture the decode worker couldn't give.
fn undecoded(doc: &Value, block: &Map<String, Value>, t: i64) -> Option<String> {
    doc["items"]
        .as_object()?
        .iter()
        .filter(|(_, i)| {
            i["kind"] == "image@1"
                && i["params"].get("frames").is_some()
                && i["params"]["asset"].is_string()
        })
        .map(|(id, _)| id)
        .find(|id| !block.contains_key(*id) && !crate::video::hidden_at(doc, id, t))
        .cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_exported_frame_leaves_out_the_light_policy_no_export_reads() {
        let full = crate::BuildSet::Full;
        let sealed = crate::assemble(full, crate::modules(full))
            .seal()
            .expect("the shipped set seals");
        let startup = crate::tests::startup_of(sealed);
        let evidence =
            std::env::temp_dir().join(format!("deep-export-lights-{}", std::process::id()));
        let input = json!({"evidence": evidence, "calls": []});
        let scenario = input
            .as_object()
            .and_then(crate::scenario)
            .expect("a scenario");
        let mut hub = Hub::new(&scenario, &startup);
        let doc = json!({"format": 1, "profile": "scene", "title": "Lamp", "description": "A lamp.",
            "size": [64, 36], "camera": "cam", "transport": {"span": "2s", "frame_rate": [30, 1]},
            "layers": {"main": {"writer": "author", "title": "Main", "order": "a0"}},
            "items": {
                "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "layer": "main", "order": "a0",
                    "params": {"projection": "perspective", "target": [0, 0, 0], "fov": 40,
                        "orbit": {"azimuth": 0, "elevation": 20, "distance": 8}}},
                "lamp": {"id": "lamp", "kind": "light.point@1", "name": "lamp", "layer": "main",
                    "order": "a1", "at": {"pos": [0, 2, 2]}, "params": {"power": 5}},
                "ball": {"id": "ball", "kind": "mark.sphere@1", "name": "ball", "layer": "main",
                    "order": "a2", "at": {"pos": [0, 0, 0]},
                    "params": {"radius": 1, "paint": {"fill": {"role": "ink"}}}}},
            "channels": {"turn": {"type": "f32", "target": "items/cam/params/orbit/azimuth", "keys": {
                "a": {"t": "0s", "value": 0, "interp": "linear"}, "b": {"t": "2s", "value": 90}}}}});
        let mut sched = Scheduler::new(&startup.sealed, hub.options());
        let mut session = hub.new_session(&doc);
        session.load(&mut sched, &doc);
        for t in [0, deep_canvas::grammar::FLICKS_PER_SECOND] {
            hub.export_evaluated(&mut sched, &mut session, &doc, t)
                .unwrap_or_else(|u| panic!("no frame at {t}: {} at {}", u.code, u.path));
        }
        let ran = session.ran_by_operator(&sched);
        assert!(ran.len() > 1, "the frame's other operators ran: {ran:?}");
        assert!(
            !ran.contains_key("scene3d.lights"),
            "the light policy ran: {ran:?}"
        );
    }
}
