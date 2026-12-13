use crate::hub::HubError;

pub(super) fn why(error: &HubError) -> String {
    if crate::plain::planted("answer-error-debug-form") {
        return format!("{error:?}");
    }
    match error {
        HubError::Refused(refusal) => refusal["remediation"].as_str().map_or_else(
            || crate::copy::text("card.not_sent").to_owned(),
            |message| crate::copy::fill("card.not_sent_because", &[&message]),
        ),
        _ => crate::copy::text("card.not_sent").to_owned(),
    }
}
