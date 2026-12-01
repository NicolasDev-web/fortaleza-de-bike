#!/usr/bin/env python3
"""
Validador técnico completo dos 12 modelos `.glb` em `public/assets/models/`.
Combina:
  1. Inspeção direta do container binário glTF 2.0 (imagens PNG PBR embutidas,
     texturas baseColor/ORM/normal, atributos TEXCOORD_0/NORMAL/POSITION, hierarquias e pivôs).
  2. Auditoria geométrica via Blender 4.3.2 (`gltf_bridge.import_glb_to_blender`).
  3. Verificação dos critérios de aceite da `SPEC_3D.md` e geração de `docs/3d/INVENTARIO_ASSETS.json`.

Uso:
  mkdir -p /tmp/blender_cfg
  BLENDER_USER_CONFIG=/tmp/blender_cfg blender --background --python tools/blender/validate_assets.py
"""

import json
import os
import sys
import bpy
from mathutils import Vector

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(os.path.dirname(TOOLS_DIR))
MODELS_DIR = os.path.join(ROOT_DIR, "public", "assets", "models")
OUT_INV = os.path.join(ROOT_DIR, "docs", "3d", "INVENTARIO_ASSETS.json")

sys.path.insert(0, TOOLS_DIR)
from gltf_bridge import _read_glb, import_glb_to_blender

BUDGETS = {
    "edificio_orla_luxo.glb": (3500, 9000, 2_800_000),
    "edificio_orla_var2.glb": (3000, 8000, 2_800_000),
    "hotel_beira_mar.glb": (3000, 8000, 2_800_000),
    "coqueiro_fortaleza.glb": (1800, 3500, 2_000_000),
    "quiosque_orla.glb": (1500, 3800, 2_000_000),
    "estatua_iracema.glb": (1800, 4500, 2_800_000),
    "jangada_cearense.glb": (1400, 3600, 2_500_000),
    "farol_mucuripe.glb": (1200, 3200, 1_500_000),
    "veiculo_urbano.glb": (2500, 6500, 1_500_000),
    "feirinha_pavilhao.glb": (2000, 4500, 2_200_000),
    "mercado_peixes.glb": (2000, 4800, 2_200_000),
    "mobiliario_urbano.glb": (1500, 4800, 3_000_000),
}


def inspect_gltf_binary(filepath):
    gltf, _ = _read_glb(filepath)
    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    materials = gltf.get("materials", [])
    images = gltf.get("images", [])
    textures = gltf.get("textures", [])

    prim_total = 0
    prim_with_uv = 0
    for m in meshes:
        for p in m.get("primitives", []):
            prim_total += 1
            if "TEXCOORD_0" in p.get("attributes", {}):
                prim_with_uv += 1

    base_tex_mats = 0
    orm_tex_mats = 0
    norm_tex_mats = 0
    emissive_mats = 0
    for mat in materials:
        pbr = mat.get("pbrMetallicRoughness", {})
        if "baseColorTexture" in pbr:
            base_tex_mats += 1
        if "metallicRoughnessTexture" in pbr:
            orm_tex_mats += 1
        if "normalTexture" in mat:
            norm_tex_mats += 1
        if "emissiveFactor" in mat:
            emissive_mats += 1

    node_by_name = {n.get("name"): n for n in nodes if "name" in n}
    return {
        "gltf_nodes": nodes,
        "node_by_name": node_by_name,
        "prim_total": prim_total,
        "prim_with_uv": prim_with_uv,
        "embedded_images": len(images),
        "embedded_textures": len(textures),
        "image_names": [im.get("name", f"img_{i}") for i, im in enumerate(images)],
        "materials_with_base_tex": base_tex_mats,
        "materials_with_orm_tex": orm_tex_mats,
        "materials_with_normal_tex": norm_tex_mats,
        "materials_with_emissive": emissive_mats,
    }


def inspect_blender_import(filepath):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import_glb_to_blender(filepath)
    dg = bpy.context.evaluated_depsgraph_get()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]

    total_verts = 0
    total_tris = 0
    uv_layers_max = 0
    uv_missing = 0
    mat_names = sorted({s.material.name for o in meshes for s in o.material_slots if s.material})

    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))

    for obj in meshes:
        ev = obj.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        total_verts += len(me.vertices)
        total_tris += len(me.loop_triangles)
        uv_layers_max = max(uv_layers_max, len(me.uv_layers))
        if len(me.uv_layers) == 0:
            uv_missing += 1
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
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

    size = max_v - min_v
    center = (max_v + min_v) * 0.5
    return {
        "mesh_objects": len(meshes),
        "vertices": total_verts,
        "triangles": total_tris,
        "materials": mat_names,
        "material_count": len(mat_names),
        "uv_layers_max": uv_layers_max,
        "meshes_without_uv": uv_missing,
        "bounds_m": {
            "min": [round(min_v.x, 3), round(min_v.y, 3), round(min_v.z, 3)],
            "max": [round(max_v.x, 3), round(max_v.y, 3), round(max_v.z, 3)],
            "size": [round(size.x, 3), round(size.y, 3), round(size.z, 3)],
            "center": [round(center.x, 3), round(center.y, 3), round(center.z, 3)],
        },
        "ground_offset_z": round(min_v.z, 4),
    }


def check_domain_rules(fname, binfo, ginfo):
    errors = []
    min_t, max_t, max_b = BUDGETS[fname]
    tris = binfo["triangles"]
    fsize = os.path.getsize(os.path.join(MODELS_DIR, fname))

    if not (min_t <= tris <= max_t):
        errors.append(f"Triangles {tris} outside budget [{min_t}..{max_t}]")
    if fsize > max_b:
        errors.append(f"File size {fsize} exceeds max {max_b}")
    if binfo["meshes_without_uv"] > 0 or ginfo["prim_with_uv"] < ginfo["prim_total"]:
        errors.append("Missing TEXCOORD_0 / UVMap on one or more meshes")
    if abs(binfo["ground_offset_z"]) > 0.02:
        errors.append(f"Ground offset z={binfo['ground_offset_z']} != 0.0")

    nodes_map = ginfo["node_by_name"]
    all_nodes = ginfo["gltf_nodes"]

    if fname == "farol_mucuripe.glb":
        h = binfo["bounds_m"]["size"][2]
        if abs(h - 71.1) > 0.5:
            errors.append(f"Farol height {h}m != 71.1m")
        if any("red" in m.lower() for m in binfo["materials"]):
            errors.append("Farol contains prohibited red material")

    if fname == "jangada_cearense.glb":
        if "Sail" not in nodes_map:
            errors.append("Jangada missing separated 'Sail' node")

    if fname == "veiculo_urbano.glb":
        req_roots = {
            "Vehicle_Sedan": ["CarBody_Sedan", "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"],
            "Vehicle_Hatch": ["CarBody_Hatch", "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"],
            "Vehicle_SUV": ["CarBody_SUV", "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"],
            "Vehicle_Moto": ["CarBody_Moto", "Wheel_F", "Wheel_R"],
        }
        for rname, req_children in req_roots.items():
            if rname not in nodes_map:
                errors.append(f"Missing vehicle root '{rname}'")
                continue
            child_names = {all_nodes[ci].get("name") for ci in nodes_map[rname].get("children", [])}
            for rc in req_children:
                if rc not in child_names:
                    errors.append(f"{rname} missing child '{rc}'")
                elif rc.startswith("Wheel_"):
                    c_node = next(all_nodes[ci] for ci in nodes_map[rname].get("children", []) if all_nodes[ci].get("name") == rc)
                    ty = c_node.get("translation", [0, 0, 0])[1]  # glTF +Y = altura do eixo da roda
                    if not (0.28 <= ty <= 0.42):
                        errors.append(f"{rname}/{rc} wheel axle height y={ty} outside [0.28..0.42]")

    if fname == "mobiliario_urbano.glb":
        for pname in ("Prop_PosteOrla", "Prop_BancoOrla", "Prop_Academia", "Prop_RochaEspigao", "Prop_EstatuaMucuripe"):
            if pname not in nodes_map:
                errors.append(f"Missing prop root '{pname}'")

    return errors


def main():
    files = sorted(f for f in os.listdir(MODELS_DIR) if f.lower().endswith(".glb"))
    if set(files) != set(BUDGETS.keys()):
        missing = sorted(set(BUDGETS.keys()) - set(files))
        raise RuntimeError(f"Expected 12 GLBs in {MODELS_DIR}, missing: {missing}")

    models_report = []
    all_errors = []

    for fname in files:
        fpath = os.path.join(MODELS_DIR, fname)
        fbytes = os.path.getsize(fpath)
        ginfo = inspect_gltf_binary(fpath)
        binfo = inspect_blender_import(fpath)
        errs = check_domain_rules(fname, binfo, ginfo)
        if errs:
            all_errors.extend(f"{fname}: {e}" for e in errs)

        entry = {
            "file": fname,
            "bytes": fbytes,
            "mesh_objects": binfo["mesh_objects"],
            "vertices": binfo["vertices"],
            "triangles": binfo["triangles"],
            "materials": binfo["materials"],
            "material_count": binfo["material_count"],
            "uv_layers_max": binfo["uv_layers_max"],
            "meshes_without_uv": binfo["meshes_without_uv"],
            "gltf_primitives_total": ginfo["prim_total"],
            "gltf_primitives_with_uv": ginfo["prim_with_uv"],
            "embedded_images": ginfo["embedded_images"],
            "embedded_textures": ginfo["embedded_textures"],
            "embedded_image_names": ginfo["image_names"],
            "pbr_textured_materials": {
                "baseColorTexture": ginfo["materials_with_base_tex"],
                "metallicRoughnessTexture": ginfo["materials_with_orm_tex"],
                "normalTexture": ginfo["materials_with_normal_tex"],
                "emissive": ginfo["materials_with_emissive"],
            },
            "bounds_m": binfo["bounds_m"],
            "ground_offset_z": binfo["ground_offset_z"],
            "validation_passed": len(errs) == 0,
            "validation_errors": errs,
        }
        models_report.append(entry)
        status = "PASS" if not errs else f"FAIL ({errs})"
        print(
            f"VALIDATE {fname:24s} | {binfo['triangles']:5d} tris | {fbytes/1024:6.1f} KB | "
            f"imgs={ginfo['embedded_images']:2d} | uv_miss={binfo['meshes_without_uv']} | "
            f"z0={binfo['ground_offset_z']:+.4f} | {status}"
        )

    inventory = {
        "blender_version": bpy.app.version_string,
        "output_dir": "public/assets/models",
        "total_files": len(models_report),
        "total_bytes": sum(m["bytes"] for m in models_report),
        "total_megabytes": round(sum(m["bytes"] for m in models_report) / 1048576.0, 2),
        "total_triangles": sum(m["triangles"] for m in models_report),
        "total_embedded_images": sum(m["embedded_images"] for m in models_report),
        "all_passed": len(all_errors) == 0,
        "errors": all_errors,
        "models": models_report,
    }

    os.makedirs(os.path.dirname(OUT_INV), exist_ok=True)
    with open(OUT_INV, "w", encoding="utf-8") as f:
        json.dump(inventory, f, indent=2, ensure_ascii=False)
    print(f"Saved inventory to {OUT_INV} | total_bytes={inventory['total_bytes']} ({inventory['total_megabytes']} MB) | all_passed={inventory['all_passed']}")

    if all_errors:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
