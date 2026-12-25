"""Run with Blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/export-equipment.py -- /path/to/IRONIX-Media."""
import bpy
import hashlib
import json
import sys
from pathlib import Path

root = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
lab = root / "Media-Lab"
out = root / "web"
out.mkdir(exist_ok=True)
models = json.loads((lab / "registry.json").read_text(encoding="utf-8-sig"))["models"]
assert len(models) == 21
for key, entry in models.items():
    path = lab / entry["master"]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == entry["sha256"]
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    assert not bpy.data.libraries
    print("MASTER", key, bpy.data.version, len(bpy.context.visible_objects))
    result = bpy.ops.export_scene.gltf(
        filepath=str(out / f"{key}-{entry['version']}.glb"),
        export_format="GLB", use_visible=True, export_apply=True,
        export_animations=False, export_cameras=False, export_lights=False,
        export_extras=False, export_skins=False, export_morph=False,
    )
    assert "FINISHED" in result
