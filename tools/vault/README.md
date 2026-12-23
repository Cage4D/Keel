# Vault model generator

`vault3d.html` builds the vault door in Three.js from code and can export it as `keel-vault.glb` with named parts (Frame, Door, DoorDrum, WheelBig, WheelSmall, BoltBar, ArmUpper, ArmLower, HingePlate, PullHandle).

It expects `three` at `./node_modules/three` (`npm i three@0.181`) and a static server in this folder (`npx serve .`).

- Preview: open `vault3d.html?solid=1` (solid) or `vault3d.html?ink=%235c544d&bg=%23dfd9d4` (wireframe).
- Query parameters: `open` (door angle), `spin` (handwheel), `retract` (0 to 1 bolts), `explode`, `yaw`, `pitch`, `zoom`.
- Export: `python3 export_vault.py` loads `vault3d.html?solid=1&export=1` in headless Chrome and writes `models/keel-vault.glb`. Edit the server URL and Chrome path at the top of the script for your machine.

The page adds a closed back panel to the frame in code (`makeVault` in the approved page), so the GLB itself has an open back.
