use deep_canvas::registry::Module;

pub fn sandbox_needs_logic() -> Module {
    let mut m = deep_canvas_sandbox::module::module();
    m.manifest.depends_on.insert(
        "logic".into(),
        deep_canvas::registry::Dependency {
            range: deep_canvas::registry::Range::parse("^1").expect("a range"),
            optional: false,
        },
    );
    m
}

pub fn logic_needs_physics() -> Module {
    let mut m = deep_logic::module::module();
    m.manifest.depends_on.insert(
        "physics".into(),
        deep_canvas::registry::Dependency {
            range: deep_canvas::registry::Range::parse("^1").expect("a range"),
            optional: false,
        },
    );
    m
}

pub fn loop_registers_effects_audit() -> Module {
    fn register(r: &mut deep_canvas::registry::Registrar) {
        (deep_canvas_loop::module().register)(r);
        r.check("effects.audit", "same", &[], |_, _| Vec::new());
    }
    let mut m = deep_canvas_loop::module();
    m.manifest.depends_on.insert(
        "effects".into(),
        deep_canvas::registry::Dependency {
            range: deep_canvas::registry::Range::parse("^1").expect("a range"),
            optional: false,
        },
    );
    m.register = register;
    m
}
