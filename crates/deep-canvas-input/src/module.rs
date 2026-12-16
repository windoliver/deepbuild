//! The input canvas module (technical design: Canvas modules, the `input` row): `input@1`'s
//! implementation. It declares `control@1` and fills it with the core control kinds, each with
//! the fixture its kit reads at the seal.

use deep_canvas::registry::{
    Dependency, Implementation, Manifest, Module, Range, Registrar, Semver,
};

use crate::classes::{self, Fault};
use crate::device;
use crate::kit;
use crate::session::Planted;

pub const NAME: &str = "input";
pub const INTERFACE: &str = "input@1";

fn manifest() -> Manifest {
    Manifest {
        name: NAME.into(),
        version: Semver {
            major: 1,
            minor: 0,
            patch: 0,
        },
        core: Range::parse("*").expect("a range"),
        depends_on: [(
            "motion".to_string(),
            Dependency {
                range: Range::parse("^1").expect("a range"),
                optional: true,
            },
        )]
        .into_iter()
        .collect(),
        feature: NAME.into(),
        license: "Apache-2.0".into(),
        implements: INTERFACE.into(),
        implementation: Implementation::reference(NAME, Semver::parse("1.0.0").expect("a version")),
    }
}

/// The input module.
pub fn module() -> Module {
    Module {
        manifest: manifest(),
        register,
    }
}

/// The input module with a planted program, whose `control@1` entry the kit refuses at the
/// seal: `drag_along` computing its entry again from the camera at replay, or the parameter tool
/// stamping its entry as yours.
pub fn planted(name: &str) -> Option<Module> {
    let register: fn(&mut Registrar) = match name {
        "drag_along_recompute" => |r| {
            register_with(r, |kind| Planted {
                recompute: kind == "drag_along",
                ..Planted::default()
            })
        },
        "tool_stamps_you" => |r| {
            register_with(r, |_| Planted {
                tool_stamps_you: true,
                ..Planted::default()
            })
        },
        "point_no_keyboard" => |r| {
            register_with(r, |kind| Planted {
                no_keyboard: kind == "point",
                ..Planted::default()
            })
        },
        "lock_end_without_serial" => |r| {
            register_with(r, |kind| Planted {
                lock_end_without_serial: kind == "actions",
                ..Planted::default()
            })
        },
        "keyboard_skips_fallback" => |r| {
            register_with(r, |kind| Planted {
                keyboard_skips_fallback: kind == crate::kit::DEVICE,
                ..Planted::default()
            })
        },
        "device_bridge_serial" => |r| {
            register_with(r, |_| Planted {
                device_bridge_serial: true,
                ..Planted::default()
            })
        },
        "device_hardware_no_serial" => |r| {
            register_with(r, |_| Planted {
                device_hardware_no_serial: true,
                ..Planted::default()
            })
        },
        "hands_hardware_serial" => |r| {
            register_with(r, |_| Planted {
                device_camera_serial: true,
                ..Planted::default()
            })
        },
        "pen_hardware_no_serial" => |r| {
            register_with(r, |_| Planted {
                device_pen_no_serial: true,
                ..Planted::default()
            })
        },
        "pen_pressure_f32" => |r| register_all(r, |_| Planted::default(), Fault::PenF32),
        "class_129_bytes" => |r| register_all(r, |_| Planted::default(), Fault::Wide129),
        name if PLANTED.contains(&name) => register,
        _ => return None,
    };
    Some(Module {
        manifest: manifest(),
        register,
    })
}

pub const PLANTED: [&str; 16] = [
    "drag_along_recompute",
    "hands_hardware_serial",
    "pen_hardware_no_serial",
    "tool_stamps_you",
    "point_no_keyboard",
    "keyboard_skips_fallback",
    "device_bridge_serial",
    "device_hardware_no_serial",
    "pen_pressure_f32",
    "class_129_bytes",
    "midi_stamps_at_arrival_frame",
    "replay_reads_device",
    "opens_without_backend",
    "class_kit_skips_range",
    "macos_cursor_attached",
    "lock_end_without_serial",
];

pub fn started_as(twin: &str) -> Option<&'static str> {
    let name = twin.strip_prefix("input_")?;
    PLANTED.into_iter().find(|planted| *planted == name)
}

fn register(r: &mut Registrar) {
    register_with(r, |_| Planted::default());
}

fn register_with(r: &mut Registrar, planted: fn(&str) -> Planted) {
    register_all(r, planted, Fault::None);
}

fn register_all(r: &mut Registrar, planted: fn(&str) -> Planted, fault: Fault) {
    crate::ui::register(r);
    r.registry(kit::registry_with(planted(kit::DEVICE)));
    for (name, value) in kit::entries(planted) {
        r.entry(kit::REGISTRY, name, value, "R6");
        if let Some(text) = kit::game::description(name).or(kit::device::description(name)) {
            r.entry_described(text);
        }
    }
    for (name, value) in classes::entries(fault) {
        r.entry(device::REGISTRY, &name, value, "R6");
        if let Some(text) = device::description(&name) {
            r.entry_described(text);
        }
    }
}

/// The input module with one more kind, `test.dial`, a number control the kit runs as it runs
/// the core kinds, for the kit's proof (`test-control-kind`); `planted` names its wrong program:
/// `recompute` (computed again from the camera at replay), `reads_modifiers` (read at the
/// frame), `no_keyboard` or `agent_input`. No shipped build holds it.
pub fn with_test_kind(planted: &str) -> Module {
    let register: fn(&mut Registrar) = match planted {
        "recompute" => |r| {
            register_dial(
                r,
                Planted {
                    recompute: true,
                    ..Planted::default()
                },
            )
        },
        "reads_modifiers" => |r| {
            register_dial(
                r,
                Planted {
                    reads_modifiers: true,
                    ..Planted::default()
                },
            )
        },
        "no_keyboard" => |r| {
            register_dial(
                r,
                Planted {
                    no_keyboard: true,
                    ..Planted::default()
                },
            )
        },
        "agent_input" => |r| {
            register_dial(
                r,
                Planted {
                    agent_input: true,
                    ..Planted::default()
                },
            )
        },
        _ => |r| register_dial(r, Planted::default()),
    };
    Module {
        manifest: manifest(),
        register,
    }
}

pub fn with_unused_kind() -> Module {
    Module {
        manifest: manifest(),
        register: |r| {
            register(r);
            let value = kit::entry(
                "input.unused",
                crate::session::Behavior::Number,
                Planted::default(),
            );
            r.entry(kit::REGISTRY, "input.unused", value, "R6");
        },
    }
}

fn register_dial(r: &mut Registrar, planted: Planted) {
    register(r);
    let value = kit::entry("test.dial", crate::session::Behavior::Number, planted);
    r.entry(kit::REGISTRY, "test.dial", value, "R6");
}
