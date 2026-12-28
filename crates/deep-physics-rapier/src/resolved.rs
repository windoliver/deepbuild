use deep_canvas_physics::bake::{Build, Pin};

fn pin(text: &str) -> Pin {
    let mut w = text.splitn(3, ' ');
    let mut next = || w.next().unwrap_or_default().to_string();
    let (name, version, features) = (next(), next(), next());
    Pin {
        name,
        version,
        features: features
            .split(',')
            .filter(|f| !f.is_empty())
            .map(String::from)
            .collect(),
    }
}

pub fn build() -> Build {
    built(
        env!("DEEP_PHYSICS_BACKEND"),
        env!("DEEP_PHYSICS_PINS"),
        env!("DEEP_PHYSICS_CARRIED"),
    )
}

pub fn build_2d() -> Build {
    built(
        env!("DEEP_PHYSICS_BACKEND_2D"),
        env!("DEEP_PHYSICS_PINS_2D"),
        env!("DEEP_PHYSICS_CARRIED_2D"),
    )
}

fn built(backend: &str, pins: &str, carried: &str) -> Build {
    let pins_of = |text: &str| text.split(';').filter(|s| !s.is_empty()).map(pin).collect();
    Build {
        implementation: env!("CARGO_PKG_NAME").into(),
        version: env!("CARGO_PKG_VERSION").into(),
        backend: pin(backend),
        pins: pins_of(pins),
        carried: pins_of(carried),
        target: env!("DEEP_PHYSICS_TARGET").into(),
        rustc: env!("DEEP_PHYSICS_RUSTC").into(),
    }
}
