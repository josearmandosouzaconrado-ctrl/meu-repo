"""Blender (bpy) 3D -> pixel-art pipeline for props and icons.

Run:  python3 tools/blender/render_props.py <out_dir> [blend_dir]

Each prop is modelled procedurally, rendered with Cycles at its final pixel
resolution in two passes (flat material-id pass + diffuse light pass), then
toon-quantised to the game palette and outlined in Python.  The .blend scenes
are saved too, so they can be opened and tweaked in Blender.
"""
from __future__ import annotations

import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
BLEND_DIR = sys.argv[2] if len(sys.argv) > 2 else None
TMP = os.path.join(OUT, "_tmp")
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)
if BLEND_DIR:
    os.makedirs(BLEND_DIR, exist_ok=True)


def hexc(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# palette ramps: dark -> highlight (4 tones) + outline
RAMPS = {
    "red": ["6e1a1a", "a82a26", "d8473a", "f2836a"],
    "redlit": ["c23a2e", "e8603e", "f8a060", "ffe0a0"],
    "white": ["a89f94", "d6cfc4", "f1ece4", "ffffff"],
    "black": ["141018", "221c26", "302836", "463c4e"],
    "gold": ["8e5f16", "c48a26", "eab246", "fde39a"],
    "broth": ["9a5a1e", "c98a36", "e6b45a", "f8dc94"],
    "noodle": ["c89a3a", "e8c25e", "f6dc86", "fff2c0"],
    "egg": ["c8b8a0", "e8ddcc", "f8f2e8", "ffffff"],
    "yolk": ["c26a16", "e8901e", "f6b03a", "fcd070"],
    "pork": ["8a4a3a", "b86e58", "d89a80", "f0c2a8"],
    "nori": ["0e1a14", "18281e", "243a2a", "34503a"],
    "onion": ["2e6a2a", "4a9a3a", "72c250", "a8e080"],
    "pink": ["c0507a", "e0789a", "f4a8c0", "ffd8e6"],
    "wood": ["4a2c18", "6e4426", "966238", "bc8a52"],
    "lwood": ["7a5430", "a07040", "c89458", "e8b878"],
    "stone": ["4a4a54", "6c6c78", "90909c", "b8b8c2"],
    "moss": ["2e4a2a", "426a36", "5a8a44", "7aa85a"],
    "fire": ["f08a2a", "f8b040", "fcd870", "fff6d0"],
    "rope": ["8a6a2a", "b08a3e", "d4ae5a", "eed08a"],
    "steel": ["3a4050", "687088", "9aa4b8", "dce4f0"],
    "paper": ["c8b890", "e2d4b0", "f2e8cc", "fffaf0"],
    "skin": ["b8724a", "d78b64", "fad2a9", "ffebc6"],
    "purple": ["3a2050", "583577", "7b54a3", "a47cd0"],
}
OUTLINE = hexc("1d1418")

# material registry: name -> (ramp, emissive)
MATS = {}


def new_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    try:
        sc.cycles.filter_width = 0.01
    except Exception:
        pass
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    w = bpy.data.worlds.new("World")
    sc.world = w
    return sc


def material(name, ramp, emissive=False):
    m = bpy.data.materials.new(name)
    m["ramp"] = ramp
    m["emissive"] = emissive
    try:
        m.use_nodes = True
    except Exception:
        pass
    MATS[name] = (ramp, emissive, len(MATS))
    rgb = [c / 255 for c in hexc(RAMPS[ramp][2])]
    m.diffuse_color = (*rgb, 1)
    return m


def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


ID_COLORS = [
    (1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (1, 0, 1), (0, 1, 1), (1, 1, 1),
    (0.5, 0, 0), (0, 0.5, 0), (0, 0, 0.5), (0.5, 0.5, 0), (0.5, 0, 0.5), (0, 0.5, 0.5), (0.25, 0.25, 0.25),
    (1, 0.5, 0), (0.5, 1, 0), (0, 0.5, 1), (1, 0, 0.5),
]


def srgb(c):
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1 / 2.4)) - 0.055


def set_pass(kind):
    for m in bpy.data.materials:
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        ramp, emissive, idx = MATS[m.name]
        if kind == "id":
            e = nt.nodes.new("ShaderNodeEmission")
            c = ID_COLORS[idx]
            e.inputs["Color"].default_value = (*c, 1)
            e.inputs["Strength"].default_value = 1.0
            nt.links.new(e.outputs[0], out.inputs["Surface"])
        else:
            if emissive:
                e = nt.nodes.new("ShaderNodeEmission")
                e.inputs["Color"].default_value = (1, 1, 1, 1)
                e.inputs["Strength"].default_value = 1.0
                nt.links.new(e.outputs[0], out.inputs["Surface"])
            else:
                d = nt.nodes.new("ShaderNodeBsdfDiffuse")
                d.inputs["Color"].default_value = (0.8, 0.8, 0.8, 1)
                nt.links.new(d.outputs[0], out.inputs["Surface"])
    w = bpy.context.scene.world
    w.use_nodes = True if hasattr(w, "use_nodes") else None
    nt = w.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    o = nt.nodes.new("ShaderNodeOutputWorld")
    bg.inputs["Strength"].default_value = 0.0 if kind == "id" else 0.35
    bg.inputs["Color"].default_value = (0.75, 0.8, 1.0, 1)
    nt.links.new(bg.outputs[0], o.inputs[0])
    for ob in bpy.data.objects:
        if ob.type == "LIGHT":
            ob.data.energy = 0.0 if kind == "id" else ob["energy"]


def add_sun(rot=(math.radians(50), math.radians(-25), math.radians(-35)), energy=4.0):
    ld = bpy.data.lights.new("Sun", type="SUN")
    ld.energy = energy
    ld.angle = math.radians(2)
    ob = bpy.data.objects.new("Sun", ld)
    ob["energy"] = energy
    ob.rotation_euler = rot
    bpy.context.scene.collection.objects.link(ob)
    return ob


def add_camera(target=(0, 0, 0.5), elev_deg=32, azim_deg=0, scale=3.0, dist=20):
    cd = bpy.data.cameras.new("Cam")
    cd.type = "ORTHO"
    cd.ortho_scale = scale
    ob = bpy.data.objects.new("Cam", cd)
    bpy.context.scene.collection.objects.link(ob)
    el = math.radians(elev_deg)
    az = math.radians(azim_deg)
    tx, ty, tz = target
    ob.location = (tx + dist * math.sin(az) * math.cos(el), ty - dist * math.cos(az) * math.cos(el), tz + dist * math.sin(el))
    direction = Vector(target) - ob.location
    ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = ob
    return ob


def render(name, w, h):
    sc = bpy.context.scene
    sc.render.resolution_x = w
    sc.render.resolution_y = h
    sc.render.resolution_percentage = 100
    paths = {}
    for kind in ("id", "light"):
        set_pass(kind)
        sc.cycles.samples = 16 if kind == "id" else 32
        p = os.path.join(TMP, f"{name}_{kind}.png")
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        paths[kind] = p
    if BLEND_DIR:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, f"{name}.blend"))
    return post(name, paths["id"], paths["light"])


def post(name, id_path, light_path, bands=(0.28, 0.5, 0.74)):
    ida = np.array(Image.open(id_path).convert("RGBA")).astype(np.float32)
    la = np.array(Image.open(light_path).convert("RGBA")).astype(np.float32)
    h, w = ida.shape[:2]
    alpha = ida[:, :, 3] > 128
    by_idx = {v[2]: (k, v[0], v[1]) for k, v in MATS.items()}
    keys = sorted(by_idx)
    refs = np.array([[srgb(c) * 255 for c in ID_COLORS[i]] for i in keys])
    out = np.zeros((h, w, 4), np.uint8)
    lum = (0.3 * la[:, :, 0] + 0.59 * la[:, :, 1] + 0.11 * la[:, :, 2]) / 255.0
    for y in range(h):
        for x in range(w):
            if not alpha[y, x]:
                continue
            px = ida[y, x, :3]
            d = ((refs - px) ** 2).sum(axis=1)
            i = keys[int(np.argmin(d))]
            mname, ramp, emissive = by_idx[i]
            r = RAMPS[ramp]
            if emissive:
                band = 3 if lum[y, x] > 0.6 else 2
            else:
                v = lum[y, x]
                band = 0 if v < bands[0] else 1 if v < bands[1] else 2 if v < bands[2] else 3
            out[y, x, :3] = hexc(r[band])
            out[y, x, 3] = 255
    # outline: transparent pixels next to opaque ones
    a = out[:, :, 3] > 0
    g = np.zeros_like(a)
    g[1:, :] |= a[:-1, :]
    g[:-1, :] |= a[1:, :]
    g[:, 1:] |= a[:, :-1]
    g[:, :-1] |= a[:, 1:]
    edge = g & ~a
    out[edge, :3] = OUTLINE
    out[edge, 3] = 255
    # inner material boundaries: darken pixel where id changes to a darker ramp below/right
    im = Image.fromarray(out, "RGBA")
    p = os.path.join(OUT, f"{name}.png")
    im.save(p)
    return p


# ----------------------------------------------------------------- helpers
def obj_from_bm(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def cylinder(name, r, depth, loc, segs=24, mat=None, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    ob = obj_from_bm(name, bm)
    ob.location = loc
    if mat:
        assign(ob, mat)
    return ob


def sphere(name, r, loc, scale=(1, 1, 1), mat=None, segs=24, rings=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    ob = obj_from_bm(name, bm)
    ob.location = loc
    ob.scale = scale
    if mat:
        assign(ob, mat)
    return ob


def box(name, size, loc, mat=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    ob = obj_from_bm(name, bm)
    ob.scale = size
    ob.location = loc
    ob.rotation_euler = rot
    if mat:
        assign(ob, mat)
    return ob


def torus(name, R, r, loc, mat=None, segs=32, csegs=8, scale=(1, 1, 1)):
    bm = bmesh.new()
    verts = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        ring = []
        for j in range(csegs):
            b = 2 * math.pi * j / csegs
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            z = r * math.sin(b)
            ring.append(bm.verts.new((x, y, z)))
        verts.append(ring)
    for i in range(segs):
        for j in range(csegs):
            a = verts[i][j]
            b = verts[(i + 1) % segs][j]
            c = verts[(i + 1) % segs][(j + 1) % csegs]
            d = verts[i][(j + 1) % csegs]
            bm.faces.new((a, b, c, d))
    ob = obj_from_bm(name, bm)
    ob.location = loc
    ob.scale = scale
    if mat:
        assign(ob, mat)
    return ob


def lathe(name, profile, loc, mat=None, segs=32):
    """profile: list of (radius, z) from bottom to top; open surface revolved around Z."""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        ring = [bm.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)]
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(segs):
            a, b = rings[k][i], rings[k][(i + 1) % segs]
            c, d = rings[k + 1][(i + 1) % segs], rings[k + 1][i]
            bm.faces.new((a, b, c, d))
    if profile[0][0] > 0:
        bm.faces.new(list(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bm(name, bm)
    ob.location = loc
    if mat:
        assign(ob, mat)
    return ob


# ----------------------------------------------------------------- models
def ramen_bowl(name="ramen_bowl_sign", w=72, h=60, icon=False):
    new_scene()
    red = material("bowl", "red")
    inner = material("inner", "black")
    white = material("band", "white")
    broth = material("broth", "broth")
    nood = material("noodle", "noodle")
    egg = material("egg", "egg")
    yolk = material("yolk", "yolk")
    pork = material("pork", "pork")
    nori = material("nori", "nori")
    onion = material("onion", "onion")
    pink = material("naruto", "pink")
    wood = material("chop", "lwood")
    # outer bowl (lathe) + inner dark wall
    prof = [(0.45, 0.0), (0.55, 0.02), (0.8, 0.2), (0.98, 0.45), (1.08, 0.72), (1.12, 0.8)]
    lathe("bowl_out", prof, (0, 0, 0), red)
    lathe("bowl_in", [(0.5, 0.06), (0.75, 0.25), (0.93, 0.48), (1.03, 0.74), (1.06, 0.79)], (0, 0, 0.01), inner)
    torus("rim", 1.09, 0.035, (0, 0, 0.8), white)
    torus("band", 0.99, 0.05, (0, 0, 0.47), white, scale=(1, 1, 0.6))
    cylinder("broth", 1.0, 0.02, (0, 0, 0.66), 40, broth)
    # noodles: wavy arcs
    for k in range(7):
        a0 = k * 0.9
        for s in range(6):
            a = a0 + s * 0.35
            r = 0.35 + 0.08 * math.sin(s * 1.7 + k)
            cylinder(f"n{k}_{s}", 0.035, 0.32, (r * math.cos(a), r * math.sin(a), 0.69), 8, nood).rotation_euler = (math.pi / 2, 0, a + 0.4)
    # egg halves
    for i, (x, y) in enumerate([(-0.35, -0.35), (0.05, -0.55)]):
        e = sphere(f"egg{i}", 0.22, (x, y, 0.7), (1, 0.8, 0.45), egg)
        cylinder(f"yolk{i}", 0.11, 0.02, (x, y - 0.02, 0.8), 16, yolk).rotation_euler = (0.25, 0, 0)
    # chashu
    for i, (x, y) in enumerate([(0.45, -0.25), (0.5, 0.15)]):
        cylinder(f"pork{i}", 0.26, 0.05, (x, y, 0.72), 20, pork).rotation_euler = (0.2, -0.3, 0)
    # naruto fishcake
    cylinder("fishcake", 0.16, 0.04, (-0.45, 0.2, 0.73), 16, white)
    torus("swirl", 0.08, 0.02, (-0.45, 0.2, 0.755), pink, scale=(1, 1, 0.3))
    # nori sheets standing at the back
    box("nori1", (0.5, 0.03, 0.55), (-0.2, 0.75, 0.95), nori, (0.25, 0, 0.1))
    box("nori2", (0.45, 0.03, 0.5), (0.25, 0.72, 0.9), nori, (0.25, 0, -0.15))
    # green onion
    for i in range(10):
        a = i * 2.3
        cylinder(f"on{i}", 0.04, 0.03, (0.15 * math.cos(a) - 0.05, 0.15 * math.sin(a), 0.72), 8, onion)
    # chopsticks
    box("chop1", (1.9, 0.045, 0.045), (0.1, 0.05, 0.86), wood, (0, 0.18, 0.5))
    box("chop2", (1.9, 0.045, 0.045), (0.12, -0.05, 0.86), wood, (0, 0.2, 0.42))
    add_sun()
    add_camera(target=(0, 0, 0.45), elev_deg=34 if not icon else 40, scale=2.75 if not icon else 2.6)
    return render(name, w, h)


def stone_lantern(name="toro", w=26, h=44, lit=False):
    new_scene()
    stone = material("stone", "stone")
    moss = material("moss", "moss")
    fire = material("fire", "fire", emissive=lit)
    dark = material("dark", "black")
    cylinder("base", 0.55, 0.18, (0, 0, 0.09), 6, stone)
    cylinder("base2", 0.42, 0.12, (0, 0, 0.24), 6, stone)
    cylinder("pillar", 0.18, 0.95, (0, 0, 0.77), 12, stone)
    cylinder("ring", 0.24, 0.08, (0, 0, 0.75), 12, stone)
    cylinder("deck", 0.5, 0.14, (0, 0, 1.3), 6, stone)
    box("box", (0.62, 0.62, 0.5), (0, 0, 1.62), stone)
    box("win", (0.36, 0.66, 0.3), (0, 0, 1.64), fire if lit else dark)
    box("win2", (0.66, 0.36, 0.3), (0, 0, 1.64), fire if lit else dark)
    cylinder("roof", 0.8, 0.28, (0, 0, 2.02), 6, stone, r2=0.18)
    cylinder("roofb", 0.82, 0.06, (0, 0, 1.88), 6, moss)
    sphere("jewel", 0.16, (0, 0, 2.28), (1, 1, 1.3), stone, 12, 8)
    add_sun()
    add_camera(target=(0, 0, 1.15), elev_deg=28, scale=2.75)
    return render(name, w, h)


def barrel(name="taru", w=20, h=24):
    new_scene()
    wood = material("wood", "lwood")
    rope = material("rope", "rope")
    paper = material("paper", "paper")
    redm = material("red", "red")
    lathe("body", [(0.5, 0), (0.56, 0.2), (0.6, 0.45), (0.56, 0.75), (0.5, 0.95)], (0, 0, 0), wood)
    cylinder("lid", 0.5, 0.02, (0, 0, 0.95), 24, wood)
    for z in (0.12, 0.83):
        torus(f"rope{z}", 0.555, 0.035, (0, 0, z), rope)
    box("label", (0.5, 0.05, 0.42), (0, -0.58, 0.47), paper)
    box("mark", (0.2, 0.06, 0.2), (0, -0.6, 0.5), redm)
    add_sun()
    add_camera(target=(0, 0, 0.45), elev_deg=30, scale=1.55)
    return render(name, w, h)


def taiko(name="taiko", w=40, h=40):
    new_scene()
    wood = material("wood", "wood")
    skin = material("skin", "paper")
    redm = material("red", "red")
    gold = material("gold", "gold")
    body = lathe("drum", [(0.62, -0.42), (0.72, -0.2), (0.75, 0), (0.72, 0.2), (0.62, 0.42)], (0, 0, 1.0), redm)
    body.rotation_euler = (math.pi / 2, 0, 0)
    for s in (-1, 1):
        c = cylinder(f"head{s}", 0.62, 0.02, (0, s * 0.43, 1.0), 32, skin)
        c.rotation_euler = (math.pi / 2, 0, 0)
        t = torus(f"tacks{s}", 0.62, 0.03, (0, s * 0.43, 1.0), gold)
        t.rotation_euler = (math.pi / 2, 0, 0)
    # stand
    for x in (-0.55, 0.55):
        box(f"leg{x}", (0.1, 0.1, 0.9), (x, 0, 0.45), wood)
    box("bar", (1.3, 0.1, 0.1), (0, 0, 0.35), wood)
    # tomoe-ish mark
    c = cylinder("mark", 0.25, 0.03, (0, -0.45, 1.0), 16, gold)
    c.rotation_euler = (math.pi / 2, 0, 0)
    add_sun()
    add_camera(target=(0, 0, 0.75), elev_deg=26, azim_deg=-35, scale=2.4)
    return render(name, w, h)


def festival_lantern(name="big_lantern", w=28, h=36, lit=True):
    new_scene()
    paper = material("paper", "redlit" if lit else "red", emissive=False)
    cap = material("cap", "black")
    gold = material("gold", "gold")
    sphere("body", 0.6, (0, 0, 0.75), (1, 1, 1.25), paper, 24, 16)
    for z in (0.3, 0.5, 0.75, 1.0, 1.2):
        rr = 0.6 * math.sqrt(max(0.0, 1 - ((z - 0.75) / 0.75) ** 2))
        torus(f"rib{z}", rr + 0.01, 0.015, (0, 0, z), cap)
    cylinder("top", 0.32, 0.14, (0, 0, 1.47), 20, cap)
    cylinder("bot", 0.32, 0.14, (0, 0, 0.03), 20, cap)
    torus("ring", 0.1, 0.03, (0, 0, 1.6), gold)
    add_sun()
    add_camera(target=(0, 0, 0.8), elev_deg=18, scale=1.9)
    return render(name, w, h)


def shuriken(name="icon_shuriken", w=16, h=16):
    new_scene()
    steel = material("steel", "steel")
    dark = material("dark", "black")
    bm = bmesh.new()
    pts = []
    for i in range(8):
        a = math.pi / 4 * i
        r = 1.0 if i % 2 == 0 else 0.28
        pts.append(bm.verts.new((r * math.cos(a), r * math.sin(a), 0)))
    f = bm.faces.new(pts)
    bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in bm.verts:
        if abs(v.co.z) < 1e-6 and v not in pts:
            pass
    bm.verts.ensure_lookup_table()
    for v in bm.verts[8:]:
        v.co.z = 0.08
    ob = obj_from_bm("star", bm)
    assign(ob, steel)
    cylinder("hole", 0.14, 0.12, (0, 0, 0.04), 12, dark)
    ob.rotation_euler = (0, 0, math.radians(10))
    add_sun()
    add_camera(target=(0, 0, 0), elev_deg=62, scale=2.3)
    return render(name, w, h)


def scroll(name="icon_scroll", w=16, h=16):
    new_scene()
    paper = material("paper", "paper")
    wood = material("wood", "wood")
    redm = material("red", "red")
    c = cylinder("roll", 0.32, 1.5, (0, 0, 0), 20, paper)
    c.rotation_euler = (0, math.pi / 2, 0)
    for x in (-0.8, 0.8):
        k = cylinder(f"knob{x}", 0.2, 0.15, (x, 0, 0), 12, wood)
        k.rotation_euler = (0, math.pi / 2, 0)
    t = cylinder("tie", 0.335, 0.18, (0.0, 0, 0), 20, redm)
    t.rotation_euler = (0, math.pi / 2, 0)
    ob = bpy.data.objects
    for o in list(ob):
        if o.type == "MESH":
            o.rotation_euler.z += math.radians(-30)
    add_sun()
    add_camera(target=(0, 0, 0), elev_deg=40, scale=2.0)
    return render(name, w, h)


def kunai(name="icon_kunai", w=16, h=16):
    new_scene()
    steel = material("steel", "steel")
    wrap = material("wrap", "white")
    dark = material("dark", "black")
    bm = bmesh.new()
    prof = [(0, 1.1), (0.22, 0.45), (0.12, 0.25), (0, 0.25)]
    v = [bm.verts.new((x, 0, z)) for x, z in [(0, 1.1), (0.24, 0.42), (0.1, 0.25), (-0.1, 0.25), (-0.24, 0.42)]]
    f = bm.faces.new(v)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    for vv in bm.verts[5:]:
        vv.co.y = 0.06
    bmesh.ops.translate(bm, verts=bm.verts[:], vec=(0, -0.03, 0))
    blade = obj_from_bm("blade", bm)
    assign(blade, steel)
    cylinder("grip", 0.07, 0.55, (0, 0, -0.02), 10, wrap)
    torus("ring", 0.12, 0.035, (0, 0, -0.38), dark).rotation_euler = (math.pi / 2, 0, 0)
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            o.rotation_euler.y += math.radians(-45)
            o.location = Vector(o.location)
    add_sun()
    add_camera(target=(0.1, 0, 0.3), elev_deg=10, scale=1.9)
    return render(name, w, h)


def yagura_lantern_post(name="lamp_post", w=20, h=52):
    new_scene()
    wood = material("wood", "wood")
    paper = material("paper", "redlit", emissive=False)
    cap = material("cap", "black")
    box("post", (0.12, 0.12, 2.4), (0, 0, 1.2), wood)
    box("arm", (0.7, 0.1, 0.1), (0.25, 0, 2.3), wood)
    sphere("lan", 0.24, (0.5, 0, 1.85), (1, 1, 1.35), paper, 16, 10)
    cylinder("lt", 0.13, 0.08, (0.5, 0, 2.18), 12, cap)
    cylinder("lb", 0.13, 0.08, (0.5, 0, 1.52), 12, cap)
    box("base", (0.4, 0.4, 0.12), (0, 0, 0.06), wood)
    add_sun()
    add_camera(target=(0.15, 0, 1.2), elev_deg=22, scale=2.9)
    return render(name, w, h)


if __name__ == "__main__":
    print(ramen_bowl())
    print(ramen_bowl("icon_ramen", 16, 16, icon=True))
    print(stone_lantern("toro_off", lit=False))
    print(stone_lantern("toro_on", lit=True))
    print(barrel())
    print(taiko())
    print(festival_lantern("big_lantern_on", lit=True))
    print(festival_lantern("big_lantern_off", lit=False))
    print(shuriken())
    print(scroll())
    print(kunai())
    print(yagura_lantern_post())
