use deep_canvas_motion::program::{Options, Planted};

fn constraint_builds_a_vector_per_frame() -> Options {
    Options {
        planted: Planted::ConstraintBuildsVectorPerFrame,
        ..Options::default()
    }
}

fn main() {
    acceptance_2659_probe::run(constraint_builds_a_vector_per_frame);
}
