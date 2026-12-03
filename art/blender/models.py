"""Modelos 3D low-poly das unidades e construções, gerados por código no Blender.

Convenções (iguais para modelos feitos à mão em art/models/<id>.glb ou .blend):
  - unidades olham para +X (frente) com +Z para cima; a origem é o centro de rotação;
  - construções ocupam o quadrado [-1, 1] x [-1, 1] no chão (Z = 0);
  - partes pintadas com a cor da nação usam o material chamado "team".
"""

import math
import random

import bmesh
import bpy

R = math.radians

# Cores em sRGB (convertidas para linear ao criar os materiais).
PALETTE = {
    "team": "d9d9d9",
    "metal": "3a3f45",
    "dark": "1b1d21",
    "steel": "7c838b",
    "light": "b9bec4",
    "white": "eceae4",
    "glass": "6fb7ff",
    "red": "d83a2b",
    "yellow": "f0b92a",
    "concrete": "a29f96",
    "asphalt": "3b3d40",
    "brown": "7a5a3a",
    "olive": "6b7046",
    "green": "4f8a3a",
    "water": "2f6f9e",
    "rust": "9a4a2a",
    "orange": "e57b26",
    "dirt": "8c7a58",
}

MATS = {}


def _lin(hex_color):
    c = [int(hex_color[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c) + (1.0,)


def make_materials():
    """Cada material tem um "Mix" entre a cor normal e um Holdout (recorte),
    para renderizar separadamente a camada base e a camada da cor da nação."""
    for name, hex_color in PALETTE.items():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = _lin(hex_color)
        bsdf.inputs["Roughness"].default_value = 0.2 if name == "glass" else 0.75
        bsdf.inputs["Metallic"].default_value = 0.0
        if name == "glass":
            bsdf.inputs["Emission Color"].default_value = _lin("2a5f9e")
            bsdf.inputs["Emission Strength"].default_value = 0.6
        hold = nt.nodes.new("ShaderNodeHoldout")
        mix = nt.nodes.new("ShaderNodeMixShader")
        out = nt.nodes["Material Output"]
        nt.links.new(bsdf.outputs["BSDF"], mix.inputs[1])
        nt.links.new(hold.outputs["Holdout"], mix.inputs[2])
        nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
        m["mix"] = mix.name
        MATS[name] = m


def set_pass(kind):
    """kind = "base" (tudo menos a cor da nação) ou "team" (só a cor da nação)."""
    for name, m in MATS.items():
        mix = m.node_tree.nodes[m["mix"]]
        is_team = name.lower().startswith("team")
        if kind == "base":
            mix.inputs[0].default_value = 1.0 if is_team else 0.0
        else:
            mix.inputs[0].default_value = 0.0 if is_team else 1.0


# ---------------------------------------------------------------- Primitivas

def _finish(o, mat, bevel=0.0, smooth=False):
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0.0:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 1
        mod.limit_method = "ANGLE"
    o.data.materials.append(MATS[mat])
    if smooth:
        bpy.ops.object.shade_smooth()
    return o


def box(size, loc, mat, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    return _finish(o, mat, bevel)


def cyl(r, depth, loc, mat, rot=(0, 0, 0), verts=16, scale=(1, 1, 1), bevel=0.0, smooth=False):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    return _finish(o, mat, bevel, smooth)


def cone(r1, r2, depth, loc, mat, rot=(0, 0, 0), verts=16, smooth=False):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, mat, 0.0, smooth)


def sphere(r, loc, mat, scale=(1, 1, 1), rot=(0, 0, 0), segs=14, rings=8, smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=r, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    return _finish(o, mat, 0.0, smooth)


def torus(major, minor, loc, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=loc,
                                     major_segments=24, minor_segments=6)
    return _finish(bpy.context.active_object, mat, 0.0, True)


def prism(points, z0, z1, mat, bevel=0.0):
    """Extruda um contorno 2D (vista de cima) entre as alturas z0 e z1."""
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, z0)) for x, y in points]
    face = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, z1 - z0), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("prism")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("prism", me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(MATS[mat])
    if bevel > 0.0:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 1
        mod.limit_method = "ANGLE"
    return o


def mirror(half):
    """Contorno simétrico em Y a partir da metade +Y (do nariz à cauda)."""
    return half + [(x, -y) for x, y in reversed(half)]


def scale_pts(points, k):
    return [(x * k, y * k) for x, y in points]


# ---------------------------------------------------------------- Peças

def tracks(length, width, gap, height=0.2):
    for s in (1, -1):
        box((length, width, height), (0, s * gap, height * 0.5), "dark", bevel=0.03)
        n = int(length / 0.11)
        for i in range(n):
            x = -length * 0.5 + 0.06 + i * (length - 0.12) / max(n - 1, 1)
            box((0.045, width * 0.95, 0.02), (x, s * gap, height + 0.005), "metal")


def missile_tube(x, y, z, length, pitch, r=0.045, color="white"):
    cyl(r, length, (x, y, z), color, rot=(0, R(90) - pitch, 0), verts=10)
    dx = math.cos(pitch) * length * 0.5
    dz = math.sin(pitch) * length * 0.5
    cone(r, 0, r * 2.5, (x + dx + 0.03, y, z + dz + 0.012), "red", rot=(0, R(90) - pitch, 0), verts=10)


def small_jet(x, y, z, k, mat="light", heading=0.0):
    pts = [(0.3, 0), (0.05, 0.05), (-0.05, 0.28), (-0.12, 0.28), (-0.1, 0.05), (-0.25, 0.05),
           (-0.3, 0.14), (-0.33, 0.14), (-0.33, 0)]
    pts = mirror(pts[:-1] + [(-0.33, 0.0)])[:-1]
    c, s = math.cos(heading), math.sin(heading)
    pts = [((px * c - py * s) * k + x, (px * s + py * c) * k + y) for px, py in pts]
    prism(pts, z, z + 0.03 * k * 3, mat)


# ---------------------------------------------------------------- Unidades

def m_infantry():
    for (x, y) in [(0.26, 0.0), (-0.12, 0.27), (-0.12, -0.27)]:
        sphere(0.16, (x, y, 0.28), "team", scale=(0.62, 1.25, 0.55))       # ombros (farda)
        box((0.1, 0.17, 0.08), (x - 0.12, y, 0.33), "dark", bevel=0.02)    # mochila
        sphere(0.095, (x + 0.01, y, 0.42), "team", scale=(1.05, 1, 0.75))  # capacete
        box((0.03, 0.16, 0.02), (x + 0.01, y, 0.5), "dark")                # faixa do capacete
        box((0.36, 0.04, 0.04), (x + 0.16, y - 0.1, 0.37), "dark")          # fuzil
        sphere(0.045, (x + 0.12, y + 0.12, 0.33), "team")                   # braço


def m_tank():
    tracks(1.05, 0.2, 0.33)
    hull = [(0.52, 0.22), (0.44, 0.27), (-0.5, 0.27)]
    prism(mirror(hull), 0.1, 0.3, "team", bevel=0.025)
    for i in range(4):
        box((0.035, 0.3, 0.012), (-0.3 - i * 0.05, 0, 0.305), "dark")
    turret = [(0.22, 0.13), (0.1, 0.2), (-0.2, 0.2), (-0.27, 0.12)]
    t = prism(mirror(turret), 0.3, 0.45, "team", bevel=0.025)
    t.location.x = -0.02
    box((0.08, 0.13, 0.09), (0.23, 0, 0.375), "team", bevel=0.015)
    cyl(0.032, 0.6, (0.55, 0, 0.375), "metal", rot=(0, R(90), 0), verts=10)
    cyl(0.048, 0.07, (0.84, 0, 0.375), "dark", rot=(0, R(90), 0), verts=10)
    cyl(0.06, 0.035, (-0.1, 0.08, 0.465), "metal", verts=10)
    box((0.07, 0.32, 0.06), (-0.31, 0, 0.36), "brown", bevel=0.015)


def m_artillery():
    box((1.0, 0.42, 0.1), (0, 0, 0.18), "dark")
    for x in (0.3, -0.05, -0.35):
        for s in (1, -1):
            cyl(0.11, 0.09, (x, s * 0.24, 0.11), "dark", rot=(R(90), 0, 0), verts=12)
    box((0.26, 0.44, 0.24), (0.38, 0, 0.34), "team", bevel=0.03)
    box((0.03, 0.36, 0.08), (0.515, 0, 0.4), "glass")
    pod = box((0.62, 0.42, 0.16), (-0.16, 0, 0.42), "team", rot=(0, R(-12), 0), bevel=0.02)
    for i in range(5):
        box((0.02, 0.4, 0.012), (-0.4 + i * 0.12, 0, 0.47 + i * 0.024), "metal", rot=(0, R(-12), 0))
    for j in range(4):
        for k in range(2):
            cyl(0.035, 0.02, (0.16, -0.15 + j * 0.1, 0.42 + k * 0.08), "dark", rot=(0, R(78), 0), verts=8)


def m_aa_battery():
    tracks(0.95, 0.17, 0.28, 0.18)
    prism(mirror([(0.47, 0.2), (0.4, 0.24), (-0.47, 0.24)]), 0.1, 0.26, "team", bevel=0.02)
    cyl(0.2, 0.08, (-0.05, 0, 0.3), "team", verts=10, bevel=0.01)
    box((0.1, 0.42, 0.1), (-0.05, 0, 0.36), "metal")
    for y in (-0.19, -0.1, 0.1, 0.19):
        missile_tube(0.0, y, 0.43, 0.5, R(22), 0.042)
    cyl(0.15, 0.025, (-0.38, 0, 0.42), "light", rot=(0, R(-60), 0), verts=16)
    cyl(0.02, 0.16, (-0.35, 0, 0.32), "metal", verts=6)


def m_drone_recon():
    cyl(0.065, 0.72, (0, 0, 0.1), "light", rot=(0, R(90), 0), verts=12, smooth=True)
    sphere(0.065, (0.36, 0, 0.1), "light", scale=(1.6, 1, 1))
    sphere(0.035, (0.36, 0, 0.05), "dark")
    prism(mirror([(0.08, 0.04), (0.05, 0.62), (-0.04, 0.62), (-0.07, 0.04)]), 0.1, 0.125, "team", bevel=0.008)
    prism(mirror([(-0.28, 0.03), (-0.34, 0.22), (-0.39, 0.22), (-0.38, 0.03)]), 0.11, 0.125, "team")
    box((0.04, 0.012, 0.12), (-0.36, 0, 0.17), "light")
    cyl(0.13, 0.008, (-0.4, 0, 0.1), "dark", rot=(0, R(90), 0), verts=16)


def m_drone_kamikaze():
    box((0.7, 0.05, 0.035), (0, 0, 0.1), "dark", rot=(0, 0, R(45)))
    box((0.7, 0.05, 0.035), (0, 0, 0.1), "dark", rot=(0, 0, R(-45)))
    for x in (0.25, -0.25):
        for y in (0.25, -0.25):
            cyl(0.05, 0.06, (x, y, 0.13), "metal", verts=10)
            box((0.26, 0.03, 0.008), (x, y, 0.17), "steel", rot=(0, 0, R(30)))
            box((0.26, 0.03, 0.008), (x, y, 0.17), "steel", rot=(0, 0, R(-60)))
    box((0.32, 0.22, 0.1), (0, 0, 0.15), "team", bevel=0.025)
    box((0.1, 0.14, 0.03), (-0.06, 0, 0.215), "dark")
    box((0.1, 0.02, 0.031), (-0.06, 0, 0.216), "yellow")
    cyl(0.06, 0.2, (0.23, 0, 0.12), "olive", rot=(0, R(90), 0), verts=10)
    cone(0.06, 0.0, 0.12, (0.39, 0, 0.12), "red", rot=(0, R(90), 0), verts=10)


def m_fighter():
    cyl(0.085, 1.15, (-0.07, 0, 0.06), "team", rot=(0, R(90), 0), verts=12, scale=(1, 1.15, 1))
    cone(0.085, 0.0, 0.34, (0.67, 0, 0.06), "team", rot=(0, R(90), 0), verts=12)
    cone(0.03, 0.0, 0.08, (0.85, 0, 0.06), "light", rot=(0, R(90), 0), verts=8)
    prism(mirror([(0.22, 0.07), (-0.24, 0.56), (-0.37, 0.56), (-0.36, 0.07)]), 0.03, 0.06, "team", bevel=0.01)
    prism(mirror([(0.4, 0.07), (0.22, 0.14), (0.22, 0.07)]), 0.04, 0.06, "team")
    prism(mirror([(-0.44, 0.07), (-0.6, 0.27), (-0.67, 0.27), (-0.65, 0.07)]), 0.04, 0.06, "team")
    for s in (1, -1):
        box((0.22, 0.02, 0.17), (-0.52, s * 0.1, 0.17), "team", rot=(R(s * 15), 0, 0), bevel=0.01)
        cyl(0.055, 0.08, (-0.66, s * 0.05, 0.05), "dark", rot=(0, R(90), 0), verts=10)
        cyl(0.018, 0.3, (-0.24, s * 0.59, 0.03), "white", rot=(0, R(90), 0), verts=8)
        cyl(0.016, 0.22, (-0.08, s * 0.33, 0.0), "white", rot=(0, R(90), 0), verts=8)
    sphere(0.075, (0.33, 0, 0.12), "glass", scale=(2.3, 0.8, 0.75))


def m_bomber():
    cyl(0.1, 1.55, (-0.1, 0, 0.08), "team", rot=(0, R(90), 0), verts=14, smooth=True)
    sphere(0.1, (0.67, 0, 0.08), "team", scale=(2.2, 1, 1))
    sphere(0.05, (0.78, 0, 0.13), "glass", scale=(1.8, 1.2, 0.7))
    prism(mirror([(0.22, 0.09), (-0.32, 0.98), (-0.46, 0.98), (-0.28, 0.09)]), 0.05, 0.09, "team", bevel=0.012)
    prism(mirror([(-0.66, 0.07), (-0.8, 0.36), (-0.88, 0.36), (-0.86, 0.07)]), 0.08, 0.1, "team")
    box((0.24, 0.025, 0.24), (-0.8, 0, 0.21), "team", bevel=0.01)
    for s in (1, -1):
        for t in (0.35, 0.63):
            x = 0.22 - t * 0.6 + 0.03
            cyl(0.055, 0.28, (x, s * t, 0.02), "metal", rot=(0, R(90), 0), verts=10)
            cyl(0.04, 0.03, (x - 0.15, s * t, 0.02), "dark", rot=(0, R(90), 0), verts=10)


def m_destroyer():
    hull = [(1.0, 0.0), (0.72, 0.13), (0.3, 0.18), (-0.9, 0.18), (-1.0, 0.15)]
    hull = mirror(hull[1:])
    hull = [(1.0, 0.0)] + hull
    prism(hull, 0.0, 0.12, "team", bevel=0.01)
    prism(scale_pts(hull, 0.93), 0.12, 0.13, "light")
    box((0.45, 0.22, 0.14), (0.02, 0, 0.2), "steel", bevel=0.015)
    box((0.16, 0.24, 0.1), (0.22, 0, 0.32), "steel", bevel=0.015)
    box((0.02, 0.2, 0.035), (0.305, 0, 0.34), "glass")
    cyl(0.016, 0.3, (0.1, 0, 0.45), "dark", verts=6)
    box((0.04, 0.14, 0.04), (0.1, 0, 0.55), "dark")
    box((0.12, 0.11, 0.14), (-0.2, 0, 0.32), "dark", bevel=0.01)
    box((0.1, 0.09, 0.02), (-0.2, 0, 0.4), "metal")
    cyl(0.065, 0.07, (0.64, 0, 0.17), "steel", verts=8, bevel=0.01)
    cyl(0.013, 0.22, (0.76, 0, 0.18), "dark", rot=(0, R(90), 0), verts=6)
    for gx in range(2):
        for gy in range(4):
            box((0.035, 0.035, 0.01), (0.44 + gx * 0.05, -0.08 + gy * 0.053, 0.135), "dark")
            box((0.035, 0.035, 0.01), (-0.42 + gx * 0.05, -0.08 + gy * 0.053, 0.135), "dark")
    sphere(0.045, (-0.55, 0, 0.18), "white", scale=(1, 1, 1.2))
    cyl(0.11, 0.004, (-0.8, 0, 0.133), "dark", verts=20)
    cyl(0.09, 0.005, (-0.8, 0, 0.134), "white", verts=20)
    cyl(0.08, 0.006, (-0.8, 0, 0.135), "dark", verts=20)
    box((0.012, 0.09, 0.007), (-0.82, 0, 0.138), "white")
    box((0.012, 0.09, 0.007), (-0.78, 0, 0.138), "white")
    box((0.05, 0.012, 0.007), (-0.8, 0, 0.138), "white")


def m_submarine():
    cyl(0.11, 1.35, (0, 0, 0.05), "team", rot=(0, R(90), 0), verts=14, scale=(0.75, 1, 1), smooth=True)
    sphere(0.11, (0.675, 0, 0.05), "team", scale=(2.2, 1, 0.75))
    sphere(0.11, (-0.675, 0, 0.05), "team", scale=(2.6, 1, 0.75))
    box((0.24, 0.07, 0.18), (0.27, 0, 0.17), "team", bevel=0.03)
    box((0.05, 0.26, 0.015), (0.3, 0, 0.21), "metal")
    box((0.08, 0.32, 0.015), (-0.86, 0, 0.05), "metal")
    box((0.08, 0.015, 0.3), (-0.86, 0, 0.05), "metal")
    for i in range(3):
        for s in (1, -1):
            cyl(0.028, 0.01, (0.0 - i * 0.08, s * 0.04, 0.135), "dark", verts=10)


def m_carrier():
    stb = [(1.5, -0.12), (1.38, -0.3), (-1.4, -0.32), (-1.5, -0.26)]
    port = [(-1.5, 0.26), (-1.38, 0.33), (-1.2, 0.5), (-0.2, 0.52), (0.25, 0.34), (1.38, 0.3), (1.5, 0.12)]
    outline = [(1.5, 0.12), (1.5, -0.12)] + stb[1:] + port
    outline = outline[1:]
    prism(outline, 0.0, 0.1, "team", bevel=0.01)
    prism(scale_pts(outline, 0.96), 0.1, 0.11, "asphalt")
    for i in range(10):
        box((0.12, 0.012, 0.004), (1.2 - i * 0.26, -0.08, 0.113), "white")
    box((1.9, 0.012, 0.004), (-0.45, 0.15, 0.113), "yellow", rot=(0, 0, R(9)))
    box((1.9, 0.012, 0.004), (-0.45, 0.33, 0.113), "white", rot=(0, 0, R(9)))
    for s in (0.06, -0.06):
        box((0.6, 0.01, 0.004), (1.1, s - 0.08, 0.113), "dark")
    box((0.36, 0.11, 0.26), (-0.32, -0.27, 0.24), "steel", bevel=0.015)
    box((0.12, 0.12, 0.08), (-0.22, -0.27, 0.4), "steel")
    box((0.02, 0.1, 0.03), (-0.155, -0.27, 0.36), "glass")
    cyl(0.014, 0.25, (-0.38, -0.27, 0.48), "dark", verts=6)
    box((0.16, 0.12, 0.005), (0.4, -0.27, 0.112), "metal")
    box((0.16, 0.12, 0.005), (-0.8, 0.42, 0.112), "metal")
    for i, x in enumerate((0.75, 0.55, 0.35, -0.95, -1.15)):
        small_jet(x, -0.2 if i < 3 else 0.35, 0.115, 0.32, "light", R(150) if i < 3 else R(-30))


# ---------------------------------------------------------------- Construções

def plate(mat="concrete", size=1.9):
    box((size, size, 0.05), (0, 0, 0.025), mat, bevel=0.02)


def roofed(size, loc, wall="light", roof="team", roof_h=0.04):
    box(size, loc, wall, bevel=0.01)
    box((size[0] * 1.04, size[1] * 1.04, roof_h), (loc[0], loc[1], loc[2] + size[2] * 0.5 + roof_h * 0.5), roof)


def m_city():
    rng = random.Random(7)
    plate("asphalt")
    for gx in range(3):
        for gy in range(3):
            cx, cy = -0.62 + gx * 0.62, -0.62 + gy * 0.62
            if (gx, gy) == (2, 0):
                box((0.5, 0.5, 0.02), (cx, cy, 0.06), "green")
                for _ in range(4):
                    sphere(0.08, (cx + rng.uniform(-0.15, 0.15), cy + rng.uniform(-0.15, 0.15), 0.14), "green",
                           scale=(1, 1, 0.9), segs=8, rings=5)
                continue
            for _ in range(rng.choice((1, 2))):
                w, d = rng.uniform(0.22, 0.45), rng.uniform(0.22, 0.45)
                h = rng.uniform(0.15, 0.85) if (gx, gy) != (1, 1) else 1.1
                ox, oy = rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1)
                wall = rng.choice(("light", "concrete", "white"))
                roof = "team" if rng.random() < 0.55 else rng.choice(("metal", "steel"))
                roofed((w, d, h), (cx + ox, cy + oy, 0.05 + h * 0.5), wall, roof)
                for k in range(int(h / 0.12)):
                    box((w * 1.005, d * 1.005, 0.018), (cx + ox, cy + oy, 0.1 + k * 0.12), "dark")


def m_factory():
    plate("concrete")
    box((1.3, 0.85, 0.32), (-0.15, 0.25, 0.21), "light", bevel=0.01)
    for i in range(5):
        cyl(0.15, 0.85, (-0.7 + i * 0.27, 0.25, 0.42), "team", rot=(R(90), 0, R(0)), verts=3)
    for x in (0.58, 0.78):
        cyl(0.07, 0.75, (x, -0.55, 0.42), "rust", verts=10)
        cyl(0.075, 0.05, (x, -0.55, 0.8), "dark", verts=10)
    for x in (-0.6, -0.3):
        cyl(0.15, 0.32, (x, -0.55, 0.21), "white", verts=14, smooth=True)
        sphere(0.15, (x, -0.55, 0.37), "white", scale=(1, 1, 0.4))
    for i, c in enumerate(("red", "team", "orange")):
        box((0.28, 0.12, 0.12), (0.62, 0.15 - i * 0.15, 0.11), c, bevel=0.01)


def m_power_plant():
    plate("concrete")
    cone(0.5, 0.33, 0.95, (-0.38, 0.3, 0.52), "white", verts=28, smooth=True)
    cyl(0.31, 0.02, (-0.38, 0.3, 1.0), "dark", verts=28)
    cone(0.36, 0.24, 0.7, (0.12, 0.55, 0.4), "white", verts=28, smooth=True)
    cyl(0.22, 0.02, (0.12, 0.55, 0.76), "dark", verts=28)
    roofed((0.7, 0.45, 0.32), (0.4, -0.35, 0.21), "light", "team")
    cyl(0.05, 1.0, (0.7, 0.25, 0.55), "white", verts=10)
    for z in (0.75, 0.95):
        cyl(0.053, 0.06, (0.7, 0.25, z), "red", verts=10)
    for i in range(3):
        for j in range(2):
            box((0.1, 0.1, 0.12), (-0.62 + i * 0.18, -0.45 - j * 0.2, 0.11), "metal")


def m_military_base():
    plate("dirt")
    for s in (1, -1):
        box((1.8, 0.06, 0.14), (0, s * 0.88, 0.12), "concrete")
        box((0.06, 1.8, 0.14), (s * 0.88, 0, 0.12), "concrete")
    box((0.3, 0.07, 0.15), (0.0, -0.88, 0.12), "dirt")
    for x in (-0.88, 0.88):
        for y in (-0.88, 0.88):
            box((0.16, 0.16, 0.35), (x, y, 0.2), "concrete", bevel=0.01)
            box((0.18, 0.18, 0.04), (x, y, 0.39), "team")
    for y in (0.45, 0.05):
        cyl(0.2, 0.9, (-0.3, y, 0.05), "team", rot=(0, R(90), 0), verts=14, scale=(1, 1, 1.3), smooth=True)
    roofed((0.45, 0.35, 0.3), (0.45, 0.35, 0.2), "light", "team")
    cyl(0.22, 0.01, (0.45, -0.42, 0.055), "asphalt", verts=20)
    box((0.03, 0.14, 0.01), (0.4, -0.42, 0.062), "white")
    box((0.03, 0.14, 0.01), (0.5, -0.42, 0.062), "white")
    box((0.1, 0.03, 0.01), (0.45, -0.42, 0.062), "white")
    cyl(0.012, 0.6, (-0.6, -0.5, 0.35), "steel", verts=6)
    box((0.02, 0.18, 0.11), (-0.6, -0.41, 0.58), "team")


def m_airbase():
    plate("green")
    box((1.9, 0.42, 0.02), (0, -0.4, 0.06), "asphalt")
    for i in range(7):
        box((0.14, 0.03, 0.004), (-0.8 + i * 0.27, -0.4, 0.072), "white")
    box((0.3, 0.5, 0.02), (0.35, 0.05, 0.06), "asphalt")
    cyl(0.24, 0.8, (-0.45, 0.48, 0.05), "team", rot=(0, R(90), 0), verts=14, scale=(1, 1, 1.25), smooth=True)
    cyl(0.07, 0.55, (0.75, 0.55, 0.32), "light", verts=10)
    cyl(0.12, 0.1, (0.75, 0.55, 0.64), "glass", verts=10)
    cyl(0.13, 0.03, (0.75, 0.55, 0.7), "team", verts=10)
    small_jet(0.35, 0.1, 0.07, 0.6, "light", R(-90))


def m_port():
    box((1.9, 0.75, 0.03), (0, -0.55, 0.015), "water")
    box((1.9, 1.15, 0.08), (0, 0.38, 0.04), "concrete")
    for x in (-0.6, 0.2):
        box((0.22, 0.6, 0.06), (x, -0.55, 0.06), "concrete")
    roofed((0.7, 0.4, 0.28), (-0.45, 0.55, 0.22), "light", "team")
    colors = ("red", "team", "orange", "steel", "team", "green")
    for i in range(6):
        box((0.26, 0.11, 0.11), (0.35 + (i % 2) * 0.3, 0.65 - (i // 2) * 0.14, 0.135), colors[i], bevel=0.005)
    for s in (1, -1):
        box((0.05, 0.05, 0.7), (0.55 + s * 0.12, 0.0, 0.43), "yellow")
    box((0.32, 0.08, 0.08), (0.55, 0.0, 0.8), "yellow")
    box((0.06, 0.85, 0.05), (0.55, -0.3, 0.75), "yellow")
    cyl(0.006, 0.35, (0.55, -0.6, 0.58), "dark", verts=4)


def m_radar():
    plate("concrete")
    roofed((0.55, 0.45, 0.3), (0.35, -0.35, 0.2), "light", "team")
    sphere(0.36, (-0.4, -0.35, 0.42), "white", scale=(1, 1, 1), segs=18, rings=10)
    cyl(0.3, 0.12, (-0.4, -0.35, 0.12), "concrete", verts=18)
    cyl(0.035, 0.8, (0.1, 0.45, 0.45), "metal", verts=6)
    box((0.06, 0.85, 0.32), (0.12, 0.45, 0.9), "white", rot=(0, R(-25), 0), bevel=0.01)
    box((0.02, 0.8, 0.28), (0.16, 0.45, 0.88), "metal", rot=(0, R(-25), 0))
    box((0.22, 0.22, 0.12), (0.1, 0.45, 0.1), "team")


def m_sam_site():
    plate("dirt")
    torus(0.8, 0.07, (0, 0, 0.08), "brown")
    box((0.95, 0.5, 0.16), (-0.1, 0.05, 0.16), "team", bevel=0.03)
    box((0.26, 0.5, 0.22), (0.46, 0.05, 0.22), "team", bevel=0.03)
    box((0.02, 0.4, 0.07), (0.595, 0.05, 0.27), "glass")
    for y in (-0.12, 0.02, 0.16, 0.30):
        cyl(0.075, 0.85, (-0.2, y - 0.05, 0.48), "white", rot=(R(-38), 0, 0), verts=12)
        cyl(0.077, 0.05, (-0.2, y + 0.2, 0.78), "red", rot=(R(-38), 0, 0), verts=12)
    cyl(0.24, 0.03, (0.5, -0.55, 0.5), "light", rot=(R(-50), 0, 0), verts=18)
    cyl(0.025, 0.4, (0.5, -0.55, 0.25), "metal", verts=6)
    box((0.32, 0.22, 0.14), (0.5, -0.6, 0.12), "team", bevel=0.015)


def m_missile_silo():
    plate("concrete")
    cyl(0.75, 0.06, (0, 0, 0.07), "team", verts=28)
    cyl(0.68, 0.07, (0, 0, 0.08), "concrete", verts=28)
    cyl(0.32, 0.075, (0, 0, 0.085), "dark", verts=24)
    box((0.66, 0.34, 0.05), (0, 0.55, 0.14), "metal", rot=(R(-20), 0, 0))
    box((0.66, 0.06, 0.02), (0, 0.55, 0.17), "yellow", rot=(R(-20), 0, 0))
    cyl(0.14, 0.4, (0, 0, 0.3), "white", verts=14, smooth=True)
    cone(0.14, 0.0, 0.3, (0, 0, 0.65), "red", verts=14, smooth=True)
    roofed((0.35, 0.3, 0.2), (0.7, -0.65, 0.15), "concrete", "team")


def m_ruins():
    rng = random.Random(3)
    plate("asphalt")
    cyl(0.75, 0.01, (0, 0, 0.055), "dark", verts=20)
    for _ in range(40):
        s = rng.uniform(0.06, 0.2)
        box((s, s * rng.uniform(0.6, 1.4), s * 0.5),
            (rng.uniform(-0.75, 0.75), rng.uniform(-0.75, 0.75), 0.08),
            rng.choice(("concrete", "concrete", "light", "brown", "dark", "rust")),
            rot=(rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, 3.14)))
    for (x, y, h) in [(-0.5, 0.4, 0.5), (0.3, 0.5, 0.35), (0.5, -0.4, 0.6), (-0.3, -0.5, 0.25)]:
        box((0.25, 0.05, h), (x, y, h * 0.5), "light", rot=(0, rng.uniform(-0.2, 0.2), rng.uniform(0, 1.5)))


def m_trench():
    """Trincheira em zigue-zague: vala escura, aterro de terra dos dois lados,
    sacos de areia na frente, abrigo coberto (lona da nação) e bandeira."""
    import math
    pts = [(-0.95, -0.2), (-0.5, 0.18), (-0.05, -0.2), (0.4, 0.18), (0.95, -0.2)]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        length = math.hypot(x1 - x0, y1 - y0) + 0.12
        ang = math.atan2(y1 - y0, x1 - x0)
        nx, ny = -math.sin(ang), math.cos(ang)
        box((length, 0.16, 0.02), (cx, cy, 0.01), "dark", rot=(0, 0, ang))
        for side, h in ((1, 0.09), (-1, 0.06)):
            box((length, 0.11, h), (cx + nx * 0.14 * side, cy + ny * 0.14 * side, h / 2), "dirt",
                rot=(0, 0, ang), bevel=0.03)
        # Sacos de areia na borda da frente (+Y).
        n = int(length / 0.11)
        for i in range(n):
            t = (i + 0.5) / n - 0.5
            px, py = cx + math.cos(ang) * length * t, cy + math.sin(ang) * length * t
            box((0.1, 0.07, 0.045), (px + nx * 0.2, py + ny * 0.2, 0.11 + 0.01 * (i % 2)),
                "olive", rot=(0, 0, ang), bevel=0.018)
        # Tábuas no fundo da vala.
        for i in range(3):
            t = (i + 0.5) / 3 - 0.5
            box((0.03, 0.13, 0.015), (cx + math.cos(ang) * length * t, cy + math.sin(ang) * length * t, 0.025),
                "brown", rot=(0, 0, ang))
    # Abrigo coberto com lona e ninho de metralhadora.
    box((0.34, 0.26, 0.12), (-0.05, -0.42, 0.06), "dirt", bevel=0.04)
    box((0.3, 0.24, 0.03), (-0.05, -0.42, 0.135), "team", bevel=0.01)
    torus(0.13, 0.04, (0.62, 0.42, 0.06), "olive")
    cyl(0.02, 0.16, (0.62, 0.5, 0.1), "metal", rot=(1.57, 0, 0), verts=8)
    # Bandeira.
    cyl(0.014, 0.5, (-0.62, -0.5, 0.25), "metal", verts=8)
    box((0.24, 0.02, 0.14), (-0.5, -0.5, 0.42), "team")


UNITS = {
    "infantry": m_infantry, "tank": m_tank, "artillery": m_artillery, "aa_battery": m_aa_battery,
    "drone_recon": m_drone_recon, "drone_kamikaze": m_drone_kamikaze, "fighter": m_fighter,
    "bomber": m_bomber, "destroyer": m_destroyer, "submarine": m_submarine, "carrier": m_carrier,
}
BUILDINGS = {
    "city": m_city, "factory": m_factory, "power_plant": m_power_plant, "military_base": m_military_base,
    "airbase": m_airbase, "port": m_port, "radar": m_radar, "sam_site": m_sam_site,
    "missile_silo": m_missile_silo, "ruins": m_ruins, "trench": m_trench,
}
