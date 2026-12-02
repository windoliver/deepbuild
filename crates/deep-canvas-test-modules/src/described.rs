use deep_canvas::registry::lists::RegistryDef;
use deep_canvas::registry::{Module, Registrar};
use serde_json::{json, Value};

use super::{box_param, kind, manifest, number};

const SINCE: &str = "R2";
const OWN: &str = "A rectangle with rounded corners";
const OVER: &str = "A box the length check draws, with a line that runs one character past the last one the lane allows, so its count of characters sits just over the cap and the lane fails it, naming that length in full.";
const FITS: &str = "A box the length check draws, with a line that runs to the very last character the lane allows and stops there, so its count of characters sits exactly on the cap and the lane passes it as it is, too.";

fn whole_turns(v: &Value) -> Result<(), String> {
    match v["turns"].as_i64() {
        Some(_) => Ok(()),
        None => Err(format!("turns {} is no whole number", v["turns"])),
    }
}

fn register_bare(r: &mut Registrar) {
    r.registry(
        RegistryDef::new(
            "test.bare@1",
            json!({"type": "object", "properties": {"turns": {"type": "integer"}}, "required": ["turns"]}),
            &["module"],
            SINCE,
        )
        .rule("turns", "a knob without whole turns", whole_turns)
        .planted("half", json!({"turns": 0.5})),
    );
    r.entry("test.bare@1", "knob", json!({"turns": 3}), SINCE);
    r.kind(
        kind("test", "bare.tile", vec![box_param(), number("grout")]),
        &[],
        "rect@1",
    );
}

pub fn bare() -> Module {
    Module {
        manifest: manifest("test.bare", &[]),
        register: register_bare,
    }
}

fn rounded_rect(r: &mut Registrar, text: &str) {
    r.kind(
        kind("test", "rounded_rect", vec![box_param()]),
        &[],
        "rect@1",
    )
    .described(text);
}

fn register_rounded_restated(r: &mut Registrar) {
    rounded_rect(r, "Rounded rect");
}

fn register_rounded(r: &mut Registrar) {
    rounded_rect(r, OWN);
}

fn register_rounded_copied(r: &mut Registrar) {
    rounded_rect(r, OWN);
    r.kind(
        kind("test", "rounded_square", vec![box_param()]),
        &[],
        "rect@1",
    )
    .described(OWN);
}

fn rounded_module(register: fn(&mut Registrar)) -> Module {
    Module {
        manifest: manifest("test.rounded", &[]),
        register,
    }
}

pub fn rounded_restated() -> Module {
    rounded_module(register_rounded_restated)
}

pub fn rounded() -> Module {
    rounded_module(register_rounded)
}

pub fn rounded_copied() -> Module {
    rounded_module(register_rounded_copied)
}

fn register_long(r: &mut Registrar) {
    r.kind(kind("test", "long.over", vec![box_param()]), &[], "rect@1")
        .described(OVER);
    r.kind(kind("test", "long.fits", vec![box_param()]), &[], "rect@1")
        .described(FITS);
}

pub fn long() -> Module {
    Module {
        manifest: manifest("test.long", &[]),
        register: register_long,
    }
}
