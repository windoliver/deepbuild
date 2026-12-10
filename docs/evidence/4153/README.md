# #4153 evidence

Windows Hello's prompt on the reference Windows machine (Windows 11 on arm64), each image cropped to the prompt's own window.

- `before-prompt.png`: the prompt `deep-hello.ps1` raised through `KeyCredentialManager` at `eda3e695e`. It says only "Making sure it's you". It also opened behind the other windows, and showed only once the window was raised by hand.
- `after-prompt.png`: the prompt this PR's `deep-hello.ps1` raised during `deep setup` in the by-hand test's home, when it makes the key. It opened in front and names what you confirm: "set up Windows Hello to confirm your answers to DeepBuild".
- `after-sign-prompt.png`: the prompt it raised in the same test for `deep inbox answer` on the feature/cancel ask. It shows the `words` of the challenge the key signs: answer "Push feature/cancel to origin?" with "Hold the push".
