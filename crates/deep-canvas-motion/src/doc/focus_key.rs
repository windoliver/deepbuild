#[derive(Clone, Debug, PartialEq)]
pub enum FocusKey {
    At(f64),
    Item(String),
}
