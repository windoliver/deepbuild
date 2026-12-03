use deep_canvas_physics::doc;

mod nav {
    pub use deep_canvas_physics::nav::*;

    use std::collections::VecDeque;

    use deep_canvas_physics::doc::{Pose, Rot, World};
    use serde_json::{json, Value};

    #[rustfmt::skip]
    #[path = "../../../../tests/acceptance/4401/nav.rs"]
    mod acceptance_4401;
}
