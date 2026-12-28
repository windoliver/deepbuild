# #1870 evidence

The pictures come from `deep-show screen`: a 960 × 600 window with one canvas panel. Each was drawn once by the merge base `f982cff48a` and once by the branch. They are listed in `media.json` and stored on `refs/evidence/1870`.

| Picture | Run | What it shows |
|---|---|---|
| `panel-big-box-base.png` | base, stored one-box doc with `size: "big"` | An empty window. The layer is dropped and the reply says nothing (`items: []`). |
| `panel-big-box-placeholder.png` | branch, same doc | The panel's placeholder stripes, with the card `out_of_range at items/box/params/size`. The reply's `placeholders` row names `out_of_range` for the doc's layer. |
| `panel-raised-validation-placeholder.png` | branch, plant `renderer_raises_validation_error` | The placeholder, with the card `validation`. The base refuses the plant name (`bad_input`). |
| `panel-clean-base.png`, `panel-clean-branch.png` | clean one-box doc | Byte-identical PNGs. |

## Render-back answers, base and branch

| Case | Base | Branch |
|---|---|---|
| `render_back` of the big-box doc | `code: out_of_range` with no `outcome` | `outcome: not_presented`, `reason: out_of_range`, issue at `items/box/params/size` |
| `gpu_absent` plant | refused as an unknown plant (`bad_input`) | `deep_show` `not_presented` with `reason: unsupported_platform`; `render_back` `code: unsupported_platform` |
| `renderer_raises_validation_error` plant | refused as an unknown plant (`bad_input`) | `not_presented`, `reason: validation`, with a `validation` issue on both `deep_show` and `render_back` |
| clean box, 640 × 400 | presented, `633302be…e487` | presented, `633302be…e487` |

The base answers no device error and no missing GPU, because before this change a draw had no plant that could raise one or remove the GPU. On the base, `Hub::present` turned any failed 3D draw into `timeout` and never read what the device raised, so a frame with a device error was presented.

## Taste call (criterion 7, delegated)

The placeholder reads as a deliberate "nothing drawn here" state, not a blank or broken panel. The reason card names the code and its path in the same place as the panel's other overlay notes. Judged acceptable as the owner's delegate. The owner overrules by reopening the issue.
