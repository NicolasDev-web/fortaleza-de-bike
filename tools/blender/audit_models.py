#!/usr/bin/env python3
"""
Auditoria automática de modelos .glb usando Blender 4.3.2.
Importa cada .glb, inspeciona topologia, triângulos, materiais, UVs, bounds, pivô e peso.
Uso: blender --background --python tools/blender/audit_models.py -- --input assets/3d/archive_v2_2 --output docs/3d/audit_before.json
"""

import json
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
    out = "docs/3d/audit_before.json"
    i = 0
    while i < len(argv):
        if argv[i] == "--input" and i + 1 < len(argv):
            inp = argv[i + 1]
            i += 2
        elif argv[i] == "--output" and i + 1 < len(argv):
            out = argv[i + 1]
            i += 2
        else:
            i += 1
    return inp, out


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def audit_glb(filepath):
    reset_scene()
    import_glb_to_blender(filepath)
    depsgraph = bpy.context.evaluated_depsgraph_get()

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    total_verts = 0
    total_tris = 0
    uv_layers_max = 0
    uv_missing = 0
    mat_names = set()
    texture_count = 0

    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))

    for obj in meshes:
        ev = obj.evaluated_get(depsgraph)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        total_verts += len(me.vertices)
        total_tris += len(me.loop_triangles)
        uv_layers_max = max(uv_layers_max, len(me.uv_layers))
        if len(me.uv_layers) == 0:
            uv_missing += 1

        for slot in obj.material_slots:
            if slot.material:
                mat_names.add(slot.material.name)
                if slot.material.use_nodes and slot.material.node_tree:
                    for n in slot.material.node_tree.nodes:
                        if n.type == "TEX_IMAGE" and n.image:
                            texture_count += 1

        mat_w = obj.matrix_world
        for corner in obj.bound_box:
            wc = mat_w @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)

        ev.to_mesh_clear()

    if not meshes:
        min_v = Vector((0, 0, 0))
        max_v = Vector((0, 0, 0))

    dims = max_v - min_v
    center = (max_v + min_v) * 0.5
    return {
        "file": os.path.basename(filepath),
        "bytes": os.path.getsize(filepath),
        "mesh_objects": len(meshes),
        "vertices": total_verts,
        "triangles": total_tris,
        "materials": sorted(mat_names),
        "material_count": len(mat_names),
        "uv_layers_max": uv_layers_max,
        "meshes_without_uv": uv_missing,
        "embedded_textures_refs": texture_count,
        "bounds_m": {
            "min": [round(min_v.x, 3), round(min_v.y, 3), round(min_v.z, 3)],
            "max": [round(max_v.x, 3), round(max_v.y, 3), round(max_v.z, 3)],
            "size": [round(dims.x, 3), round(dims.y, 3), round(dims.z, 3)],
            "center": [round(center.x, 3), round(center.y, 3), round(center.z, 3)],
        },
        "ground_offset_z": round(min_v.z, 4),
    }


def main():
    inp_dir, out_path = parse_args()
    files = sorted(f for f in os.listdir(inp_dir) if f.lower().endswith(".glb"))
    results = []
    for fname in files:
        fpath = os.path.join(inp_dir, fname)
        info = audit_glb(fpath)
        results.append(info)
        print(
            f"AUDIT {info['file']}: {info['triangles']} tris | {info['vertices']} verts | "
            f"{info['material_count']} mats | UV missing: {info['meshes_without_uv']} | "
            f"size: {info['bounds_m']['size']} | bytes: {info['bytes']}"
        )

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "blender_version": bpy.app.version_string,
                "source_dir": inp_dir,
                "total_files": len(results),
                "total_bytes": sum(r["bytes"] for r in results),
                "total_triangles": sum(r["triangles"] for r in results),
                "models": results,
            },
            f,
            indent=2,
            ensure_ascii=False,
        )
    print(f"Saved audit report to {out_path}")


if __name__ == "__main__":
    main()
