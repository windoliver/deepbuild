use std::path::Path;

use deep_canvas::schedule::sha256_hex;
use serde_json::Value;

const FILES: &[(&str, &[u8])] = gallery! { include_bytes:
    "energy_book" => "look.json";
    "logic_01_counter" => "json" "wat" "wasm";
    "logic_02_dice" => "json" "wat" "wasm";
    "logic_03_reflex" => "json" "wat" "wasm";
    "logic_04_twentyone" => "json" "wat" "wasm";
    "logic_05_lights" => "json" "wat" "wasm";
    "logic_06_simon" => "json" "wat" "wasm";
    "logic_07_door" => "json" "wat" "wasm";
    "logic_08_drop" => "json" "wat" "wasm";
    "logic_09_net" => "json" "wat" "wasm";
    "logic_10_orders" => "json" "wat" "wasm";
    "logic_11_scout" => "json" "wat" "wasm";
    "logic_12_gap" => "json" "wat" "wasm";
    "logic_13_line" => "json" "wat" "wasm";
    "logic_14_kettle" => "json" "wat" "wasm";
    "logic_15_board" => "json" "wat" "wasm";
    "logic_16_forklift" => "json" "wat" "wasm";
    "logic_17_climb" => "json" "wat" "wasm";
    "logic_18_explore" => "json" "wat" "wasm"
        "cell_0_0.json" "cell_0_1.json" "cell_1_0.json" "cell_1_1.json";
    "logic_19_dash" => "json" "wat" "wasm";
    "logic_20_guard" => "json" "wat" "wasm";
    "logic_21_volts" => "json" "wat" "wasm";
    "logic_22_dig" => "json" "wat" "wasm";
    "logic_23_bell" => "json" "wat" "wasm" "stg";
    "marks2d_01_paddle" => "json" "wat" "wasm";
    "marks2d_02_maze" => "json" "wat" "wasm";
    "marks2d_03_quiz" => "json" "wat" "wasm";
    "marks2d_04_pairs" => "json" "wat" "wasm";
    "marks2d_05_spotlight" => "json" "wat" "wasm";
    "marks2d_06_shutter" => "json" "wat" "wasm" "png";
    "marks2d_07_panel" => "json" "wat" "wasm" "png";
    "input_01_greenhouse" => "json" "wat" "wasm";
    "input_02_safe" => "json" "wat" "wasm";
    "input_03_rover" => "json" "wat" "wasm";
    "input_04_signal" => "json" "wat" "wasm";
    "data_01_harvest" => "json" "wat" "wasm";
    "data_02_hexes" => "json" "wat" "wasm" "png";
    "data_03_spread" => "json" "wat" "wasm";
    "data_04_whirl" => "json" "wat" "wasm";
    "data_05_saddle" => "json" "wat" "wasm";
    "cells_01_dungeon" => "json" "wat" "wasm";
    "cells_02_garden" => "json" "wat" "wasm";
    "cells_03_snake" => "json" "wat" "wasm";
    "cells_04_flood" => "json" "wat" "wasm";
    "motion_01_hop" => "json" "wat" "wasm";
    "motion_02_lanterns" => "json" "wat" "wasm";
    "motion_03_crane" => "json" "wat" "wasm";
    "motion_04_bloom" => "json" "wat" "wasm";
    "physics_01_ferry" => "json" "wat" "wasm";
    "physics_02_gap" => "json" "wat" "wasm";
    "physics_03_park" => "json" "wat" "wasm";
    "physics_04_breakout" => "json" "wat" "wasm";
    "effects_01_forge" => "json" "wat" "wasm";
    "effects_02_dusk" => "json" "wat" "wasm";
    "effects_03_graffiti" => "json" "wat" "wasm";
    "effects_04_aurora" => "json" "wat" "wasm";
    "net_01_tug" => "json" "wat" "wasm";
    "net_02_sprint" => "json" "wat" "wasm";
    "net_03_buzz" => "json" "wat" "wasm";
    "net_04_vault" => "json" "wat" "wasm";
    "media_01_bell" => "json" "wat" "wasm" "wav";
    "media_02_beat" => "json" "wat" "wasm" "wav";
    "media_03_echo" => "json" "wat" "wasm" "wav";
    "media_04_go" => "json" "wat" "wasm" "wav" "transcript.json" "words.json";
    "scene3d_01_lighthouse" => "json" "wat" "wasm";
    "scene3d_02_potter" => "json" "wat" "wasm";
    "scene3d_03_orchard" => "json" "wat" "wasm";
    "scene3d_04_swan" => "json" "wat" "wasm" "png";
    "scene3d_05_boiler" => "json" "wat" "wasm";
    "scene3d_06_mill" => "json" "wat" "wasm" "glb";
    "scene3d_06_mill_sails_0" => "glb";
    "scene3d_06_mill_sails_1" => "glb";
    "scene3d_06_mill_sails_2" => "glb";
    "scene3d_06_mill_sails_3" => "glb";
    "scene3d_06_mill_sails_4" => "glb";
    "scene3d_06_mill_sails_5" => "glb";
    "skin_01_lamp" => "json" "wat" "wasm" "glb";
    "skin_02_arm" => "json" "wat" "wasm" "glb";
    "skin_03_tortoise" => "json" "wat" "wasm" "glb" "wav";
    "skin_04_eel" => "json" "wat" "wasm" "glb";
};

pub(super) fn bytes(file: &str) -> Option<Vec<u8>> {
    let held = FILES.iter().find(|(name, _)| *name == file);
    held.map(|(_, bytes)| bytes.to_vec())
}

pub(super) fn named(document: &Value) -> Vec<(String, &'static [u8])> {
    let mut hashes: Vec<&str> = Vec::new();
    crate::evidence::named(document, &mut hashes);
    let files = FILES.iter().map(|(_, bytes)| (sha256_hex(bytes), *bytes));
    files
        .filter(|(sha, _)| hashes.contains(&sha.as_str()))
        .collect()
}

pub(crate) fn keep(evidence: &Path, document: &Value) {
    let mut hashes: Vec<&str> = Vec::new();
    crate::evidence::named(document, &mut hashes);
    for sha in hashes {
        if crate::evidence::has(evidence, sha) {
            continue;
        }
        if let Some((_, bytes)) = FILES.iter().find(|(_, bytes)| sha256_hex(bytes) == sha) {
            let _ = crate::evidence::put(evidence, bytes);
        }
    }
}
