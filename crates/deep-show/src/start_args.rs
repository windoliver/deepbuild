use std::path::PathBuf;

use deep_canvas::registry::Fault;

use crate::export::planted as export_planted;
use crate::hub::Planted;
use crate::{input, joins, kinds, packs, registries, scene3d, seams, steps};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum StartPlanted {
    Seal(Fault),
    StepsByName,
    StartsWithoutLook,
    ShapesOnUiThread,
    RunPerDocument,
    Network(seams::NetFault),
    IgnoresUnknownOcclusion,
    KitAdmitsAll(&'static str),
    Listing(registries::Listing),
    Relations(deep_canvas_marks::relations::Planted),
    Constraints(deep_canvas_motion::kit::Planted),
    Kinds(kinds::Planted),
    Layouts(deep_canvas_sandbox::layouts::Planted),
    Input(&'static str),
    ControlKind(&'static str),
    Run(Planted),
    MediaRequiresScene3d,
}

type StartArgs = (Option<StartPlanted>, Option<String>, Option<PathBuf>);

pub(super) fn start_args(args: &[String]) -> Result<StartArgs, ()> {
    let (mut planted, mut costs, mut cache) = (None, None, None);
    let mut rest = args.get(1..).unwrap_or_default();
    while let [flag, value, more @ ..] = rest {
        match flag.as_str() {
            "--planted" if planted.is_none() => {
                planted = Some(planted_named(value)?);
                packs::checked::started(value);
            }
            "--costs" if costs.is_none() => costs = Some(value.clone()),
            "--cache" if cache.is_none() => cache = Some(PathBuf::from(value)),
            "--withhold" => scene3d::degradations::withhold(value)?,
            _ => return Err(()),
        }
        rest = more;
    }
    if !rest.is_empty() {
        return Err(());
    }
    Ok((planted, costs, cache))
}

fn planted_named(twin: &str) -> Result<StartPlanted, ()> {
    match twin {
        "treats_every_dependency_required" => {
            Ok(StartPlanted::Seal(Fault::EveryDependencyRequired))
        }
        "admits_frame_json" => Ok(StartPlanted::Seal(Fault::AdmitsFrameJson)),
        "digest_hashes_private" => Ok(StartPlanted::Seal(Fault::DigestHashesPrivate)),
        "digest_covers_pins" => Ok(StartPlanted::Seal(Fault::DigestCoversPins)),
        "digest_covers_version" => Ok(StartPlanted::Seal(Fault::DigestCoversVersion)),
        "runtime_digest_omits_physics" => Ok(StartPlanted::Seal(Fault::RuntimeOmitsPhysics)),
        "runtime_digest_hashes_only_shapes" => Ok(StartPlanted::Seal(Fault::RuntimeOnlyShapes)),
        "orders_steps_by_name" => Ok(StartPlanted::StepsByName),
        "starts_without_look" => Ok(StartPlanted::StartsWithoutLook),
        "media_requires_scene3d" => Ok(StartPlanted::MediaRequiresScene3d),
        "shared_evaluation_marks_every_item_changed" => {
            Ok(StartPlanted::Run(Planted::SharedEvaluationMarksEveryItem))
        }
        "shapes_on_ui_thread" => Ok(StartPlanted::ShapesOnUiThread),
        "run_per_document" => Ok(StartPlanted::RunPerDocument),
        "card_ignores_unknown_occlusion" => Ok(StartPlanted::IgnoresUnknownOcclusion),
        "hashes_every_entry" => Ok(StartPlanted::Seal(Fault::HashesEveryEntry)),
        "takes_foreign_entry" => Ok(StartPlanted::Seal(Fault::TakesForeignEntry)),
        "relation_iterates_to_convergence" => Ok(StartPlanted::Relations(
            deep_canvas_marks::relations::Planted::Iterates,
        )),
        "relation_reads_previous_place" => Ok(StartPlanted::Relations(
            deep_canvas_marks::relations::Planted::PreviousPlace,
        )),
        "constraint_iterates_to_convergence" => Ok(StartPlanted::Constraints(
            deep_canvas_motion::kit::Planted::Iterates,
        )),
        "constraint_reads_previous_output" => Ok(StartPlanted::Constraints(
            deep_canvas_motion::kit::Planted::PreviousFrame,
        )),
        t if input::plant(t).is_some() => Ok(StartPlanted::Input(input::plant(t).unwrap_or(""))),
        "control_kind_recompute"
        | "control_kind_reads_modifiers"
        | "control_kind_no_keyboard"
        // fixed: the planted control kind the start arguments name, once
        | "control_kind_agent_input" => Ok(StartPlanted::ControlKind(Box::leak(
            twin.trim_start_matches("control_kind_")
                .to_string()
                .into_boxed_str(),
        ))),
        "registries_without_slots" => Ok(StartPlanted::Listing(registries::Listing::WithoutSlots)),
        "slot_fill_as_entry" => Ok(StartPlanted::Listing(registries::Listing::FillAsEntry)),
        "validator_without_close" => Ok(StartPlanted::Seal(Fault::NoCloseNames)),
        "close_by_spelling" => Ok(StartPlanted::Seal(Fault::CloseBySpelling)),
        "census_accepts" => Ok(StartPlanted::Seal(Fault::CensusAccepted)),
        "census_skipped" => Ok(StartPlanted::Seal(Fault::CensusSkipped)),
        "census_pack_first" => Ok(StartPlanted::Seal(Fault::CensusPackFirst)),
        "refusal_bad_value_only" => Ok(StartPlanted::Seal(Fault::RefusalBadValueOnly)),
        "pages_capped_at_64mib" => Ok(StartPlanted::Layouts(
            deep_canvas_sandbox::layouts::Planted {
                pages_pack_cap: true,
                ..Default::default()
            },
        )),
        "nav_graph_trusts_link_count" => Ok(StartPlanted::Layouts(
            deep_canvas_sandbox::layouts::Planted {
                trusts_link_count: true,
                ..Default::default()
            },
        )),
        _ if kinds::Planted::named(twin).is_some() => {
            Ok(StartPlanted::Kinds(kinds::Planted::named(twin).ok_or(())?))
        }
        _ if twin.starts_with("kit_admits_all:") => {
            let name = twin.trim_start_matches("kit_admits_all:");
            // fixed: the module kit_admits_all names in the start arguments, once
            Ok(StartPlanted::KitAdmitsAll(Box::leak(
                name.to_string().into_boxed_str(),
            )))
        }
        _ if joins::planted(twin).is_some() => {
            joins::planted(twin).map(StartPlanted::Run).ok_or(())
        }
        _ if steps::planted(twin).is_some() => {
            steps::planted(twin).map(StartPlanted::Run).ok_or(())
        }
        _ if export_planted(twin).is_some() => {
            export_planted(twin).map(StartPlanted::Run).ok_or(())
        }
        "fingerprint_without_sources" => Ok(StartPlanted::Run(Planted::FingerprintWithoutSources)),
        "patch_fix_path_without_id" => Ok(StartPlanted::Run(Planted::PatchFixPathWithoutId)),
        "patch_fix_envelope_without_reason" => {
            Ok(StartPlanted::Run(Planted::PatchFixEnvelopeWithoutReason))
        }
        "key_hashes_raw_bytes" => Ok(StartPlanted::Run(Planted::KeyHashesRawBytes)),
        t if crate::query::input_read::twin(t).is_some() => Ok(StartPlanted::Run(Planted::InputRead(
            crate::query::input_read::twin(t).ok_or(())?,
        ))),
        _ => seams::NetFault::named(twin)
            .map(StartPlanted::Network)
            .ok_or(()),
    }
}
