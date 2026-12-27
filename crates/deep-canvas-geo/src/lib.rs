pub mod cells;
pub mod chain;
pub mod furniture;
pub mod grid;
pub mod layer;
pub mod line;
pub mod map;
pub mod module;
pub mod projection;
pub mod registry;
pub mod shapes;

pub use map::{Atlas, Placement};
pub use projection::Projection;

pub fn bucket(zoom: f64) -> i32 {
    let mut b = 0;
    while b < 40 && deep_canvas::ops::powi(2.0, b + 1) <= zoom {
        b += 1;
    }
    while b > -40 && deep_canvas::ops::powi(2.0, b) > zoom {
        b -= 1;
    }
    b
}

pub fn px_in_u(bucket: i32) -> f64 {
    deep_canvas::ops::powi(2.0, -(bucket + 1))
}
