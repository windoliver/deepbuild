# 0094: the Secret Service is reached over a plain session

Status: accepted (#4636). The design names the Secret Service as Linux's secret store (Extensions: Secret). The decisions below are the ones written nowhere else.

## A D-Bus client of our own, not libsecret

- **The Linux helper ships as a static musl binary** (`scripts/release-stage.mjs`), and a static binary can't open `libsecret-1.so` at run time. Linking it at build time would make the whole helper, process reads included, fail to start on a machine without libsecret.
- **`crates/deep-supervisor/src/secret_service.rs` speaks the few calls it needs** on the session bus: `OpenSession`, `SearchItems`, `Unlock`, `GetSecret`, `ReadAlias`, `CreateItem`, `Delete`, and a prompt's `Completed` signal. It adds no crate.
- **Its item is the one `secret-tool` kept**: attributes `service` and `account`, label `DeepBuild <key>`, content type `text/plain`, in the default collection, so values kept before #4636 still read.

## Why the plain algorithm

- **The other algorithm the specification defines encrypts the value between the client and the service** with a Diffie-Hellman exchange and AES. It guards against a reader of the bus traffic, such as a bus monitor's log.
- **Every reader of that traffic can already read the value.** The session bus admits only processes of the same user, and any such process can ask the service for an unlocked item itself, as this client does. The encrypted session adds no boundary there, and it would need a hand-written cipher in the trusted ring or new crates.
- **A locked collection still prompts**: the service, not the client, asks the person to unlock it, as it did for `secret-tool`.
