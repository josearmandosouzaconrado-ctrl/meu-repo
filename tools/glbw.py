# Minimal GLB writer (numpy). meshes: [{name, pos, uv?, nrm?, idx, mat, node_name?}] materials: [{name, img(bytes)|None, mime, color, alpha, metal, rough, double}]
import json, struct, numpy as np
def write_glb(path, meshes, materials, nodes_groups=None):
    bin_ = bytearray(); views = []; accs = []
    def add(arr, target=None, comp=None, typ=None, minmax=False):
        arr = np.ascontiguousarray(arr)
        while len(bin_) % 4: bin_.append(0)
        off = len(bin_); bin_.extend(arr.tobytes())
        v = {"buffer": 0, "byteOffset": off, "byteLength": arr.nbytes}
        if target: v["target"] = target
        views.append(v)
        a = {"bufferView": len(views)-1, "componentType": comp, "count": int(arr.shape[0]), "type": typ}
        if minmax: a["min"] = arr.min(0).tolist(); a["max"] = arr.max(0).tolist()
        accs.append(a); return len(accs)-1
    images, textures, mats = [], [], []
    for m in materials:
        pbr = {"baseColorFactor": m.get("color", [1,1,1,1]), "metallicFactor": m.get("metal", 0.0), "roughnessFactor": m.get("rough", 0.8)}
        if m.get("img") is not None:
            while len(bin_) % 4: bin_.append(0)
            off = len(bin_); bin_.extend(m["img"]); views.append({"buffer": 0, "byteOffset": off, "byteLength": len(m["img"])})
            images.append({"bufferView": len(views)-1, "mimeType": m.get("mime", "image/jpeg")})
            textures.append({"source": len(images)-1, "sampler": 0})
            pbr["baseColorTexture"] = {"index": len(textures)-1}
        mm = {"name": m["name"], "pbrMetallicRoughness": pbr, "doubleSided": m.get("double", False)}
        if m.get("blend"): mm["alphaMode"] = "BLEND"
        mats.append(mm)
    gmeshes, nodes = [], []
    for me in meshes:
        attrs = {"POSITION": add(me["pos"].astype(np.float32), 34962, 5126, "VEC3", True)}
        if me.get("nrm") is not None: attrs["NORMAL"] = add(me["nrm"].astype(np.float32), 34962, 5126, "VEC3")
        if me.get("uv") is not None: attrs["TEXCOORD_0"] = add(me["uv"].astype(np.float32), 34962, 5126, "VEC2")
        prim = {"attributes": attrs, "indices": add(me["idx"].astype(np.uint32).reshape(-1), 34963, 5125, "SCALAR"), "material": me["mat"]}
        gmeshes.append({"name": me["name"], "primitives": [prim]})
        nodes.append({"name": me.get("node_name", me["name"]), "mesh": len(gmeshes)-1})
    scene_nodes = list(range(len(nodes)))
    if nodes_groups:  # {groupName: [meshIndices]}
        scene_nodes = []
        for g, idxs in nodes_groups.items():
            nodes.append({"name": g, "children": idxs}); scene_nodes.append(len(nodes)-1)
    gl = {"asset": {"version": "2.0", "generator": "porto-palmeira tools"}, "scene": 0, "scenes": [{"nodes": scene_nodes}], "nodes": nodes,
          "meshes": gmeshes, "materials": mats, "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(bin_)}]}
    if images: gl["images"] = images; gl["textures"] = textures; gl["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    js = json.dumps(gl, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    while len(bin_) % 4: bin_.append(0)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_)
    open(path, 'wb').write(out)
