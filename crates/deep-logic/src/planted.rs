//! The planted twins `deep-logic --planted <name>` runs (AGENTS.md, Proof): each one criterion's
//! wrong program, kept apart from the module's calls.

use deep_canvas_sandbox::rewrite;

/// The planted twins `deep-logic --planted <name>` runs, each one criterion's wrong program.
#[derive(Clone, Copy, Debug, Default)]
pub struct Planted {
    pub rewrite: rewrite::Faults,
    pub query_sync_reads_live: bool,
    pub runs_unchecked: bool,
    pub digest_total_sizes: bool,
    pub mapper_ignores_shift: bool,
    pub budget_first_line: bool,
    pub check_step_hashes_only: bool,
    pub budget_sums_only_fuel: bool,
    pub checkpoint_drops_globals: bool,
    pub checkpoint_aliases_mutable_pages: bool,
    pub restore_keeps_regions_only: bool,
    pub restore_copies_assets: bool,
    pub simulate_runs_all_steps: bool,
    pub linker_adds_linking_section: bool,
    pub pack_check_skips_library_subset: bool,
    pub linker_links_in_listing_order: bool,
    pub read_region_orders_by_arrival: bool,
    pub read_region_drops_player: bool,
    pub save_drops_globals: bool,
    pub save_drops_input_position: bool,
    pub open_reapplies_segments: bool,
    /// #189: an open under a changed program that writes its segments over the save's pages
    /// with no check that they overlap saved state.
    pub open_writes_new_segments: bool,
    /// #189: a save that leaves out its highest page holding a nonzero byte.
    pub save_drops_a_page: bool,
    /// #189: an ended save that keeps the slot's earlier save once it reads back whole.
    pub ended_keeps_earlier_save: bool,
    /// #189: a migration run under its item's step fuel budget instead of its own.
    pub migration_runs_under_step_budget: bool,
    /// #189: a layout refusal between two field tables that names only the first field that differs.
    pub refusal_names_first_field: bool,
    pub replay_changes_step_37: bool,
    pub budget_counts_lane_reading: bool,
    pub seek_repeats_occurrences: bool,
    pub occurrences_keep_cap: bool,
    pub occurrences_sort_ties_by_payload: bool,
    pub occurrences_drop_offset: bool,
    pub occurrence_offset_clamped: bool,
    pub turn_runs_at_frame_boundary: bool,
    pub turn_ignores_due: bool,
    pub linear_blends_forward: bool,
    pub seek_restores_arrays_only: bool,
    /// #2035: an evaluator that blends a linear write across its cut.
    pub cut_ignored: bool,
    /// #2035: a restore that clears the cut writes' elements it restores.
    pub restore_forgets_cut: bool,
    /// #1834: a logic module that writes each fire as if the step after the one that marked it
    /// had marked it.
    pub fire_one_step_late: bool,
    pub open_span_reads_zero: bool,
    pub judder_checks_shots_only: bool,
    pub budget_holds_steps_to_fuel_budget: bool,
    pub budget_web_passes_from_fuel: bool,
    pub pipeline_draws_before_step_ends: bool,
    pub ranges_drop_second_at_step_5000: bool,
    pub ring_drops_oldest: bool,
    pub keyframes_held_in_ring: bool,
    pub store_fails_at_step_120: bool,
    pub mirror_lists_first: bool,
    pub mirror_restores_whole: bool,
    pub services_after_checkpoint: bool,
    /// #548: a preview that runs on the item's own instance rather than a throwaway copy.
    pub preview_writes_item_memory: bool,
    /// #548: a preview that runs only when a control it reads changes, not after a step or seek.
    pub preview_runs_on_hover_only: bool,
    /// #548: a region map that lays the reads out by name rather than in declaration order.
    pub map_reads_by_name: bool,
    /// #1164: the restore a seek to step 225 starts from zeroes the u32 at the program's
    /// `moves_at`, a count it keeps only in memory.
    pub restore_zeroes_move_count: bool,
    /// #416: a resolver that gives an outside pack's interface a first-party pack's binding.
    pub outside_interface_binds_all: bool,
    /// #210: an `each` reading's read region that keeps only the last value a step received.
    pub read_region_keeps_last: bool,
    pub gen_ask_unchecked: bool,
    pub live_in_match_admitted: bool,
    pub typed_slot_unchecked: bool,
    /// #860: a rewind that puts back only each item's arrays as the stop left them, leaving the
    /// rest of its memory and its globals as they stood when the rewind came.
    pub rewind_restores_arrays_only: bool,
    /// #860: a rewind that zeroes the carried seen array instead of keeping it.
    pub rewind_clears_seen: bool,
    /// #276: a replay whose track holds a profile entry reads the store's newest record instead.
    pub profile_replay_reads_store: bool,
    /// #276: a profile record bound to its item's data assets as well as its arrays' shape.
    pub profile_bound_to_content: bool,
    /// #276: a check's replica that names no fixture record starts from the viewer's stored one.
    pub check_reads_viewer_profile: bool,
    /// #211: the planted pagers and stores (the #211 acceptance README: Planted twins).
    pub pagers: crate::pages::Pagers,
    pub page_store: crate::pages::Plants,
    pub save_drops_page_map: bool,
    pub save_drops_linear_previous: bool,
    pub cells_commit_on_read_completion: bool,
    /// #1250: a piece that reads the wall clock: after every step of the first item, the wall
    /// clock's nanoseconds join the first value of its first array, in a play and its replica alike.
    pub reads_wall_clock: bool,
    /// #2662: a runner that shares one store between a world's forks of an item.
    pub forks_share_store: bool,
    /// #3612: a fixture's run that checks its piece again for its logic.determinism run.
    pub fixture_checks_piece_twice: bool,
    pub item_compiles_own_program: bool,
    pub items_share_instance: bool,
    pub step_blocks: crate::world::step_blocks::Plants,
    pub jumper: crate::jumper::Plants,
    pub provenance_passes_sourceless: bool,
    pub clock_drops_backwards: bool,
}

impl Planted {
    /// Each named twin applied to `self`; None for an unknown name.
    pub fn and(mut self, name: &str) -> Option<Planted> {
        let p = &mut self;
        match name {
            "check_compares_step_hashes" => p.check_step_hashes_only = true,
            "read_region_orders_by_arrival" => p.read_region_orders_by_arrival = true,
            "read_region_drops_player" => p.read_region_drops_player = true,
            "budget_sums_fuel_only" => p.budget_sums_only_fuel = true,
            "checkpoint_drops_globals" => p.checkpoint_drops_globals = true,
            "checkpoint_aliases_mutable_pages" => p.checkpoint_aliases_mutable_pages = true,
            "restore_keeps_regions_only" => p.restore_keeps_regions_only = true,
            "restore_copies_assets" => p.restore_copies_assets = true,
            "simulate_runs_all_steps" => p.simulate_runs_all_steps = true,
            "save_drops_globals" => p.save_drops_globals = true,
            "clock_drops_backwards" => p.clock_drops_backwards = true,
            "save_drops_input_position" => p.save_drops_input_position = true,
            "open_reapplies_segments" => p.open_reapplies_segments = true,
            "open_writes_new_segments" => p.open_writes_new_segments = true,
            "save_drops_a_page" => p.save_drops_a_page = true,
            "ended_keeps_earlier_save" => p.ended_keeps_earlier_save = true,
            "migration_runs_under_step_budget" => p.migration_runs_under_step_budget = true,
            "refusal_names_first_field" => p.refusal_names_first_field = true,
            "tracker_skips_memory_copy" => p.rewrite.skip_copy_pages = true,
            "tracker_skips_memory_fill" => p.rewrite.skip_fill_pages = true,
            "store_skips_page_marked_last" => p.rewrite.store_skips_page_marked_last = true,
            "rewrite_skips_block_bounds" => p.rewrite.skip_block_bounds = true,
            "block_bounds_skip_memory_copy" => p.rewrite.skip_copy_bounds = true,
            "ranges_drop_second_at_step_5000" => p.ranges_drop_second_at_step_5000 = true,
            "ring_drops_oldest" => p.ring_drops_oldest = true,
            "keyframes_held_in_ring" => p.keyframes_held_in_ring = true,
            "store_fails_at_step_120" => p.store_fails_at_step_120 = true,
            "runs_unchecked" => p.runs_unchecked = true,
            "digest_compares_total_sizes" => p.digest_total_sizes = true,
            "mapper_ignores_fuel_shift" => p.mapper_ignores_shift = true,
            "budget_charges_function_first_line" => p.budget_first_line = true,
            "linker_adds_linking_section" => p.linker_adds_linking_section = true,
            "pack_check_skips_library_subset" => p.pack_check_skips_library_subset = true,
            "linker_links_in_listing_order" => p.linker_links_in_listing_order = true,
            "replay_changes_step_37" => p.replay_changes_step_37 = true,
            "logic_reads_wall_clock" => p.reads_wall_clock = true,
            "budget_counts_lane_reading" => p.budget_counts_lane_reading = true,
            "seek_repeats_occurrences" => p.seek_repeats_occurrences = true,
            "occurrences_keep_cap" => p.occurrences_keep_cap = true,
            "occurrences_sort_ties_by_payload" => p.occurrences_sort_ties_by_payload = true,
            "occurrences_drop_offset" => p.occurrences_drop_offset = true,
            "occurrence_offset_clamped" => p.occurrence_offset_clamped = true,
            "turn_runs_at_frame_boundary" => p.turn_runs_at_frame_boundary = true,
            "turn_ignores_due" => p.turn_ignores_due = true,
            "linear_blends_forward" => p.linear_blends_forward = true,
            "seek_restores_arrays_only" => p.seek_restores_arrays_only = true,
            "cut_ignored" => p.cut_ignored = true,
            "restore_forgets_cut" => p.restore_forgets_cut = true,
            "fire_one_step_late" => p.fire_one_step_late = true,
            "open_span_reads_zero" => p.open_span_reads_zero = true,
            "judder_checks_shots_only" => p.judder_checks_shots_only = true,
            "budget_holds_steps_to_fuel_budget" => p.budget_holds_steps_to_fuel_budget = true,
            "budget_web_passes_from_fuel" => p.budget_web_passes_from_fuel = true,
            "pipeline_draws_before_step_ends" => p.pipeline_draws_before_step_ends = true,
            "mirror_lists_before_reads" => p.mirror_lists_first = true,
            "mirror_whole_after_restore" => p.mirror_restores_whole = true,
            "services_after_checkpoint" => p.services_after_checkpoint = true,
            "preview_writes_item_memory" => p.preview_writes_item_memory = true,
            "preview_runs_on_hover_only" => p.preview_runs_on_hover_only = true,
            "restore_zeroes_move_count" => p.restore_zeroes_move_count = true,
            "outside_interface_binds_all" => p.outside_interface_binds_all = true,
            "read_region_keeps_last" => p.read_region_keeps_last = true,
            "gen_ask_unchecked" => p.gen_ask_unchecked = true,
            "live_in_match_admitted" => p.live_in_match_admitted = true,
            "typed_slot_unchecked" => p.typed_slot_unchecked = true,
            "rewind_restores_arrays_only" => p.rewind_restores_arrays_only = true,
            "rewind_clears_seen" => p.rewind_clears_seen = true,
            "profile_replay_reads_store" => p.profile_replay_reads_store = true,
            "profile_bound_to_content" => p.profile_bound_to_content = true,
            "check_reads_viewer_profile" => p.check_reads_viewer_profile = true,
            "pager_restores_without_queue" => p.pagers.restores_without_queue = true,
            "pager_skips_dirty_write_back" => p.pagers.skips_dirty_writeback = true,
            "pager_applies_moves_as_reads_finish" => p.pagers.applies_in_read_order = true,
            "store_keeps_one_copy_per_page" => p.page_store.overwrites_by_page = true,
            "cells_commit_on_read_completion" => p.cells_commit_on_read_completion = true,
            "save_drops_page_map" => p.save_drops_page_map = true,
            "save_drops_linear_previous" => p.save_drops_linear_previous = true,
            "fixture_checks_piece_twice" => p.fixture_checks_piece_twice = true,
            "item_compiles_own_program" => p.item_compiles_own_program = true,
            "items_share_instance" => p.items_share_instance = true,
            "form_disagrees_with_verdict" => p.step_blocks.form_disagrees_with_verdict = true,
            "blocks_run_without_restore" => p.step_blocks.run_without_restore = true,
            "worker_buffers_share_scratch" => p.step_blocks.workers_share_scratch = true,
            "sync_skips_dirty_page" => p.step_blocks.sync_skips_dirty_page = true,
            "sync_copies_whole_memory" => p.step_blocks.sync_copies_whole_memory = true,
            "block_count_from_threads" => p.step_blocks.count_from_threads = true,
            "second_item_reads_same_step" => p.step_blocks.second_item_reads_same_step = true,
            "check_caps_each_block_alone" => p.step_blocks.check_caps_each_block_alone = true,
            "blocks_share_fuel_counter" => p.step_blocks.share_fuel_counter = true,
            "jumper_counts_rise" => p.jumper.counts_rise = true,
            "jumper_assumes_run_speed" => p.jumper.assumes_run_speed = true,
            "provenance_passes_sourceless" => p.provenance_passes_sourceless = true,
            _ => return None,
        }
        Some(self)
    }
}
