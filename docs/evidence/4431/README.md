# #4431 evidence: no visible change

The debug replica (`deep-drive`, #1482's 1,000-row fixture at 968 × 792 pt, scale 2) drew the list at rest and with row 18 hovered, once with `crates/deep-app` at main and once on the #4431 branch. Each pair is pixel-identical by sha256:

| Shot | main | #4431 |
| --- | --- | --- |
| at rest | `c157a6e7062ac60f8fbe42ac51f9ccb961a615d33e9fa8828d3c4a5461117988` | `c157a6e7062ac60f8fbe42ac51f9ccb961a615d33e9fa8828d3c4a5461117988` |
| row 18 hovered | `ad36937cf09fac21b1b561467edea1525e765dc11b9f55600362f380d2811a5d` | `ad36937cf09fac21b1b561467edea1525e765dc11b9f55600362f380d2811a5d` |

`hover-before-after.png` puts the hovered pair side by side: main on the left, #4431 on the right. The real app's window couldn't be taken: the screen was locked, so deep-app showed no window.
