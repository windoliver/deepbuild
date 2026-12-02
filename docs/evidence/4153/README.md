# #4153 evidence

Windows Hello's prompt on the reference Windows machine (Windows 11 on arm64), each image cropped to the prompt's own window.

- `before-prompt.png`: the prompt `deep-hello.ps1` raised through `KeyCredentialManager` at `eda3e695e`. It says only "Making sure it's you". It also opened behind the other windows, and showed only once the window was raised by hand.
- `after-prompt.png`: the prompt this PR's `deep-hello.ps1` raised, through the Passport key storage provider with `Use Context`, during `deep setup` in the by-hand test's home. It opened in front, over the window that was in front, and names what you confirm: "set up Windows Hello to confirm your answers to DeepBuild". The sign path sets the same property to the confirmation's `words`, which the signed challenge carries; no sign prompt was recorded yet.
