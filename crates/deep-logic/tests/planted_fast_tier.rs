use deep_logic::{first_party, Logic, Planted};
use deep_sandbox_wasmtime::{compiles, cranelift_compiles};
use serde_json::json;

#[test]
fn a_pack_check_runs_each_planted_library_on_the_fast_tier_and_its_reference_library_with_cranelift(
) {
    let cache = std::env::temp_dir().join(format!("planted-fast-tier-{}", std::process::id()));
    std::env::set_var("DEEP_WASM_CACHE_DIR", &cache);
    let navlib = first_party::packs()
        .iter()
        .find(|p| p["name"] == "navlib")
        .expect("the navlib pack is first-party");
    let planted = navlib["interfaces"]["nav.lib@1"]["planted"]
        .as_array()
        .expect("nav.lib@1's planted libraries")
        .len();
    let (made, cranelift) = (compiles(), cranelift_compiles());
    let reply = Logic::new(Planted::default())
        .handle(&json!({"call": "pack_check", "pack": navlib, "assets": first_party::assets()}));
    let (made, cranelift) = (compiles() - made, cranelift_compiles() - cranelift);
    let _ = std::fs::remove_dir_all(&cache);
    assert_eq!(reply["ok"], true, "navlib's check: {reply}");
    assert!(
        cranelift > 0,
        "the reference library's fixtures compile with Cranelift: {made} compiles, {cranelift} with Cranelift"
    );
    assert!(
        made - cranelift >= planted as u64,
        "each of the {planted} planted libraries runs its fixtures on the fast tier: {made} compiles, {cranelift} with Cranelift"
    );
}
