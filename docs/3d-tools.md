# 3D tools

The tools on this machine for making and changing the 3D models of the demos. All four run from the command line.

| Tool | Where | Use it to | Not for |
|---|---|---|---|
| Blender 5.2 | `E:\blender\blender.exe` (not on PATH) | Change part of an existing model, cut, join, bend, read FBX, read and write Draco, render a check picture | |
| Sculta | `D:\git_2025\sculta` | Build a new hard-edged object from a script: station, machine, sign, fence | Changing a sculpted or scanned mesh |
| Hullyeah | `D:\git_2025\hullyeah` | Clean a generated or scanned mesh, reduce triangles, LODs, UVs, baked maps, collision hulls, a quick report on a file | Moving or adding parts, skeletons, Draco files |
| BoneDry | `D:\git_2025\bonedry` | Skeletons, skinning, walk cycles, cloth, joints; writes an animated GLB | Editing the shape of a mesh |

Licences: Hullyeah is MIT or Apache-2.0, BoneDry is MIT, Sculta is GPL-3.0. Check them before shipping any of the tools' own code or WASM in a demo.

## Which one

- A new object: Sculta. Example: `apps/steam-island/tools/robot-station.sculta`.
- A fix in one place of an existing model: a Blender script. Example: `apps/steam-island/tools/fix-bridge.py`.
- A messy model from Tripo, Meshy or a scan: Hullyeah first, then Blender for what is left.
- Something that bends or walks: BoneDry, or Blender by hand. Rig last: changing the mesh afterwards can break the skinning.
- Something that only turns or slides (wheels, rods): no skeleton. Keep it a separate object and move it in three.js.

## Commands

In Git Bash:

```
/e/blender/blender.exe -b --factory-startup -P script.py -- in.glb out.glb
node D:/git_2025/sculta/bin/sculta.mjs eval --strict --scene --out out.glb model.sculta
node D:/git_2025/hullyeah/bin/hullyeah.mjs inspect in.glb
node D:/git_2025/hullyeah/bin/hullyeah.mjs eval --load in.glb --out out.glb --render check.png steps.hull
node D:/git_2025/bonedry/npm/bin/bonedry.mjs eval --out walk.glb walk.bd
```

`node <tool>.mjs spec` prints the language of Sculta, Hullyeah and BoneDry. Each repository also has a `SKILL.md`.

## Good to know

- Work on a copy of a model that the page uses. Replace the original after looking at the result.
- Hullyeah cannot read a Draco-compressed GLB such as `island.glb` (`accessor missing bufferView`). Export it from Blender without Draco first.
- With the Node version of Hullyeah, give the mesh with `--load`. `load("file.glb")` inside a script does not work there. A script then starts with `|`, for example `| weld(eps=1e-4) | decimate(tris=900)`.
- Hullyeah, Sculta and BoneDry have z up, as Blender does. three.js and GLB have y up; the tools convert when they read and write GLB.
