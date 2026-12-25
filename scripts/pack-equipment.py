"""Pack a static copy of Sentinel and losslessly compress the review assets."""
import gzip
import json
import struct
import sys
from pathlib import Path

root = Path(sys.argv[1])
web = root / "web"
packed = root / "packed"
packed.mkdir(exist_ok=True)
actor = (root / "Character/Titanium/Sentinel-Titanium.glb").read_bytes()
size = struct.unpack_from("<I", actor, 12)[0]
doc = json.loads(actor[20:20+size])
data = actor[28+size:]
# Only remove unused animation channels, zero-weight morphs and internal rig attributes.
assert len(doc["meshes"]) == len(doc["images"]) == 1
mesh = doc["meshes"][0]
assert not any(mesh.pop("weights")) and not any(doc["nodes"][0].get("weights", []))
del doc["animations"]
mesh.pop("extras", None)
views, accessors = [], []
binary = bytearray()

def view(index):
    v = doc["bufferViews"][index]
    start = v.get("byteOffset", 0)
    views.append({**v, "byteOffset": len(binary)})
    binary.extend(data[start:start+v["byteLength"]])
    binary.extend(bytes(-len(binary) % 4))
    return len(views)-1

def accessor(index):
    a = doc["accessors"][index]
    accessors.append({**a, "bufferView": view(a["bufferView"])})
    return len(accessors)-1

for primitive in mesh["primitives"]:
    del primitive["targets"]
    primitive["indices"] = accessor(primitive["indices"])
    primitive["attributes"] = {k: accessor(i) for k,i in primitive["attributes"].items() if not k.startswith("_")}
doc["images"][0]["bufferView"] = view(doc["images"][0]["bufferView"])
doc.update(accessors=accessors, bufferViews=views, buffers=[{"byteLength": len(binary)}])
meta = json.dumps(doc, separators=(",", ":")).encode()
meta += b" " * (-len(meta) % 4)
glb = struct.pack("<4sIII4s", b"glTF", 2, 28+len(meta)+len(binary), len(meta), b"JSON")
(web/"Sentinel-Titanium.glb").write_bytes(glb+meta+struct.pack("<I4s",len(binary),b"BIN\0")+binary)
registry = json.loads((root/"Media-Lab/registry.json").read_text())
for name in ["Sentinel-Titanium"] + [k+"-"+v["version"] for k,v in registry["models"].items()]:
    raw = (web/(name+".glb")).read_bytes()
    content = gzip.compress(raw, compresslevel=9, mtime=0)
    assert gzip.decompress(content) == raw
    (packed/(name+".bin")).write_bytes(content)
    print(name,len(raw),len(content))
