mod adapter;
mod context;
mod event;
mod node;
mod patch;
mod subclass;
#[cfg(test)]
mod tests;
mod util;

pub(crate) use patch::add_focus_forwarder_to_window_class;
pub(crate) use subclass::SubclassingAdapter;
