use deep_canvas::document::expands::{Expand, Lowered, Refusal, Request};
use deep_canvas::registry::{Module, Registrar};

use super::{kind, test_module};

fn aborts(request: &Request<'_>) -> Result<Lowered, Vec<Refusal>> {
    if request.id == "boom" {
        std::process::abort();
    }
    stalls(request)
}

fn stalls(request: &Request<'_>) -> Result<Lowered, Vec<Refusal>> {
    while request.id == "stall" {
        std::thread::park();
    }
    Ok(Lowered::default())
}

fn register(r: &mut Registrar, expand: Expand) {
    r.kind(kind("test", "crash", Vec::new()), &[], "");
    r.expands("test.crash", expand);
}

pub fn crash() -> Module {
    test_module("test.crash", &[], |r| register(r, aborts))
}

pub fn crash_fixed() -> Module {
    test_module("test.crash", &[], |r| register(r, stalls))
}
