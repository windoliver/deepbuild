use deep_shell::ui::*;

use crate::chrome::{sizes, Chrome, Typed as _};
use crate::hub::HubError;

const SIGNED_AT: &str = "/params/signature/signed/at";

pub(super) fn why(error: &HubError) -> String {
    if crate::plain::planted("answer-error-debug-form") {
        return format!("{error:?}");
    }
    let unreachable = match error {
        HubError::Io(_) => true,
        HubError::Protocol(said) => said == crate::hub::CLOSED,
        _ => false,
    };
    if unreachable {
        return crate::copy::text("card.not_sent").to_owned();
    }
    let lead = match error {
        HubError::Refused(refusal) if refusal["path"] == SIGNED_AT => "card.not_sent_clock",
        _ => "card.not_sent_because",
    };
    crate::copy::fill(lead, &[&crate::hub::why(error)])
}

pub(super) fn drawn(failed: &str, chrome: &Chrome) -> Vec<AnyElement> {
    let (lead, detail) = failed
        .split_once('\n')
        .map_or((failed, None), |(lead, detail)| (lead, Some(detail)));
    let line = |id: &'static str, text: &str| {
        let text = SharedString::from(text.to_owned());
        crate::views::observed(id)
            .role(Role::Label)
            .aria_label(text.clone())
            .typed(sizes().small)
            .child(text)
    };
    let mut drawn = vec![line("card-failed", lead).into_any_element()];
    drawn.extend(detail.map(|detail| {
        line("card-failed-detail", detail)
            .text_color(chrome.ink_secondary)
            .into_any_element()
    }));
    drawn
}
