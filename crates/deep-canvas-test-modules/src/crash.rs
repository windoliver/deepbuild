use deep_canvas::registry::{Module, Registrar};
use deep_canvas::schedule::{OpError, Val, View};

use super::{kind, test_module};

fn named<'a>(v: &mut View<'a>) -> Result<Option<&'a str>, OpError> {
    Ok(v.item()?["id"].as_str())
}

fn aborts(v: &mut View<'_>) -> Result<(), OpError> {
    if named(v)? == Some("boom") {
        std::process::abort();
    }
    stalls(v)
}

fn stalls(v: &mut View<'_>) -> Result<(), OpError> {
    while named(v)? == Some("stall") {
        std::thread::park();
    }
    v.write("test.crash.out", Val::typed(0.0))
}

fn register(r: &mut Registrar, run: fn(&mut View<'_>) -> Result<(), OpError>) {
    r.kind(kind("test", "crash", Vec::new()), &[], "");
    r.array("test.crash.out", "f32", "item", "params", "items");
    r.operator("out", "items", &["self"], &["test.crash.out"])
        .run(run);
}

pub fn crash() -> Module {
    test_module("test.crash", &[], |r| register(r, aborts))
}

pub fn crash_fixed() -> Module {
    test_module("test.crash", &[], |r| register(r, stalls))
}
