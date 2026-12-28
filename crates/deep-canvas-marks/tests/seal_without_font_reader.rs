use deep_canvas::registry::{BuildSet, Registry};

#[test]
fn a_full_build_seals_the_text_module_in_a_binary_that_links_no_font_reader() {
    let sealed = Registry::new(BuildSet::Full)
        .with(deep_canvas_marks::modules::text())
        .with(deep_canvas_marks::modules::look())
        .with(deep_canvas_marks::modules::marks2d())
        .with(deep_canvas_marks::modules::data())
        .seal();
    assert!(sealed.is_ok(), "{:?}", sealed.err());
}
