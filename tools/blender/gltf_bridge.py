#!/usr/bin/env python3
"""
Bridge puro-Python glTF 2.0 (.glb) <-> Blender 4.3.2 (`bpy`).
Permite importar e exportar modelos .glb completos (malhas avaliadas, normais, UVs,
COLOR_0, hierarquia pai-filho e texturas PBR PNG embutidas) sem depender de `numpy`.
"""

import json
import math
import os
import struct
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector


def _read_glb(filepath):
    with open(filepath, "rb") as f:
        data = f.read()
    if len(data) < 20:
        raise ValueError(f"Arquivo GLB muito curto: {filepath}")
    magic, version, total_len = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f"Cabeçalho GLB inválido em {filepath}")

    offset = 12
    gltf = None
    bin_blob = b""
    while offset < total_len:
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        offset += 8
        chunk = data[offset : offset + chunk_len]
        offset += chunk_len
        if chunk_type == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
        elif chunk_type == 0x004E4942:
            bin_blob = chunk
    if gltf is None:
        raise ValueError(f"Chunk JSON ausente em {filepath}")
    return gltf, bin_blob


_COMP_FMT = {
    5120: ("b", 1),
    5121: ("B", 1),
    5122: ("h", 2),
    5123: ("H", 2),
    5125: ("I", 4),
    5126: ("f", 4),
}
_TYPE_COUNT = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT4": 16,
}


def _read_accessor(gltf, bin_blob, acc_idx):
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    comp_fmt, comp_size = _COMP_FMT[acc["componentType"]]
    n_comp = _TYPE_COUNT[acc["type"]]
    count = acc["count"]
    byte_off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride") or (comp_size * n_comp)
    normalized = acc.get("normalized", False)

    norm_div = 1.0
    if normalized:
        if acc["componentType"] == 5121:
            norm_div = 255.0
        elif acc["componentType"] == 5123:
            norm_div = 65535.0
        elif acc["componentType"] == 5120:
            norm_div = 127.0
        elif acc["componentType"] == 5122:
            norm_div = 32767.0

    out = []
    unpack_str = f"<{n_comp}{comp_fmt}"
    for i in range(count):
        vals = struct.unpack_from(unpack_str, bin_blob, byte_off + i * stride)
        if normalized:
            vals = tuple(v / norm_div for v in vals)
        out.append(vals[0] if n_comp == 1 else vals)
    return out


def _gltf_pos_to_blender(v):
    # glTF (+X right, +Y up, +Z toward viewer) -> Blender (+X right, +Y back, +Z up)
    return (v[0], -v[2], v[1])


def _node_local_matrix_blender(node):
    if "matrix" in node:
        m = node["matrix"]
        mg = Matrix(
            (
                (m[0], m[4], m[8], m[12]),
                (m[1], m[5], m[9], m[13]),
                (m[2], m[6], m[10], m[14]),
                (m[3], m[7], m[11], m[15]),
            )
        )
        loc, rot, sca = mg.decompose()
    else:
        t = node.get("translation", [0.0, 0.0, 0.0])
        r = node.get("rotation", [0.0, 0.0, 0.0, 1.0])  # xyzw
        s = node.get("scale", [1.0, 1.0, 1.0])
        loc = Vector(t)
        rot = Quaternion((r[3], r[0], r[1], r[2]))
        sca = Vector(s)

    b_loc = Vector((loc.x, -loc.z, loc.y))
    b_rot = Quaternion((rot.w, rot.x, -rot.z, rot.y))
    b_sca = Vector((sca.x, sca.z, sca.y))
    return Matrix.Translation(b_loc) @ b_rot.to_matrix().to_4x4() @ Matrix.Diagonal((b_sca.x, b_sca.y, b_sca.z, 1.0))


def import_glb_to_blender(filepath):
    """Importa todos os nós, malhas, UVs, texturas PNG embutidas e materiais Principled BSDF de um .glb."""
    gltf, bin_blob = _read_glb(filepath)
    scene = bpy.context.scene

    # Extrair imagens PNG embutidas do buffer BIN
    bl_images = []
    for ii, idef in enumerate(gltf.get("images", [])):
        bl_img = None
        if "bufferView" in idef:
            bv = gltf["bufferViews"][idef["bufferView"]]
            off = bv.get("byteOffset", 0)
            length = bv["byteLength"]
            raw = bin_blob[off : off + length]
            tmp_img_path = f"/tmp/glTF_imp_{abs(hash(filepath))}_{ii}.png"
            with open(tmp_img_path, "wb") as f:
                f.write(raw)
            bl_img = bpy.data.images.load(tmp_img_path, check_existing=True)
            bl_img.name = idef.get("name", f"GlbImg_{ii}")
        bl_images.append(bl_img)

    bl_textures = []
    for tdef in gltf.get("textures", []):
        src = tdef.get("source")
        bl_textures.append(bl_images[src] if src is not None and src < len(bl_images) else None)

    # Criar materiais completos (fatores + texturas PBR)
    bl_mats = []
    for i, mdef in enumerate(gltf.get("materials", [])):
        mat = bpy.data.materials.new(mdef.get("name", f"Mat_{i}"))
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        pbr = mdef.get("pbrMetallicRoughness", {})
        bc = pbr.get("baseColorFactor", [0.8, 0.8, 0.8, 1.0])
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (bc[0], bc[1], bc[2], bc[3] if len(bc) > 3 else 1.0)
            bsdf.inputs["Metallic"].default_value = float(pbr.get("metallicFactor", 0.0))
            bsdf.inputs["Roughness"].default_value = float(pbr.get("roughnessFactor", 0.5))

            bc_tex_idx = pbr.get("baseColorTexture", {}).get("index")
            if bc_tex_idx is not None and bc_tex_idx < len(bl_textures) and bl_textures[bc_tex_idx]:
                tex_node = nt.nodes.new("ShaderNodeTexImage")
                tex_node.image = bl_textures[bc_tex_idx]
                nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

            mr_tex_idx = pbr.get("metallicRoughnessTexture", {}).get("index")
            if mr_tex_idx is not None and mr_tex_idx < len(bl_textures) and bl_textures[mr_tex_idx]:
                mr_img = bl_textures[mr_tex_idx]
                mr_img.colorspace_settings.name = "Non-Color"
                tex_node = nt.nodes.new("ShaderNodeTexImage")
                tex_node.image = mr_img
                sep = nt.nodes.new("ShaderNodeSeparateColor")
                nt.links.new(tex_node.outputs["Color"], sep.inputs["Color"])
                nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
                nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

            n_tex_idx = mdef.get("normalTexture", {}).get("index")
            if n_tex_idx is not None and n_tex_idx < len(bl_textures) and bl_textures[n_tex_idx]:
                n_img = bl_textures[n_tex_idx]
                n_img.colorspace_settings.name = "Non-Color"
                tex_node = nt.nodes.new("ShaderNodeTexImage")
                tex_node.image = n_img
                nmap = nt.nodes.new("ShaderNodeNormalMap")
                nt.links.new(tex_node.outputs["Color"], nmap.inputs["Color"])
                nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

            em = mdef.get("emissiveFactor", [0.0, 0.0, 0.0])
            if any(x > 0.001 for x in em):
                bsdf.inputs["Emission Color"].default_value = (em[0], em[1], em[2], 1.0)
                bsdf.inputs["Emission Strength"].default_value = 1.0
        bl_mats.append(mat)

    created_objs = []
    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])

    def build_mesh_from_gltf(mesh_idx, obj_name):
        mdef = meshes[mesh_idx]
        verts = []
        faces = []
        face_mats = []
        uv_per_loop = []
        has_uv = False
        mat_slot_map = {}
        mesh_mats = []

        for prim in mdef.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            positions = _read_accessor(gltf, bin_blob, attrs["POSITION"])
            uvs = _read_accessor(gltf, bin_blob, attrs["TEXCOORD_0"]) if "TEXCOORD_0" in attrs else None
            if uvs is not None:
                has_uv = True
            if "indices" in prim:
                indices = _read_accessor(gltf, bin_blob, prim["indices"])
            else:
                indices = list(range(len(positions)))

            m_idx = prim.get("material")
            slot_idx = 0
            if m_idx is not None and m_idx < len(bl_mats):
                if m_idx not in mat_slot_map:
                    mat_slot_map[m_idx] = len(mesh_mats)
                    mesh_mats.append(bl_mats[m_idx])
                slot_idx = mat_slot_map[m_idx]

            v_base = len(verts)
            for p in positions:
                verts.append(_gltf_pos_to_blender(p))

            for k in range(0, len(indices) - 2, 3):
                i0, i1, i2 = indices[k], indices[k + 1], indices[k + 2]
                if i0 == i1 or i1 == i2 or i0 == i2:
                    continue
                faces.append((v_base + i0, v_base + i1, v_base + i2))
                face_mats.append(slot_idx)
                if has_uv:
                    for ii in (i0, i1, i2):
                        u, v = uvs[ii] if uvs is not None else (0.0, 0.0)
                        uv_per_loop.append((u, 1.0 - v))

        me = bpy.data.meshes.new(obj_name)
        me.from_pydata(verts, [], faces)
        for m in mesh_mats:
            me.materials.append(m)
        for fi, poly in enumerate(me.polygons):
            if fi < len(face_mats):
                poly.material_index = face_mats[fi]
            poly.use_smooth = True
        if has_uv and uv_per_loop:
            uv_layer = me.uv_layers.new(name="UVMap")
            for li in range(min(len(uv_per_loop), len(uv_layer.data))):
                uv_layer.data[li].uv = uv_per_loop[li]
        me.update()
        return me

    def spawn_node(node_idx, parent_obj=None):
        node = nodes[node_idx]
        name = node.get("name", f"Node_{node_idx}")
        if "mesh" in node:
            me = build_mesh_from_gltf(node["mesh"], name)
            obj = bpy.data.objects.new(name, me)
        else:
            obj = bpy.data.objects.new(name, None)
        scene.collection.objects.link(obj)
        if parent_obj is not None:
            obj.parent = parent_obj
        obj.matrix_local = _node_local_matrix_blender(node)
        created_objs.append(obj)
        for child_idx in node.get("children", []):
            spawn_node(child_idx, obj)

    scene_idx = gltf.get("scene", 0)
    scenes = gltf.get("scenes", [])
    root_nodes = scenes[scene_idx].get("nodes", []) if scenes else list(range(len(nodes)))
    for ni in root_nodes:
        spawn_node(ni, None)

    return created_objs


def _blender_pos_to_gltf(v):
    # Blender (+X right, +Y back, +Z up) -> glTF (+X right, +Y up, +Z toward viewer = -by)
    return (float(v[0]), float(v[2]), float(-v[1]))


def _find_image_in_input(inp):
    if not inp or not inp.is_linked:
        return None
    src = inp.links[0].from_node
    if src.type == "TEX_IMAGE" and src.image:
        return src.image
    if src.type == "NORMAL_MAP" and src.inputs["Color"].is_linked:
        inner = src.inputs["Color"].links[0].from_node
        if inner.type == "TEX_IMAGE" and inner.image:
            return inner.image
    return None


def _ensure_png_bytes(img):
    path = bpy.path.abspath(img.filepath) if img.filepath else ""
    if path and os.path.isfile(path) and path.lower().endswith(".png"):
        with open(path, "rb") as f:
            return f.read()
    tmp_path = f"/tmp/glTF_tex_{abs(hash(img.name))}.png"
    img.filepath_raw = tmp_path
    img.file_format = "PNG"
    img.save()
    with open(tmp_path, "rb") as f:
        return f.read()


def export_blender_to_glb(filepath, objects=None, hierarchical=False):
    """
    Exporta objetos avaliados do Blender (com modificadores aplicados) para um .glb glTF 2.0 válido.
    Suporta texturas PNG embutidas (baseColorTexture, metallicRoughnessTexture, occlusionTexture, normalTexture)
    e hierarquia pai->filho para pivôs de rodas e props modulares.
    """
    depsgraph = bpy.context.evaluated_depsgraph_get()
    if objects is None:
        objects = [o for o in bpy.context.scene.objects if o.type in ("MESH", "EMPTY")]

    obj_set = set(objects)
    bin_data = bytearray()
    buffer_views = []
    accessors = []
    images_json = []
    textures_json = []
    samplers_json = []
    materials_json = []
    meshes_json = []
    nodes_json = []

    def append_bytes(raw_bytes, target=None):
        while len(bin_data) % 4 != 0:
            bin_data.append(0)
        offset = len(bin_data)
        bin_data.extend(raw_bytes)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw_bytes)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    img_cache = {}

    def register_image(bl_img):
        if bl_img is None:
            return None
        key = bl_img.name
        if key in img_cache:
            return img_cache[key]
        if not samplers_json:
            samplers_json.append(
                {
                    "magFilter": 9729,
                    "minFilter": 9987,
                    "wrapS": 10497,
                    "wrapT": 10497,
                }
            )
        png_bytes = _ensure_png_bytes(bl_img)
        bv_idx = append_bytes(png_bytes)
        img_idx = len(images_json)
        images_json.append({"mimeType": "image/png", "bufferView": bv_idx, "name": bl_img.name})
        tex_idx = len(textures_json)
        textures_json.append({"sampler": 0, "source": img_idx})
        img_cache[key] = tex_idx
        return tex_idx

    mat_cache = {}

    def register_material(bl_mat):
        key = bl_mat.name if bl_mat else "__default__"
        if key in mat_cache:
            return mat_cache[key]
        m_idx = len(materials_json)
        mat_cache[key] = m_idx

        if bl_mat is None:
            materials_json.append(
                {
                    "name": "Default",
                    "pbrMetallicRoughness": {
                        "baseColorFactor": [0.78, 0.78, 0.78, 1.0],
                        "metallicFactor": 0.0,
                        "roughnessFactor": 0.7,
                    },
                }
            )
            return m_idx

        bsdf = bl_mat.node_tree.nodes.get("Principled BSDF") if (bl_mat.use_nodes and bl_mat.node_tree) else None
        pbr = {}
        mat_dict = {"name": bl_mat.name, "pbrMetallicRoughness": pbr}

        if bsdf:
            bc = bsdf.inputs["Base Color"].default_value
            alpha = float(bsdf.inputs["Alpha"].default_value) if "Alpha" in bsdf.inputs else float(bc[3])
            pbr["baseColorFactor"] = [float(bc[0]), float(bc[1]), float(bc[2]), alpha]
            if alpha < 0.999 or bl_mat.blend_method == "BLEND":
                mat_dict["alphaMode"] = "BLEND"

            bc_tex = register_image(_find_image_in_input(bsdf.inputs["Base Color"]))
            if bc_tex is not None:
                pbr["baseColorTexture"] = {"index": bc_tex}
                pbr["baseColorFactor"] = [1.0, 1.0, 1.0, alpha]

            # Checar imagem ORM (R=AO, G=Roughness, B=Metallic) ligada a Roughness/Metallic
            orm_img = _find_image_in_input(bsdf.inputs["Roughness"]) or _find_image_in_input(bsdf.inputs["Metallic"])
            if orm_img is not None:
                orm_tex = register_image(orm_img)
                pbr["metallicRoughnessTexture"] = {"index": orm_tex}
                pbr["metallicFactor"] = 1.0
                pbr["roughnessFactor"] = 1.0
                mat_dict["occlusionTexture"] = {"index": orm_tex, "strength": 0.65}
            else:
                pbr["metallicFactor"] = float(bsdf.inputs["Metallic"].default_value)
                pbr["roughnessFactor"] = float(bsdf.inputs["Roughness"].default_value)

            norm_tex = register_image(_find_image_in_input(bsdf.inputs["Normal"]))
            if norm_tex is not None:
                mat_dict["normalTexture"] = {"index": norm_tex, "scale": 1.0}

            if "Emission Color" in bsdf.inputs and "Emission Strength" in bsdf.inputs:
                ec = bsdf.inputs["Emission Color"].default_value
                es = float(bsdf.inputs["Emission Strength"].default_value)
                if es > 0.001 and (ec[0] > 0.001 or ec[1] > 0.001 or ec[2] > 0.001):
                    # Limita emissiveFactor glTF padrão em [0..1] (ou multiplica suavemente)
                    mat_dict["emissiveFactor"] = [
                        min(1.0, float(ec[0]) * es),
                        min(1.0, float(ec[1]) * es),
                        min(1.0, float(ec[2]) * es),
                    ]
        else:
            pbr["baseColorFactor"] = [0.75, 0.75, 0.75, 1.0]
            pbr["metallicFactor"] = 0.0
            pbr["roughnessFactor"] = 0.75

        if not bl_mat.use_backface_culling:
            mat_dict["doubleSided"] = True

        materials_json.append(mat_dict)
        return m_idx

    def build_mesh_json(obj, use_world_matrix):
        ev = obj.evaluated_get(depsgraph)
        me = ev.to_mesh()
        me.calc_loop_triangles()

        uv_layer = me.uv_layers.active.data if me.uv_layers.active else None
        col_attr = me.color_attributes.active_color if hasattr(me, "color_attributes") and me.color_attributes.active_color else None

        xform = obj.matrix_world if use_world_matrix else Matrix.Identity(4)
        rot_xform = xform.to_3x3()

        # Agrupar por material_index
        by_mat = {}
        for tri in me.loop_triangles:
            mi = tri.material_index
            if mi not in by_mat:
                by_mat[mi] = {"pos": [], "norm": [], "uv": [], "col": [], "idx": []}
            bucket = by_mat[mi]
            for li, vi in zip(tri.loops, tri.vertices):
                co = xform @ me.vertices[vi].co
                no = (rot_xform @ me.corner_normals[li].vector).normalized()
                bucket["pos"].append(_blender_pos_to_gltf(co))
                bucket["norm"].append(_blender_pos_to_gltf(no))
                if uv_layer is not None:
                    u, v = uv_layer[li].uv
                    bucket["uv"].append((float(u), float(1.0 - v)))
                if col_attr is not None:
                    if col_attr.domain == "CORNER":
                        c = col_attr.data[li].color
                    else:
                        c = col_attr.data[vi].color
                    bucket["col"].append((float(c[0]), float(c[1]), float(c[2]), float(c[3])))
                bucket["idx"].append(len(bucket["pos"]) - 1)

        primitives = []
        for slot_idx, bucket in sorted(by_mat.items()):
            if not bucket["idx"]:
                continue
            bl_mat = obj.material_slots[slot_idx].material if slot_idx < len(obj.material_slots) else None
            mat_idx = register_material(bl_mat)

            pos = bucket["pos"]
            count = len(pos)
            min_p = [min(p[k] for p in pos) for k in range(3)]
            max_p = [max(p[k] for p in pos) for k in range(3)]

            pos_b = b"".join(struct.pack("<3f", *p) for p in pos)
            norm_b = b"".join(struct.pack("<3f", *n) for n in bucket["norm"])
            idx_b = b"".join(struct.pack("<I", i) for i in bucket["idx"])

            bv_pos = append_bytes(pos_b, 34962)
            bv_norm = append_bytes(norm_b, 34962)
            bv_idx = append_bytes(idx_b, 34963)

            acc_pos = len(accessors)
            accessors.append({"bufferView": bv_pos, "componentType": 5126, "count": count, "type": "VEC3", "min": min_p, "max": max_p})
            acc_norm = len(accessors)
            accessors.append({"bufferView": bv_norm, "componentType": 5126, "count": count, "type": "VEC3"})
            acc_idx = len(accessors)
            accessors.append({"bufferView": bv_idx, "componentType": 5125, "count": len(bucket["idx"]), "type": "SCALAR"})

            attrs = {"POSITION": acc_pos, "NORMAL": acc_norm}
            if bucket["uv"]:
                uv_b = b"".join(struct.pack("<2f", *u) for u in bucket["uv"])
                bv_uv = append_bytes(uv_b, 34962)
                acc_uv = len(accessors)
                accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": count, "type": "VEC2"})
                attrs["TEXCOORD_0"] = acc_uv
            if bucket["col"]:
                col_b = b"".join(struct.pack("<4f", *c) for c in bucket["col"])
                bv_col = append_bytes(col_b, 34962)
                acc_col = len(accessors)
                accessors.append({"bufferView": bv_col, "componentType": 5126, "count": count, "type": "VEC4"})
                attrs["COLOR_0"] = acc_col

            primitives.append({"attributes": attrs, "indices": acc_idx, "material": mat_idx})

        ev.to_mesh_clear()
        if not primitives:
            return None
        m_id = len(meshes_json)
        meshes_json.append({"name": obj.name, "primitives": primitives})
        return m_id

    if not hierarchical:
        mesh_objects = [o for o in objects if o.type == "MESH"]
        for obj in mesh_objects:
            m_id = build_mesh_json(obj, use_world_matrix=True)
            if m_id is not None:
                nodes_json.append({"name": obj.name, "mesh": m_id})
        root_nodes = list(range(len(nodes_json)))
    else:
        node_idx_map = {}

        def export_node_rec(obj):
            if obj in node_idx_map:
                return node_idx_map[obj]
            nd = {"name": obj.name}
            # Transformação local convertida Blender -> glTF
            loc, rot, sca = obj.matrix_local.decompose()
            if loc.length > 1e-6:
                nd["translation"] = [round(loc.x, 6), round(loc.z, 6), round(-loc.y, 6)]
            if abs(rot.w - 1.0) > 1e-5 or abs(rot.x) > 1e-5 or abs(rot.y) > 1e-5 or abs(rot.z) > 1e-5:
                # q_gltf = (x, z, -y, w)
                nd["rotation"] = [round(rot.x, 6), round(rot.z, 6), round(-rot.y, 6), round(rot.w, 6)]
            if abs(sca.x - 1.0) > 1e-5 or abs(sca.y - 1.0) > 1e-5 or abs(sca.z - 1.0) > 1e-5:
                nd["scale"] = [round(sca.x, 6), round(sca.z, 6), round(sca.y, 6)]

            if obj.type == "MESH":
                m_id = build_mesh_json(obj, use_world_matrix=False)
                if m_id is not None:
                    nd["mesh"] = m_id

            ni = len(nodes_json)
            nodes_json.append(nd)
            node_idx_map[obj] = ni

            children_indices = []
            for ch in sorted(obj.children, key=lambda c: c.name):
                if ch in obj_set:
                    children_indices.append(export_node_rec(ch))
            if children_indices:
                nd["children"] = children_indices
            return ni

        roots = [o for o in objects if o.parent is None or o.parent not in obj_set]
        root_nodes = [export_node_rec(r) for r in sorted(roots, key=lambda o: o.name)]

    while len(bin_data) % 4 != 0:
        bin_data.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": f"Blender {bpy.app.version_string} Fortaleza 3D Architect Bridge"},
        "scene": 0,
        "scenes": [{"nodes": root_nodes}],
        "nodes": nodes_json,
        "meshes": meshes_json,
        "materials": materials_json,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_data)}],
    }
    if images_json:
        gltf["images"] = images_json
        gltf["textures"] = textures_json
        gltf["samplers"] = samplers_json

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    with open(filepath, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_data), 0x004E4942))
        f.write(bin_data)
    return {"bytes": total_len, "meshes": len(meshes_json), "materials": len(materials_json)}
