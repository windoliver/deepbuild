use super::{declares, Module, SealError};

pub(super) fn may_read(
    modules: &[Module],
    name: &str,
    who: &str,
    read: &str,
    owner: &str,
    private: bool,
) -> Result<(), Box<SealError>> {
    if private && owner != name {
        let implementation = |n: &str| {
            modules
                .iter()
                .find(|m| m.manifest.name == n)
                .map(|m| m.manifest.implementation.name.as_str())
        };
        let (reader, owned_by) = (implementation(name), implementation(owner));
        let mut err = SealError::new(
            "private_read",
            &[name, owner],
            &[read],
            format!(
                "{who} `{read}`, a private array of `{owner}` ({})",
                owned_by.unwrap_or(owner)
            ),
        );
        err.implementations = [reader, owned_by]
            .into_iter()
            .flatten()
            .map(str::to_string)
            .collect();
        err.implementations.sort();
        return Err(err);
    }
    may_depend(modules, name, who, &format!("`{read}`"), read, owner)
}

pub(super) fn may_depend(
    modules: &[Module],
    name: &str,
    who: &str,
    what: &str,
    read: &str,
    owner: &str,
) -> Result<(), Box<SealError>> {
    if owner != name && !declares(modules, name, owner) {
        return Err(SealError::new(
            "undeclared_dependency",
            &[name, owner],
            &[read],
            format!("{who} {what} of `{owner}`, which `{name}` does not depend on"),
        ));
    }
    Ok(())
}
