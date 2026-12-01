#!/usr/bin/env python3
"""
Renderizador Cycles padronizado para comparativos Antes/Depois no Blender 4.3.2.
Uso: blender --background --python tools/blender/render_previews.py -- --input assets/3d/archive_v2_2 --output docs/3d/before
"""

import math
import os
import sys
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gltf_bridge import import_glb_to_blender


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    inp = "assets/3d/archive_v2_2"
    out = "docs/3d/before"
    res = 384
    samples = 10
    i = 0
    while i < len(argv):
        if argv[i] == "--input" and i + 1 < len(argv):
            inp = argv[i + 1]
            i += 2
        elif argv[i] == "--output" and i + 1 < len(argv):
            out = argv[i + 1]
            i += 2
        elif argv[i] == "--res" and i + 1 < len(argv):
            res = int(argv[i + 1])
            i += 2
        elif argv[i] == "--samples" and i + 1 < len(argv):
            samples = int(argv[i + 1])
            i += 2
        else:
            i += 1
    return inp, out, res, samples


def setup_studio(res, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("StudioCoastalTwilight")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.045, 0.085, 0.145, 1.0)
    bg.inputs["Strength"].default_value = 1.15
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Sol de fim de tarde + preenchimento frio
    sun_data = bpy.data.lights.new("SunKey", type="SUN")
    sun_data.energy = 3.2
    sun_data.color = (1.0, 0.88, 0.72)
    sun_obj = bpy.data.objects.new("SunKey", sun_data)
    sun_obj.rotation_euler = (math.radians(52), math.radians(14), math.radians(38))
    scene.collection.objects.link(sun_obj)

    fill_data = bpy.data.lights.new("SkyFill", type="SUN")
    fill_data.energy = 1.2
    fill_data.color = (0.58, 0.78, 1.0)
    fill_obj = bpy.data.objects.new("SkyFill", fill_data)
    fill_obj.rotation_euler = (math.radians(65), 0.0, math.radians(-135))
    scene.collection.objects.link(fill_obj)


def render_file(glb_path, out_png, res, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_studio(res, samples)
    scene = bpy.context.scene

    import_glb_to_blender(glb_path)
    meshes = [o for o in scene.objects if o.type == "MESH"]
    if not meshes:
        return

    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    for obj in meshes:
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)

    center = (min_v + max_v) * 0.5
    diag = max(1.0, (max_v - min_v).length)

    # Piso sutil de referência sob o modelo
    bpy.ops.mesh.primitive_plane_add(size=diag * 3.0, location=(center.x, center.y, min_v.z - 0.01))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("StudioFloor")
    fmat.use_nodes = True
    bsdf = fmat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.08, 0.11, 0.13, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.72
    floor.data.materials.append(fmat)

    # Câmera 3/4 padronizada
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 42
    cam_data.clip_end = 5000
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = diag * 1.45
    cam_pos = Vector((center.x + dist * 0.72, center.y - dist * 0.76, center.z + dist * 0.36))
    cam_obj.location = cam_pos
    direction = center - cam_pos
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    scene.render.filepath = os.path.abspath(out_png)
    bpy.ops.render.render(write_still=True)


def main():
    inp_dir, out_dir, res, samples = parse_args()
    os.makedirs(out_dir, exist_ok=True)
    files = sorted(f for f in os.listdir(inp_dir) if f.lower().endswith(".glb"))
    for fname in files:
        out_png = os.path.join(out_dir, os.path.splitext(fname)[0] + ".png")
        render_file(os.path.join(inp_dir, fname), out_png, res, samples)
        print(f"Rendered {out_png}")


if __name__ == "__main__":
    main()
