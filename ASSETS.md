# ASSETS.md: Keel

Check this before building a section. If a "before the build" file is missing, ask for it; never invent a replacement.

## Needed from Cage4D

Nothing before the build. Nothing before launch.

## Made for this site

| Done | File and folder | Section | What it must show | Format | Needed |
|---|---|---|---|---|---|
| [x] | `apps/web/public/models/keel-vault.glb` | all | the vault door with named, separately movable parts (Frame, Door, DoorDrum, WheelBig, WheelSmall, BoltBar, ArmUpper, ArmLower) | GLB, 678 KB | before the build |
| [x] | fonts via `@fontsource/barlow`, `@fontsource/jetbrains-mono` | all | Barlow 400–800, JetBrains Mono 400/600 | npm packages, OFL | before the build |
| [x] | `apps/web/app/icon.png` | browser tab | the vault front view in line art, brown on `#dfd9d4` | PNG 48 × 48 | before launch |
| [x] | `apps/web/app/opengraph-image.png` | link previews | the closed vault at three-quarter view on `#dfd9d4`, with "Keel keeps a bond's price close to what it's worth." | PNG 1200 × 630 | before launch |
| [x] | `apps/web/public/posters/{section}.webp` | each story section, no WebGL | the section's final vault pose, rendered from the model | WebP, 1125 px tall | before launch |
| [ ] | `apps/web/public/readme/*.png` | README | the two-pool demo after a real run, the replay at 00:10 | PNG 1440 × 900 | before launch |

All numbers on screenshots must come from real runs, not the prototype.
