use deep_canvas::registry::{Dependency, Module, Range};

pub fn needing(mut m: Module, name: &str) -> Module {
    m.manifest.depends_on.insert(
        name.into(),
        Dependency {
            range: Range::parse("^1").expect("a range"),
            optional: false,
        },
    );
    m
}

pub fn sandbox_needs_logic() -> Module {
    needing(deep_canvas_sandbox::module::module(), "logic")
}

pub fn logic_needs_physics() -> Module {
    needing(deep_logic::module::module(), "physics")
}

pub fn loop_registers_effects_audit() -> Module {
    fn register(r: &mut deep_canvas::registry::Registrar) {
        (deep_canvas_loop::module().register)(r);
        r.check("effects.audit", "same", &[], |_, _| Vec::new());
    }
    let mut m = needing(deep_canvas_loop::module(), "effects");
    m.register = register;
    m
}
