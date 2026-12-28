use deep_canvas::registry::fields::Closure;
use deep_canvas::registry::{BuildSet, Registry};

#[test]
fn a_projections_placement_is_a_closed_list_sealed_with_the_geo_module() {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_geo::module::module())
        .seal()
        .expect("the geo module seals");
    let list = sealed
        .lists
        .iter()
        .find(|l| l.list == "projection@1.placement")
        .expect("the seal holds projection@1.placement");
    assert_eq!(list.words, ["plane"]);
    assert_eq!(
        list.closure,
        Closure::closed(
            "determinism",
            "a map needs to lie on a surface that is neither flat, a sphere nor a terrain plate",
            "a projected inset lands a flat map on any surface",
        )
    );
}
