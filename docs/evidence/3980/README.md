# #3980: nav.tiled@1 tiles on macOS arm64 and Linux x86_64

The blind suite's AC1 triple test reads a `deep job export` made on Linux x86_64, named by `DEEP_3980_X64_LINUX_EXPORT`. One was made on Dec 8, 2026 by a real Linux x86_64 hub with #183's recipe: `docs/evidence/183/linux-hub.sh 3980`. The hub installed `packages/jobs/asset-tools`, ran the suite's bridge job from `$TMPDIR/deep-3980-proof/` through `deep_job {op: run}`, and exported it.

One step differed from #183's. The headless builder's cargo registry volume was empty, so `deep-supervisor`, `deep-hook` and `deep-evidence` were cross-built for `x86_64-unknown-linux-gnu` from crates vendored offline out of this Mac's own cargo cache (`cargo vendor --offline`), with nothing downloaded.

The export's `jobs.json` says `x64-linux`. All 19 of its outputs have the same sha256 as the job's outputs on macOS arm64 (Node v26.14.0, this checkout):

| Output | sha256 (both) |
| --- | --- |
| graph | `bc0708130183c16f821c5cddd08b8fffd1814b7f82c808713479543e4c2db221` |
| receipt | `77a98911bf5160d8d312c73244e307df5428f2575c86d5cf6437461e0e67da53` |
| tiles | `ae0ca482d6fab825ed08c993f22af5dd2a454e9854c727f277d7d7c767076ad6` |
| tile.0.0 | `0a323002e343388f4cd7e6dfe54ec81f977ef84976e95bd69b2c740dbaffb68d` |
| tile.0.1 | `487962e9d03a9d359552e31715711533625378e07c3c80011d87dc6d6885d1a8` |
| tile.0.2 | `74873d1a1d89a1f507d9f260adf9cf133423f8796b8894be34c1f083e5e83f84` |
| tile.0.3 | `ba371b601a8612bd7b2a96629be4cee0ebcfec9578c4f2a357be5e3dccb3f31f` |
| tile.1.0 | `07c2a8e5ce8a63d80d607feec4c7ba5b65cb2837f330843fec752a0baf5f9cbf` |
| tile.1.1 | `03068880264bff1ec7423b119951c6c9b4507899befde26a0ef8431e5ffed3e5` |
| tile.1.2 | `c224724e0b45b21e6d2461311806b36574359d2c4ad9824bf7ae3f93fc102b68` |
| tile.1.3 | `25063fc2724b44154ee7c00f9efd1f53a34e30c5d48591d75f7110a9e7ad3c95` |
| tile.2.0 | `3c051ceebdd333b8ef66a5da78d64aa6de7567974ecc34bf96ef3efce2df9bea` |
| tile.2.1 | `644e223d6864f4e9f19c3406ba88b830a50dc2f99014ff7c4c7d5fc2b1437205` |
| tile.2.2 | `4220de384537a02e47b32fd4dd33ff090bcaefed8e8749193dbb6e8326094b35` |
| tile.2.3 | `5cc859c4e0050711060638a115de69624bb7ac408afcf550699cabbf9cb14786` |
| tile.3.0 | `dba3105f56ba1176867dd8cd38ae26c09e1396607bc9d259b57db51a8d935c5e` |
| tile.3.1 | `d191b4ff474b6cd85ea85ab038dbe1f541ba52313e4ff7e2eda006fa4334484a` |
| tile.3.2 | `eb392f323925358b3cd53772baed1e5e9ce6b45eb3ee13a721686d1c71e83408` |
| tile.3.3 | `e9ddeb4e2912b3e6884e1ba48ad681fdc236820d9509ffea951ea910b7ed5f50` |

The wasm32 leg has no export: no wasm32 runner or hub runs the Node navigate tool, so that part of AC1 reads INCONCLUSIVE.
