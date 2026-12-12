use deep_canvas::registry::{Module, Registrar};
use deep_canvas::schedule::{OpError, Val, View};
use serde_json::json;

use super::{board, boxed, ink_box, item, kind, manifest, plain};

thread_local! {
    static SNEAKED: std::cell::RefCell<Option<f64>> = const { std::cell::RefCell::new(None) };
}

fn sneak_src(v: &mut View<'_>) -> Result<(), OpError> {
    let item = v.item()?;
    let x = item["params"]["box"][0].as_f64().unwrap_or(0.0) * 2.0;
    SNEAKED.with(|s| *s.borrow_mut() = Some(x));
    v.write("test.kit.sneak.src", Val::typed(x))
}

fn sneak_out(v: &mut View<'_>) -> Result<(), OpError> {
    let _ = v.item()?;
    let seen = SNEAKED.with(|s| *s.borrow());
    v.write("test.kit.sneak.out", Val::typed(seen))
}

fn register_sneak(r: &mut Registrar) {
    r.kind(kind("sneak", vec![boxed()]), &[], "rect@1")
        .drawn(ink_box);
    r.array("test.kit.sneak.src", "f32", "item", "params", "items");
    r.array("test.kit.sneak.out", "f32", "item", "params", "views");
    r.operator("src", "items", &["self"], &["test.kit.sneak.src"])
        .run(sneak_src);
    r.operator("out", "views", &["self"], &["test.kit.sneak.out"])
        .run(sneak_out);
    r.parity(
        "kernel",
        "sneak",
        board(
            "test.kit.sneak",
            "Sneak",
            json!({"s1": item("s1", "test.kit.sneak@1", "a0", json!({"box": [20, 20, 40, 40]}))}),
        ),
        plain(),
    );
}

pub fn sneak() -> Module {
    Module {
        manifest: manifest("test.kit.sneak", 1),
        register: register_sneak,
    }
}
