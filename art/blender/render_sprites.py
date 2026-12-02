"""Renderiza os sprites do jogo no Blender (modo sem interface).

Uso (da raiz do repositório):
    blender -b -P art/blender/render_sprites.py -- [ids separados por vírgula]
    python3 art/tools/pixelize.py

Para cada id em art/sprites.json:
  - se existir art/models/<id>.glb / .gltf / .obj, usa esse modelo (feito à mão);
  - senão, usa o modelo procedural de models.py.
Gera em art/build/raw/: <id>_base.png (tudo menos a cor da nação),
<id>_team.png (só as partes do material "team", em tons de cinza) e,
para construções, <id>_shadow.png (só a sombra no chão).
"""

import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import models  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
SPEC = json.load(open(os.path.join(ROOT, "art", "sprites.json")))
RAW = os.path.join(ROOT, "art", "build", "raw")
CUSTOM = os.path.join(ROOT, "art", "models")

TEXELS_PER_WORLD_PX = 2  # densidade final do sprite
OVERSAMPLE = 4           # renderiza maior e reduz depois (bordas limpas)
BUILDING_TILT = 38       # graus de inclinação da câmera para construções
BUILDING_ORTHO = 2.75
SAMPLES = 32

R = math.radians


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = False
    scene.cycles.filter_width = 1.0
    scene.cycles.max_bounces = 3
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.62, 0.68, 0.8, 1.0)
    bg.inputs[1].default_value = 0.75

    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 3.2
    sun_data.angle = R(6)
    sun = bpy.data.objects.new("sun", sun_data)
    scene.collection.objects.link(sun)
    # Luz vindo de cima-esquerda da imagem (consistente com o resto da arte).
    sun.rotation_euler = (R(-28), R(-22), 0)

    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.clip_start = 0.01
    cam_data.clip_end = 100
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    models.MATS.clear()
    models.make_materials()
    return scene, cam


def import_custom(sprite_id):
    for ext in (".glb", ".gltf", ".obj"):
        path = os.path.join(CUSTOM, sprite_id + ext)
        if not os.path.exists(path):
            continue
        if ext == ".obj":
            bpy.ops.wm.obj_import(filepath=path)
        else:
            bpy.ops.import_scene.gltf(filepath=path)
        _wrap_imported_materials()
        print("  modelo personalizado:", path)
        return True
    return False


def _wrap_imported_materials():
    """Adiciona o Mix/Holdout nos materiais vindos do arquivo."""
    for m in bpy.data.materials:
        if m.name in models.MATS or not m.use_nodes:
            continue
        nt = m.node_tree
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if out is None or not out.inputs["Surface"].links:
            continue
        src = out.inputs["Surface"].links[0].from_socket
        hold = nt.nodes.new("ShaderNodeHoldout")
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(src, mix.inputs[1])
        nt.links.new(hold.outputs["Holdout"], mix.inputs[2])
        nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
        m["mix"] = mix.name
        models.MATS[m.name] = m


def mesh_objects():
    return [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.get("helper")]


def frame_camera(cam, kind):
    bpy.context.view_layer.update()
    if kind == "unit":
        ext = 0.0
        deps = bpy.context.evaluated_depsgraph_get()
        for o in mesh_objects():
            ev = o.evaluated_get(deps)
            me = ev.to_mesh()
            for v in me.vertices:
                w = ev.matrix_world @ v.co
                ext = max(ext, abs(w.x), abs(w.y))
            ev.to_mesh_clear()
        cam.rotation_euler = (0, 0, 0)
        cam.location = (0, 0, 20)
        cam.data.ortho_scale = 2 * ext * 1.06
    else:
        tilt = R(BUILDING_TILT)
        direction = Vector((0, math.sin(tilt), -math.cos(tilt)))
        target = Vector((0, 0.12, 0.28))
        cam.rotation_euler = (tilt, 0, 0)
        cam.location = target - direction * 20
        cam.data.ortho_scale = BUILDING_ORTHO


def add_shadow_catcher():
    bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0.0))
    plane = bpy.context.active_object
    plane.is_shadow_catcher = True
    plane["helper"] = True
    return plane


def render(path, size):
    scene = bpy.context.scene
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_sprite(sprite_id, spec):
    scene, cam = reset_scene()
    kind = spec["kind"]
    if not import_custom(sprite_id):
        builder = (models.UNITS if kind == "unit" else models.BUILDINGS).get(sprite_id)
        if builder is None:
            print("  sem modelo para", sprite_id)
            return
        builder()
    frame_camera(cam, kind)
    size = int(round(spec["world_size"] * TEXELS_PER_WORLD_PX)) * OVERSAMPLE

    plane = add_shadow_catcher() if kind == "building" else None
    if plane:
        plane.hide_render = True
    models.set_pass("base")
    render(os.path.join(RAW, sprite_id + "_base.png"), size)
    models.set_pass("team")
    render(os.path.join(RAW, sprite_id + "_team.png"), size)
    if plane:
        plane.hide_render = False
        for o in mesh_objects():
            o.visible_camera = False
        models.set_pass("base")
        render(os.path.join(RAW, sprite_id + "_shadow.png"), size)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = set(argv[0].split(",")) if argv and argv[0] else None
    os.makedirs(RAW, exist_ok=True)
    for sprite_id, spec in SPEC.items():
        if sprite_id.startswith("_") or (only and sprite_id not in only):
            continue
        print("Renderizando", sprite_id)
        render_sprite(sprite_id, spec)


main()
