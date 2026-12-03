#!/usr/bin/env python3
"""
Construtor paramétrico de todos os 12 ativos 3D da Orla Beira-Mar no Blender 4.3.2.
Gera:
  - Arquivos editáveis `.blend` em `assets/3d/source/<categoria>/<nome>.blend`
  - Modelos `.glb` em `public/assets/models/<nome>.glb` via `gltf_bridge.py`

Convenções rígidas de eixos para Three.js (`+Y up` via `gltf_bridge.py`):
  - Piso/base: `min_z = 0.000` no Blender (`y = 0.000` no Three.js)
  - Fachadas frontais (edifícios, hotel, quiosque, feirinha, mercado): frente em `+Y` (vira `-Z` no Three.js)
  - Direção de movimento/proa/arco (veículos, Iracema Guardiã, jangada): frente em `+X` (vira `+X` no Three.js)

Uso:
  mkdir -p /tmp/blender_cfg
  BLENDER_USER_CONFIG=/tmp/blender_cfg blender --background --python tools/blender/build_assets.py
"""

import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(os.path.dirname(TOOLS_DIR))
TEX_DIR = os.path.join(ROOT_DIR, "assets", "3d", "textures")
SRC_DIR = os.path.join(ROOT_DIR, "assets", "3d", "source")
OUT_DIR = os.path.join(ROOT_DIR, "public", "assets", "models")

sys.path.insert(0, TOOLS_DIR)
from gltf_bridge import export_blender_to_glb


# ---------------------------------------------------------------------------
# Utilitários de cena, materiais PBR, bmesh, UV e modificadores
# ---------------------------------------------------------------------------

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def load_image_cached(filename, colorspace):
    path = os.path.join(TEX_DIR, filename)
    if not os.path.isfile(path):
        raise FileNotFoundError(f"Textura PBR ausente: {path}. Execute bake_textures.py antes.")
    for img in bpy.data.images:
        if os.path.abspath(bpy.path.abspath(img.filepath)) == os.path.abspath(path):
            img.colorspace_settings.name = colorspace
            return img
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = colorspace
    return img


def make_pbr_material(
    name,
    tex_prefix=None,
    use_base_tex=True,
    base_color=(0.8, 0.8, 0.8, 1.0),
    metallic=0.0,
    roughness=0.55,
    emission=None,
    emission_strength=0.0,
    alpha=1.0,
    double_sided=False,
    normal_strength=1.0,
):
    if name in bpy.data.materials:
        return bpy.data.materials[name]

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha

    if alpha < 0.999:
        mat.blend_method = "BLEND"

    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (emission[0], emission[1], emission[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if tex_prefix:
        if use_base_tex:
            img_base = load_image_cached(f"{tex_prefix}_base.png", "sRGB")
            n_base = nt.nodes.new("ShaderNodeTexImage")
            n_base.image = img_base
            n_base.location = (-360, 280)
            nt.links.new(n_base.outputs["Color"], bsdf.inputs["Base Color"])

        img_orm = load_image_cached(f"{tex_prefix}_orm.png", "Non-Color")
        n_orm = nt.nodes.new("ShaderNodeTexImage")
        n_orm.image = img_orm
        n_orm.location = (-360, 0)
        # Conexão direta para o gltf_bridge exportar metallicRoughnessTexture + occlusionTexture
        nt.links.new(n_orm.outputs["Color"], bsdf.inputs["Roughness"])

        img_norm = load_image_cached(f"{tex_prefix}_normal.png", "Non-Color")
        n_norm = nt.nodes.new("ShaderNodeTexImage")
        n_norm.image = img_norm
        n_norm.location = (-560, -280)
        n_nmap = nt.nodes.new("ShaderNodeNormalMap")
        n_nmap.inputs["Strength"].default_value = normal_strength
        n_nmap.location = (-260, -280)
        nt.links.new(n_norm.outputs["Color"], n_nmap.inputs["Color"])
        nt.links.new(n_nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def apply_box_uv(bm, uv_scale=0.35):
    """Projeção UV cúbica determinística em todas as faces do BMesh."""
    uv_layer = bm.loops.layers.uv.verify()
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * uv_scale, co.y * uv_scale
            elif ax >= ay and ax >= az:
                u, v = co.y * uv_scale, co.z * uv_scale
            else:
                u, v = co.x * uv_scale, co.z * uv_scale
            loop[uv_layer].uv = (u, v)


def apply_cylindrical_uv(bm, center_xy=(0.0, 0.0), u_repeat=1.0, v_scale=0.35):
    """Projeção UV cilíndrica contínua para troncos e torres."""
    uv_layer = bm.loops.layers.uv.verify()
    cx, cy = center_xy
    for f in bm.faces:
        coords = [l.vert.co for l in f.loops]
        angs = [math.atan2(c.y - cy, c.x - cx) for c in coords]
        # Corrige salto de costura (-pi / +pi) dentro da mesma face
        ref = angs[0]
        for loop, c, a in zip(f.loops, coords, angs):
            da = a - ref
            if da > math.pi:
                a -= 2.0 * math.pi
            elif da < -math.pi:
                a += 2.0 * math.pi
            u = ((a + math.pi) / (2.0 * math.pi)) * u_repeat
            v = c.z * v_scale
            loop[uv_layer].uv = (u, v)


def finalize_bmesh_object(
    name,
    bm,
    materials,
    parent=None,
    location=(0.0, 0.0, 0.0),
    bevel_width=0.0,
    bevel_segments=1,
    weighted_normal=False,
    uv_scale=0.35,
    preserve_uv=False,
    smooth=True,
):
    if not preserve_uv:
        apply_box_uv(bm, uv_scale=uv_scale)
    else:
        bm.loops.layers.uv.verify()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()

    for m in materials:
        me.materials.append(m)
    for poly in me.polygons:
        poly.use_smooth = smooth

    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    obj.location = location

    if bevel_width > 0.0:
        bmod = obj.modifiers.new("Bevel", "BEVEL")
        bmod.width = bevel_width
        bmod.segments = bevel_segments
        bmod.limit_method = "ANGLE"
        bmod.angle_limit = math.radians(38.0)
        bmod.harden_normals = False

    if weighted_normal:
        wn = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        wn.keep_sharp = True

    return obj


def add_box(bm, center, size, mat_idx=0, rot_euler=None):
    sx, sy, sz = size
    m = Matrix.Translation(Vector(center))
    if rot_euler is not None:
        m = m @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    m = m @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            f.material_index = mat_idx
    return ret["verts"]


def add_cyl(bm, p0, p1, r0, r1, segs=12, mat_idx=0, cap_ends=True):
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = dv.length
    if length < 1e-6:
        return []
    mid = (v0 + v1) * 0.5
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(dv.normalized())
    m = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=segs,
        radius1=r0,
        radius2=r1,
        depth=length,
        matrix=m,
    )
    verts = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            f.material_index = mat_idx
    return ret["verts"]


def add_loft(bm, rings, mat_idx=0, cap_start=True, cap_end=True):
    """Cria tubo orgânico conectando uma sequência de anéis de mesmo tamanho."""
    if len(rings) < 2:
        return
    n_seg = len(rings[0])
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    for r_idx in range(len(bm_rings) - 1):
        ra = bm_rings[r_idx]
        rb = bm_rings[r_idx + 1]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            f = bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))
            f.material_index = mat_idx
    if cap_start:
        f = bm.faces.new(list(reversed(bm_rings[0])))
        f.material_index = mat_idx
    if cap_end:
        f = bm.faces.new(bm_rings[-1])
        f.material_index = mat_idx


def make_ring_pts(center, radius_x, radius_y, segs=12, rot_z=0.0, tilt_y=0.0):
    cx, cy, cz = center
    pts = []
    rot = Euler((0.0, tilt_y, rot_z), "XYZ").to_matrix()
    for i in range(segs):
        a = (i / segs) * 2.0 * math.pi
        local = Vector((math.cos(a) * radius_x, math.sin(a) * radius_y, 0.0))
        wp = Vector((cx, cy, cz)) + rot @ local
        pts.append((wp.x, wp.y, wp.z))
    return pts


def ensure_ground_z0(objs):
    """Garante precisão milimétrica com o ponto mais baixo em z = 0.000."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    min_z = 1e9
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(depsgraph)
        me = ev.to_mesh()
        mw = o.matrix_world
        for v in me.vertices:
            wz = (mw @ v.co).z
            if wz < min_z:
                min_z = wz
        ev.to_mesh_clear()
    if abs(min_z) > 1e-4 and min_z < 1e8:
        for o in objs:
            if o.parent is None:
                o.location.z -= min_z


def save_blend_and_export(rel_blend_path, glb_name, objects=None, hierarchical=False, strip_wheel_suffix=False):
    blend_path = os.path.join(SRC_DIR, rel_blend_path)
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    glb_path = os.path.join(OUT_DIR, glb_name)
    res = export_blender_to_glb(glb_path, objects=objects, hierarchical=hierarchical)
    if strip_wheel_suffix:
        normalize_wheel_names_in_glb(glb_path)
    print(f"Built {glb_name} ({res['bytes']} bytes, {res['meshes']} meshes, {res['materials']} mats) <- {rel_blend_path}")


def normalize_wheel_names_in_glb(glb_path):
    """Remove sufixo `.001`/`.002` do Blender em nós `Wheel_*` no JSON glTF 2.0."""
    import json, re, struct
    with open(glb_path, "rb") as f:
        data = f.read()
    magic, version, total_len = struct.unpack_from("<III", data, 0)
    json_len, json_type = struct.unpack_from("<II", data, 12)
    json_raw = data[20 : 20 + json_len]
    rest = data[20 + json_len :]
    gltf = json.loads(json_raw.decode("utf-8"))
    for node in gltf.get("nodes", []):
        name = node.get("name", "")
        if name.startswith("Wheel_"):
            node["name"] = re.sub(r"\.\d{3}$", "", name)
    new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(new_json) % 4 != 0:
        new_json += b" "
    new_total = 12 + 8 + len(new_json) + len(rest)
    with open(glb_path, "wb") as f:
        f.write(struct.pack("<III", magic, version, new_total))
        f.write(struct.pack("<II", len(new_json), json_type))
        f.write(new_json)
        f.write(rest)


# ---------------------------------------------------------------------------
# Materiais compartilhados
# ---------------------------------------------------------------------------

def get_building_materials():
    m_facade = make_pbr_material("FachadaMeireles", "fachada_meireles", roughness=0.56, normal_strength=0.9)
    m_concrete = make_pbr_material("ConcretoAparente", "concreto_aparente", roughness=0.82, normal_strength=0.95)
    m_wood = make_pbr_material("MadeiraBrise", "madeira_brise", roughness=0.64, normal_strength=1.1)
    m_alu = make_pbr_material("AluminioEscuro", base_color=(0.14, 0.16, 0.19, 1.0), metallic=0.82, roughness=0.32)
    m_glass = make_pbr_material(
        "VidroVaranda", base_color=(0.13, 0.28, 0.36, 0.56), metallic=0.20, roughness=0.09, alpha=0.56, double_sided=True
    )
    m_win_dark = make_pbr_material("JanelaApagada", base_color=(0.07, 0.13, 0.18, 1.0), metallic=0.25, roughness=0.11)
    m_win_warm = make_pbr_material(
        "JanelaAcesaQuente",
        base_color=(0.98, 0.80, 0.48, 1.0),
        roughness=0.22,
        emission=(1.0, 0.74, 0.36),
        emission_strength=0.82,
    )
    m_win_cool = make_pbr_material(
        "JanelaAcesaNeutra",
        base_color=(0.74, 0.90, 0.98, 1.0),
        roughness=0.20,
        emission=(0.62, 0.84, 1.0),
        emission_strength=0.62,
    )
    m_shrub = make_pbr_material("FolhagemJardim", base_color=(0.14, 0.36, 0.17, 1.0), roughness=0.78)
    return [m_facade, m_concrete, m_wood, m_alu, m_glass, m_win_dark, m_win_warm, m_win_cool, m_shrub]


# ---------------------------------------------------------------------------
# 1. edificio_orla_luxo.glb (Torre Tipo A Meireles ~44m, frente +Y)
# ---------------------------------------------------------------------------

def build_edificio_orla_luxo():
    reset_scene()
    mats = get_building_materials()
    # Índices: 0=facade, 1=concrete, 2=wood, 3=alu, 4=glass, 5=win_dark, 6=win_warm, 7=win_cool, 8=shrub
    bm_struct = bmesh.new()
    bm_vaos = bmesh.new()
    rng = random.Random(2026)

    # Calçada / embasamento de base (z=0..0.28)
    add_box(bm_struct, (0.0, 0.0, 0.14), (16.4, 15.2, 0.28), mat_idx=1)

    # Embasamento / pilotis (z=0.28..3.8)
    add_box(bm_struct, (0.0, -0.4, 2.04), (13.4, 11.2, 3.52), mat_idx=1)
    # Lobby iluminado frontal (+Y)
    add_box(bm_vaos, (0.0, 5.25, 1.95), (5.4, 0.25, 3.2), mat_idx=6)
    add_box(bm_struct, (0.0, 5.55, 3.65), (6.4, 1.6, 0.24), mat_idx=1)  # Marquise entrada
    for px in (-5.6, -2.9, 2.9, 5.6):
        add_box(bm_struct, (px, 5.4, 2.04), (0.55, 0.55, 3.52), mat_idx=1)

    # Guarita frontal (+Y) e gradil perimetral
    add_box(bm_struct, (-4.3, 6.65, 1.55), (2.2, 1.6, 2.5), mat_idx=1)
    add_box(bm_vaos, (-4.3, 7.46, 1.80), (1.7, 0.10, 1.05), mat_idx=6)
    add_box(bm_struct, (-4.3, 6.75, 2.90), (2.7, 2.0, 0.20), mat_idx=3)
    # Rampa de garagem na lateral esquerda (-X)
    add_box(bm_struct, (-7.25, 1.2, 0.65), (1.7, 6.8, 0.25), mat_idx=1, rot_euler=(math.radians(11.0), 0.0, 0.0))
    # Gradil metálico frontal em +Y
    add_box(bm_vaos, (1.6, 7.35, 1.48), (8.6, 0.08, 0.08), mat_idx=3)
    add_box(bm_vaos, (1.6, 7.35, 0.72), (8.6, 0.08, 0.08), mat_idx=3)
    for gx in (-2.4, -0.8, 0.8, 2.4, 4.0, 5.6):
        add_box(bm_vaos, (gx, 7.35, 0.92), (0.09, 0.09, 1.35), mat_idx=3)

    # Jardineiras com arbustos frontais
    for jx in (3.6, -1.6):
        add_box(bm_struct, (jx, 6.7, 0.52), (3.1, 0.9, 0.48), mat_idx=1)
        add_box(bm_vaos, (jx, 6.7, 0.92), (2.7, 0.62, 0.45), mat_idx=8)

    # 14 pavimentos tipo (z=3.8 .. 40.2, pé-direito 2.60)
    floors = 14
    fh = 2.60
    z0 = 3.80
    for fl in range(floors):
        zb = z0 + fl * fh
        zc = zb + fh * 0.5
        # Núcleo recuado (1.4m de recuo para varandas frontais e laterais)
        add_box(bm_struct, (0.0, -0.5, zc), (12.8, 10.6, fh - 0.22), mat_idx=0)
        # Laje de varanda com balanço real
        add_box(bm_struct, (0.0, 0.15, zb + fh - 0.11), (15.4, 13.6, 0.22), mat_idx=1)

        # Guarda-corpos de vidro + corrimão metálico (frente +Y e laterais ±X) — sem Bevel para otimizar tris
        add_box(bm_vaos, (0.0, 6.86, zb + 0.58), (15.1, 0.06, 0.95), mat_idx=4)
        add_box(bm_vaos, (0.0, 6.86, zb + 1.08), (15.25, 0.10, 0.07), mat_idx=3)
        for sx in (-7.62, 7.62):
            add_box(bm_vaos, (sx, 3.6, zb + 0.58), (0.06, 6.5, 0.95), mat_idx=4)
            add_box(bm_vaos, (sx, 3.6, zb + 1.08), (0.10, 6.55, 0.07), mat_idx=3)

        # Vãos envidraçados recuados na fachada frontal (+Y) e traseira (-Y)
        for wx in (-4.4, -1.6, 1.6, 4.4):
            r = rng.random()
            wmat = 6 if r < 0.24 else (7 if r < 0.35 else 5)
            add_box(bm_vaos, (wx, 4.84, zc - 0.04), (2.2, 0.08, 1.85), mat_idx=wmat)
            add_box(bm_vaos, (wx, 4.89, zc - 0.04), (0.08, 0.08, 1.85), mat_idx=3)
            r2 = rng.random()
            wmat2 = 6 if r2 < 0.20 else (7 if r2 < 0.30 else 5)
            add_box(bm_vaos, (wx, -5.82, zc + 0.1), (1.9, 0.08, 1.35), mat_idx=wmat2)

        # Janelas laterais recuadas
        for side_x in (-6.42, 6.42):
            for wy in (-2.8, 0.4):
                r3 = rng.random()
                wmat3 = 6 if r3 < 0.22 else (7 if r3 < 0.33 else 5)
                add_box(bm_vaos, (side_x, wy, zc + 0.08), (0.08, 2.0, 1.4), mat_idx=wmat3)

    # Brises verticais contínuos nas laterais frontais e entre suítes
    h_brise = floors * fh
    z_brise = z0 + h_brise * 0.5
    for bx in (-7.55, -0.05, 7.55):
        by = 6.72 if abs(bx) < 1.0 else 0.0
        add_box(bm_struct, (bx, by, z_brise), (0.18, 0.42, h_brise), mat_idx=2)

    # Coroamento e recuo técnico na cobertura (z=40.2..44.0)
    z_top = z0 + floors * fh
    add_box(bm_struct, (0.0, 0.15, z_top + 0.55), (15.4, 13.6, 1.10), mat_idx=1)
    add_box(bm_struct, (0.0, -1.2, z_top + 2.15), (7.6, 6.2, 2.50), mat_idx=1)
    add_box(bm_vaos, (0.0, -1.2, z_top + 3.55), (5.2, 4.4, 0.55), mat_idx=3)
    add_box(bm_vaos, (0.0, 1.95, z_top + 2.15), (5.8, 0.22, 1.40), mat_idx=2)

    obj_struct = finalize_bmesh_object(
        "EdificioOrlaLuxo_Estrutura",
        bm_struct,
        mats,
        bevel_width=0.035,
        bevel_segments=1,
        weighted_normal=True,
        uv_scale=0.32,
    )
    obj_vaos = finalize_bmesh_object(
        "EdificioOrlaLuxo_Vaos",
        bm_vaos,
        mats,
        bevel_width=0.0,
        uv_scale=0.45,
    )
    ensure_ground_z0([obj_struct, obj_vaos])
    save_blend_and_export("buildings/edificio_orla_luxo.blend", "edificio_orla_luxo.glb", [obj_struct, obj_vaos])


# ---------------------------------------------------------------------------
# 2. edificio_orla_var2.glb (Torre Tipo B Volta da Jurema ~38m, frente +Y)
# ---------------------------------------------------------------------------

def build_edificio_orla_var2():
    reset_scene()
    mats = get_building_materials()
    bm_struct = bmesh.new()
    bm_vaos = bmesh.new()
    rng = random.Random(3037)

    # Base em L / chanfrada (z=0..3.6)
    add_box(bm_struct, (0.0, 0.0, 0.14), (15.8, 14.6, 0.28), mat_idx=1)
    add_box(bm_struct, (0.0, -0.3, 1.88), (13.2, 11.4, 3.48), mat_idx=1)
    add_box(bm_struct, (1.2, 6.2, 3.25), (6.6, 2.2, 0.35), mat_idx=2)
    add_box(bm_vaos, (1.2, 5.4, 1.75), (4.6, 0.22, 3.0), mat_idx=6)
    add_box(bm_struct, (-3.6, 6.2, 1.50), (2.4, 1.5, 2.4), mat_idx=1)
    add_box(bm_vaos, (-3.6, 6.96, 1.75), (1.6, 0.08, 0.9), mat_idx=7)
    add_box(bm_struct, (4.8, 6.6, 0.50), (3.4, 1.1, 0.45), mat_idx=1)
    add_box(bm_vaos, (4.8, 6.6, 0.88), (3.0, 0.72, 0.42), mat_idx=8)

    # 12 pavimentos com planta em L escalonada (ala frontal 12 pavs, ala posterior 9 pavs)
    fh = 2.62
    z0 = 3.62
    for fl in range(12):
        zb = z0 + fl * fh
        zc = zb + fh * 0.5
        add_box(bm_struct, (0.0, 1.8, zc), (13.4, 7.0, fh - 0.22), mat_idx=0)
        add_box(bm_struct, (0.0, 2.4, zb + fh - 0.11), (15.4, 8.6, 0.22), mat_idx=1)
        add_box(bm_vaos, (0.0, 6.66, zb + 0.58), (15.1, 0.06, 0.92), mat_idx=4)
        add_box(bm_vaos, (0.0, 6.66, zb + 1.06), (15.25, 0.10, 0.07), mat_idx=3)

        # Brises horizontais amadeirados nas extremidades
        add_box(bm_vaos, (-5.8, 6.60, zb + 1.95), (2.8, 0.35, 0.28), mat_idx=2)
        add_box(bm_vaos, (5.8, 6.60, zb + 1.95), (2.8, 0.35, 0.28), mat_idx=2)

        # Janelas frente (+Y) e laterais (±X)
        for wx in (-4.2, -1.4, 1.4, 4.2):
            r = rng.random()
            wmat = 6 if r < 0.22 else (7 if r < 0.34 else 5)
            add_box(bm_vaos, (wx, 5.32, zc - 0.03), (2.1, 0.08, 1.85), mat_idx=wmat)
        for sx in (-6.72, 6.72):
            wmat_s = 6 if rng.random() < 0.24 else 5
            add_box(bm_vaos, (sx, 2.1, zc + 0.05), (0.08, 2.2, 1.4), mat_idx=wmat_s)

        if fl < 9:
            add_box(bm_struct, (2.4, -3.6, zc), (9.4, 5.4, fh - 0.22), mat_idx=0)
            add_box(bm_struct, (2.4, -3.6, zb + fh - 0.11), (10.4, 6.2, 0.22), mat_idx=1)
            for wx in (-0.4, 4.8):
                wmat2 = 6 if rng.random() < 0.20 else 5
                add_box(bm_vaos, (wx, -6.32, zc), (2.0, 0.08, 1.45), mat_idx=wmat2)
            # Janela lateral da ala posterior (-X em x=-2.32)
            wmat_b = 6 if rng.random() < 0.22 else 5
            add_box(bm_vaos, (-2.32, -3.6, zc), (0.08, 1.8, 1.35), mat_idx=wmat_b)
        else:
            # Janelas na face sul exposta da ala principal (pavs 9..11)
            for wx in (-3.6, 0.0, 3.6):
                wmat3 = 6 if rng.random() < 0.24 else 5
                add_box(bm_vaos, (wx, -1.72, zc), (2.1, 0.08, 1.45), mat_idx=wmat3)

    # Terraço intermediário no 9º andar
    z_mid = z0 + 9 * fh
    add_box(bm_vaos, (2.4, -3.6, z_mid + 0.48), (9.6, 5.6, 0.65), mat_idx=8)

    # Cobertura com pérgola iluminada sutilmente (z = 35.06..38.0)
    z_top = z0 + 12 * fh
    add_box(bm_struct, (0.0, 2.4, z_top + 0.45), (15.4, 8.6, 0.90), mat_idx=1)
    add_box(bm_vaos, (0.0, 2.0, z_top + 1.85), (11.0, 5.4, 0.18), mat_idx=3)
    for px in range(-5, 6, 2):
        add_box(bm_vaos, (float(px), 2.0, z_top + 1.98), (0.18, 5.8, 0.22), mat_idx=2)
    for colx in (-5.0, 0.0, 5.0):
        for coly in (-0.4, 4.4):
            add_box(bm_struct, (colx, coly, z_top + 1.15), (0.28, 0.28, 1.40), mat_idx=1)
    add_box(bm_vaos, (0.0, 2.0, z_top + 1.72), (8.0, 3.6, 0.10), mat_idx=6)
    add_box(bm_struct, (0.0, 0.4, z_top + 1.70), (4.6, 3.2, 2.40), mat_idx=1)

    obj_struct = finalize_bmesh_object(
        "EdificioOrlaVar2_Estrutura",
        bm_struct,
        mats,
        bevel_width=0.035,
        bevel_segments=1,
        weighted_normal=True,
        uv_scale=0.32,
    )
    obj_vaos = finalize_bmesh_object("EdificioOrlaVar2_Vaos", bm_vaos, mats, bevel_width=0.0, uv_scale=0.45)
    ensure_ground_z0([obj_struct, obj_vaos])
    save_blend_and_export("buildings/edificio_orla_var2.blend", "edificio_orla_var2.glb", [obj_struct, obj_vaos])


# ---------------------------------------------------------------------------
# 3. hotel_beira_mar.glb (Hotel Orla ~34m com porte-cochère e varandas anguladas)
# ---------------------------------------------------------------------------

def build_hotel_beira_mar():
    reset_scene()
    mats = get_building_materials()
    m_pool = make_pbr_material(
        "PiscinaTurquesa",
        base_color=(0.12, 0.72, 0.85, 1.0),
        roughness=0.12,
        emission=(0.08, 0.55, 0.72),
        emission_strength=0.45,
    )
    mats.append(m_pool)  # índice 9
    bm_struct = bmesh.new()
    bm_vaos = bmesh.new()
    rng = random.Random(4049)

    # Piso térreo e embasamento em pé-direito duplo (z=0..5.4)
    add_box(bm_struct, (0.0, 0.0, 0.14), (18.4, 16.4, 0.28), mat_idx=1)
    add_box(bm_struct, (0.0, -0.8, 2.84), (16.4, 12.2, 5.12), mat_idx=1)
    add_box(bm_vaos, (0.0, 5.35, 2.65), (12.8, 0.18, 4.6), mat_idx=6)
    for lx in (-4.4, 0.0, 4.4):
        add_box(bm_vaos, (lx, 5.45, 2.65), (0.36, 0.36, 4.8), mat_idx=3)

    # Porte-cochère / marquise em balanço marcante (+Y)
    add_box(bm_struct, (0.0, 6.8, 4.75), (10.4, 4.2, 0.38), mat_idx=1)
    add_box(bm_vaos, (0.0, 6.8, 4.52), (9.8, 3.8, 0.12), mat_idx=2)
    add_box(bm_vaos, (0.0, 6.8, 4.44), (7.6, 2.6, 0.06), mat_idx=6)
    for px in (-4.5, 4.5):
        add_box(bm_vaos, (px, 8.1, 2.35), (0.34, 0.34, 4.5), mat_idx=3)
    for jx in (-6.8, 6.8):
        add_box(bm_struct, (jx, 6.5, 0.55), (2.6, 1.4, 0.52), mat_idx=1)
        add_box(bm_vaos, (jx, 6.5, 0.98), (2.2, 1.0, 0.45), mat_idx=8)

    # 9 pavimentos hoteleiros (z=5.4..30.6, pé-direito 2.80) com varandas anguladas
    fh = 2.80
    z0 = 5.40
    for fl in range(9):
        zb = z0 + fl * fh
        zc = zb + fh * 0.5
        add_box(bm_struct, (0.0, -0.6, zc), (15.8, 11.0, fh - 0.20), mat_idx=0)
        add_box(bm_struct, (0.0, -0.1, zb + fh - 0.10), (17.2, 12.6, 0.20), mat_idx=1)

        for idx_b, bx in enumerate((-5.4, -1.8, 1.8, 5.4)):
            ang = math.radians(18.0 if idx_b % 2 == 0 else -18.0)
            add_box(bm_struct, (bx, 5.85, zb + fh - 0.10), (3.4, 2.2, 0.20), mat_idx=1, rot_euler=(0.0, 0.0, ang))
            add_box(bm_vaos, (bx, 6.75, zb + 0.55), (3.2, 0.06, 0.90), mat_idx=4, rot_euler=(0.0, 0.0, ang))
            add_box(bm_vaos, (bx, 6.75, zb + 1.02), (3.25, 0.09, 0.06), mat_idx=3, rot_euler=(0.0, 0.0, ang))

            r = rng.random()
            wmat = 6 if r < 0.28 else (7 if r < 0.40 else 5)
            add_box(bm_vaos, (bx, 4.92, zc - 0.02), (2.4, 0.08, 1.90), mat_idx=wmat)

        # Janelas traseiras (-Y) e laterais (±X)
        for wx in (-5.2, -1.8, 1.8, 5.2):
            wmat2 = 6 if rng.random() < 0.25 else 5
            add_box(bm_vaos, (wx, -6.12, zc), (2.2, 0.08, 1.5), mat_idx=wmat2)
        for sx in (-7.92, 7.92):
            for wy in (-3.2, 1.4):
                wmat_s = 6 if rng.random() < 0.22 else 5
                add_box(bm_vaos, (sx, wy, zc), (0.08, 2.4, 1.5), mat_idx=wmat_s)

    # Rooftop / terraço com piscina iluminada (z=30.6..34.0)
    z_top = z0 + 9 * fh
    add_box(bm_struct, (0.0, -0.1, z_top + 0.45), (17.2, 12.6, 0.90), mat_idx=1)
    add_box(bm_vaos, (0.0, 2.5, z_top + 0.92), (10.5, 4.6, 0.12), mat_idx=2)
    add_box(bm_vaos, (0.0, 2.6, z_top + 0.99), (6.4, 2.6, 0.08), mat_idx=9)
    add_box(bm_vaos, (0.0, 6.1, z_top + 1.35), (17.0, 0.06, 0.95), mat_idx=4)
    add_box(bm_struct, (0.0, -3.2, z_top + 1.95), (9.2, 4.2, 2.60), mat_idx=1)

    obj_struct = finalize_bmesh_object(
        "HotelBeiraMar_Estrutura",
        bm_struct,
        mats,
        bevel_width=0.035,
        bevel_segments=1,
        weighted_normal=True,
        uv_scale=0.30,
    )
    obj_vaos = finalize_bmesh_object("HotelBeiraMar_Vaos", bm_vaos, mats, bevel_width=0.0, uv_scale=0.45)
    ensure_ground_z0([obj_struct, obj_vaos])
    save_blend_and_export("buildings/hotel_beira_mar.blend", "hotel_beira_mar.glb", [obj_struct, obj_vaos])


# ---------------------------------------------------------------------------
# 4. coqueiro_fortaleza.glb (Coqueiro orgânico cearense via Bézier, ~8.3m)
# ---------------------------------------------------------------------------

def cubic_bezier(p0, p1, p2, p3, t):
    u = 1.0 - t
    return p0 * (u * u * u) + p1 * (3.0 * u * u * t) + p2 * (3.0 * u * t * t) + p3 * (t * t * t)


def build_coqueiro_fortaleza():
    reset_scene()
    m_trunk = make_pbr_material("CoqueiroCasca", "coqueiro_casca", roughness=0.90, normal_strength=1.4)
    m_sheath = make_pbr_material("BainhaFibrosa", base_color=(0.28, 0.21, 0.14, 1.0), roughness=0.92)
    m_frond_green = make_pbr_material("PalmaVerde", base_color=(0.14, 0.42, 0.15, 1.0), roughness=0.62, double_sided=True)
    m_frond_dry = make_pbr_material("PalmaSeca", base_color=(0.45, 0.30, 0.14, 1.0), roughness=0.86, double_sided=True)
    m_coconut = make_pbr_material("CocoCacho", base_color=(0.24, 0.46, 0.14, 1.0), roughness=0.45)
    mats = [m_trunk, m_sheath, m_frond_green, m_frond_dry, m_coconut]

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # Curva Bézier do tronco (inclinado pelo vento alísio)
    p0 = Vector((0.0, 0.0, 0.0))
    p1 = Vector((0.18, 0.05, 2.3))
    p2 = Vector((0.78, 0.14, 5.1))
    p3 = Vector((1.18, 0.22, 7.15))

    trunk_segs = 18
    ring_sides = 11
    trunk_rings = []
    for i in range(trunk_segs + 1):
        t = i / trunk_segs
        pt = cubic_bezier(p0, p1, p2, p3, t)
        # Raiz alargada perto do chão + ritmo anelar
        flare = 0.16 * math.exp(-t * 14.0)
        ring_pulse = 0.014 * math.sin(t * math.pi * 26.0)
        rad = 0.21 * (1.0 - 0.38 * t) + flare + ring_pulse
        trunk_rings.append(make_ring_pts((pt.x, pt.y, pt.z), rad, rad * 0.96, segs=ring_sides))

    add_loft(bm, trunk_rings, mat_idx=0, cap_start=True, cap_end=True)
    apply_cylindrical_uv(bm, center_xy=(0.5, 0.1), u_repeat=1.0, v_scale=0.65)

    crown = p3

    # Bainha fibrosa envolvendo o topo do tronco
    sheath_rings = [
        make_ring_pts((crown.x - 0.04, crown.y, crown.z - 0.38), 0.20, 0.20, segs=10),
        make_ring_pts((crown.x, crown.y, crown.z + 0.02), 0.25, 0.25, segs=10),
        make_ring_pts((crown.x + 0.03, crown.y, crown.z + 0.36), 0.14, 0.14, segs=10),
    ]
    add_loft(bm, sheath_rings, mat_idx=1, cap_start=True, cap_end=True)

    # Cachos de coco (9 cocos agrupados sob a bainha)
    for ci in range(9):
        ang = (ci / 9.0) * 2.0 * math.pi + 0.25
        dist = 0.24 + (ci % 2) * 0.05
        cx = crown.x + math.cos(ang) * dist
        cy = crown.y + math.sin(ang) * dist
        cz = crown.z - 0.10 - (ci % 3) * 0.06
        m_c = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((0.115, 0.115, 0.14, 1.0))
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=m_c)
        cverts = set(ret["verts"])
        for f in bm.faces:
            if all(v in cverts for v in f.verts):
                f.material_index = 4
                for l in f.loops:
                    l[uv_layer].uv = (0.5, 0.5)

    def add_palm_frond(azim, elev_deg, droop, length, width, mat_idx, segs_len=11):
        dir_xy = Vector((math.cos(azim), math.sin(azim), 0.0))
        side_xy = Vector((-math.sin(azim), math.cos(azim), 0.0))
        elev = math.radians(elev_deg)
        base = crown + Vector((0.0, 0.0, 0.18))

        spine_pts = []
        for s in range(segs_len + 1):
            u = s / segs_len
            reach = length * u
            z_off = math.sin(elev) * reach - droop * (u * u * 1.18)
            pos = base + dir_xy * (math.cos(elev) * reach) + Vector((0.0, 0.0, z_off))
            spine_pts.append(pos)

        # Fita com folíolos entalhados em triângulos pontudos independentes por segmento
        for s in range(segs_len):
            u0 = s / segs_len
            u1 = (s + 1) / segs_len
            p_a = spine_pts[s]
            p_b = spine_pts[s + 1]
            p_mid = p_a.lerp(p_b, 0.55)
            tang = (p_b - p_a).normalized()
            up_v = side_xy.cross(tang).normalized()

            env = math.sin(max(0.08, (u0 + u1) * 0.5) * math.pi * 0.94)
            w_tip = width * env * (1.0 - 0.12 * u0)
            drop_v = up_v * (w_tip * 0.36)
            sweep = tang * (length / segs_len * 0.95)
            p_end_l = p_a.lerp(p_b, 0.62)

            # Ráquis central fino + pares de folíolos delgados e plumosos
            vc0 = bm.verts.new(p_a)
            vc1 = bm.verts.new(p_b)
            vl_root = bm.verts.new(p_a - side_xy * 0.025)
            vr_root = bm.verts.new(p_a + side_xy * 0.025)
            vl_tip = bm.verts.new(p_mid - side_xy * w_tip - drop_v + sweep)
            vr_tip = bm.verts.new(p_mid + side_xy * w_tip - drop_v + sweep)
            vl_end = bm.verts.new(p_end_l - side_xy * 0.025)
            vr_end = bm.verts.new(p_end_l + side_xy * 0.025)
            vl_next = bm.verts.new(p_b - side_xy * 0.022)
            vr_next = bm.verts.new(p_b + side_xy * 0.022)

            for face_v in (
                (vl_root, vl_end, vl_tip),
                (vr_root, vr_tip, vr_end),
                (vc0, vc1, vl_next, vl_root),
                (vc0, vr_root, vr_next, vc1),
            ):
                f = bm.faces.new(face_v)
                f.material_index = mat_idx
                for l in f.loops:
                    l[uv_layer].uv = (u0, 0.5)

    rng = random.Random(77)
    # 3 folhas secas inferiores pendentes (marrons)
    for i in range(3):
        az = (i / 3.0) * 2.0 * math.pi + 0.45 + rng.uniform(-0.2, 0.2)
        add_palm_frond(az, elev_deg=-10.0, droop=2.05, length=2.35, width=0.44, mat_idx=3, segs_len=10)

    # 13 palmas verdes irregulares (8 externas + 5 internas erguidas)
    for i in range(8):
        az = (i / 8.0) * 2.0 * math.pi + rng.uniform(-0.18, 0.18)
        add_palm_frond(
            az,
            elev_deg=18.0 + rng.uniform(-5, 6),
            droop=1.70 + rng.uniform(-0.2, 0.25),
            length=2.95 + rng.uniform(-0.2, 0.25),
            width=0.50,
            mat_idx=2,
            segs_len=12,
        )
    for i in range(5):
        az = (i / 5.0) * 2.0 * math.pi + 0.35 + rng.uniform(-0.2, 0.2)
        add_palm_frond(
            az,
            elev_deg=44.0 + rng.uniform(-5, 7),
            droop=1.28 + rng.uniform(-0.15, 0.2),
            length=2.45 + rng.uniform(-0.15, 0.2),
            width=0.44,
            mat_idx=2,
            segs_len=11,
        )

    obj = finalize_bmesh_object(
        "CoqueiroFortaleza",
        bm,
        mats,
        preserve_uv=True,
        smooth=True,
    )
    ensure_ground_z0([obj])
    save_blend_and_export("vegetation/coqueiro_fortaleza.blend", "coqueiro_fortaleza.glb", [obj])


# ---------------------------------------------------------------------------
# 5. quiosque_orla.glb (Quiosque Padronizado Nova Beira-Mar SEINF, frente +Y)
# ---------------------------------------------------------------------------

def build_quiosque_orla():
    reset_scene()
    m_conc = make_pbr_material("ConcretoQuiosque", "concreto_aparente", roughness=0.80, normal_strength=1.0)
    m_wood = make_pbr_material("MadeiraQuiosque", "madeira_brise", roughness=0.62, normal_strength=1.1)
    m_alu = make_pbr_material("MetalQuiosque", base_color=(0.15, 0.17, 0.19, 1.0), metallic=0.84, roughness=0.30)
    m_light = make_pbr_material(
        "BalcaoLuzQuente",
        base_color=(1.0, 0.88, 0.66, 1.0),
        roughness=0.25,
        emission=(1.0, 0.78, 0.40),
        emission_strength=0.95,
    )
    m_umb = make_pbr_material("GuardaSolBege", base_color=(0.91, 0.88, 0.81, 1.0), roughness=0.68, double_sided=True)
    m_menu = make_pbr_material(
        "PlacaCardapio",
        base_color=(0.12, 0.20, 0.24, 1.0),
        roughness=0.40,
        emission=(0.85, 0.90, 0.82),
        emission_strength=0.28,
    )
    m_bin = make_pbr_material("LixeiraSeletiva", base_color=(0.14, 0.45, 0.28, 1.0), roughness=0.45)
    m_shrub = make_pbr_material("CanteiroQuiosque", base_color=(0.15, 0.39, 0.18, 1.0), roughness=0.82)
    mats = [m_conc, m_wood, m_alu, m_light, m_umb, m_menu, m_bin, m_shrub]

    bm = bmesh.new()

    # Plataforma/calçada do quiosque (z=0..0.12)
    add_box(bm, (0.0, 0.2, 0.06), (7.2, 6.2, 0.12), mat_idx=0)

    # Volume retangular principal em concreto aparente (recuado em -Y para deck frontal em +Y)
    add_box(bm, (-0.3, -1.35, 1.50), (4.4, 2.5, 2.76), mat_idx=0)
    # Nicho aberto de atendimento em +Y (balcão iluminado)
    add_box(bm, (-0.3, -0.05, 0.56), (3.6, 0.45, 0.88), mat_idx=0)  # Mureta balcão
    add_box(bm, (-0.3, 0.04, 1.02), (3.8, 0.58, 0.08), mat_idx=2)   # Tampo metálico/inox
    add_box(bm, (-0.3, -0.10, 1.85), (3.4, 0.18, 1.40), mat_idx=3)  # Interior iluminado quente
    add_box(bm, (-0.3, 0.28, 0.94), (3.5, 0.06, 0.07), mat_idx=3)   # Fita LED sob balcão
    # Brise de madeira na lateral direita e porta/brise traseiro (-Y)
    add_box(bm, (1.94, -1.35, 1.50), (0.08, 2.2, 2.40), mat_idx=1)
    add_box(bm, (-1.20, -2.62, 1.15), (0.95, 0.06, 2.05), mat_idx=2)  # Porta serviço traseira
    add_box(bm, (0.65, -2.62, 1.85), (1.85, 0.08, 0.85), mat_idx=1)   # Brise ventilação traseiro

    # Laje superior contemporânea em balanço + pergolado metálico/madeira frontal
    add_box(bm, (-0.2, -0.85, 2.98), (5.2, 3.8, 0.20), mat_idx=0)
    # Quadro metálico escuro do pergolado à frente (+Y)
    add_box(bm, (-0.2, 1.35, 2.98), (5.2, 0.14, 0.20), mat_idx=2)
    for bx in (-2.75, 2.35):
        add_box(bm, (bx, 0.85, 2.98), (0.14, 1.15, 0.20), mat_idx=2)
        add_box(bm, (bx, 1.35, 1.50), (0.14, 0.14, 2.84), mat_idx=2)
    # Ripas de madeira do pergolado
    for rx in (-2.2, -1.4, -0.6, 0.2, 1.0, 1.8):
        add_box(bm, (rx, 0.60, 2.96), (0.10, 1.55, 0.14), mat_idx=1)

    # Placa de cardápio lateral (+Y)
    add_box(bm, (2.25, 0.25, 1.92), (0.75, 0.08, 0.92), mat_idx=5)
    add_box(bm, (2.25, 0.25, 1.92), (0.82, 0.06, 1.00), mat_idx=2)

    # Lixeira dupla seletiva à direita
    add_box(bm, (2.95, -0.45, 0.56), (0.72, 0.42, 0.88), mat_idx=2)
    add_box(bm, (2.78, -0.45, 0.62), (0.28, 0.36, 0.72), mat_idx=6)
    add_box(bm, (3.12, -0.45, 0.62), (0.28, 0.36, 0.72), mat_idx=0)

    # Canteiro baixo integrado à esquerda
    add_box(bm, (-3.05, -0.75, 0.36), (0.95, 2.9, 0.48), mat_idx=0)
    add_box(bm, (-3.05, -0.75, 0.72), (0.72, 2.55, 0.38), mat_idx=7)

    # 2 jogos de mesas com cadeiras e guarda-sóis quadrados bege/off-white em +Y
    for tx in (-1.65, 1.35):
        ty = 2.05
        # Mesa
        add_cyl(bm, (tx, ty, 0.12), (tx, ty, 0.78), 0.05, 0.05, segs=8, mat_idx=2)
        add_box(bm, (tx, ty, 0.80), (0.88, 0.88, 0.06), mat_idx=1)
        # 4 cadeiras ao redor
        for cx_off, cy_off, rot_c in ((-0.62, 0.0, 0.0), (0.62, 0.0, 0.0), (0.0, -0.62, math.pi * 0.5), (0.0, 0.62, math.pi * 0.5)):
            cx, cy = tx + cx_off, ty + cy_off
            add_box(bm, (cx, cy, 0.46), (0.40, 0.40, 0.05), mat_idx=1)
            add_cyl(bm, (cx, cy, 0.12), (cx, cy, 0.45), 0.04, 0.04, segs=6, mat_idx=2)
            # Encosto voltado para fora da mesa
            dx_b = math.copysign(0.18, cx_off) if abs(cx_off) > 0.1 else 0.0
            dy_b = math.copysign(0.18, cy_off) if abs(cy_off) > 0.1 else 0.0
            add_box(bm, (cx + dx_b, cy + dy_b, 0.68), (0.06 if dx_b else 0.38, 0.38 if dx_b else 0.06, 0.38), mat_idx=1)
        # Haste + guarda-sol quadrado bege/off-white (pirâmide baixa de 4 lados)
        add_cyl(bm, (tx, ty, 0.82), (tx, ty, 2.42), 0.032, 0.032, segs=8, mat_idx=2)
        # Guarda-sol quadrado
        ret = bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=4,
            radius1=1.45,
            radius2=0.10,
            depth=0.48,
            matrix=Matrix.Translation((tx, ty, 2.48)) @ Euler((0.0, 0.0, math.pi / 4.0)).to_matrix().to_4x4(),
        )
        uverts = set(ret["verts"])
        for f in bm.faces:
            if all(v in uverts for v in f.verts):
                f.material_index = 4

    obj = finalize_bmesh_object(
        "QuiosqueNovaBeiraMar",
        bm,
        mats,
        bevel_width=0.025,
        bevel_segments=1,
        weighted_normal=True,
        uv_scale=0.45,
    )
    ensure_ground_z0([obj])
    save_blend_and_export("urban/quiosque_orla.blend", "quiosque_orla.glb", [obj])


# ---------------------------------------------------------------------------
# 6. estatua_iracema.glb (Iracema Guardiã — Zenon Barreto 1996, arco em +X)
# ---------------------------------------------------------------------------

def build_estatua_iracema():
    reset_scene()
    m_patina = make_pbr_material("PatinaIracema", "patina_iracema", roughness=0.46, normal_strength=0.95)
    m_granite = make_pbr_material("PedestalGranito", "rocha_granito", roughness=0.86, normal_strength=1.1)
    m_concrete = make_pbr_material("PedestalConcreto", "concreto_aparente", roughness=0.80, normal_strength=0.9)
    m_uplight = make_pbr_material(
        "HolofoteIracema",
        base_color=(1.0, 0.82, 0.45, 1.0),
        roughness=0.2,
        emission=(1.0, 0.72, 0.28),
        emission_strength=0.95,
    )
    mats = [m_patina, m_granite, m_concrete, m_uplight]

    bm = bmesh.new()

    # Pedestal escalonado (z=0..2.15m)
    add_cyl(bm, (0, 0, 0.0), (0, 0, 0.38), 2.75, 2.55, segs=16, mat_idx=1)
    add_cyl(bm, (0, 0, 0.38), (0, 0, 0.82), 2.15, 1.98, segs=16, mat_idx=2)
    add_cyl(bm, (0, 0, 0.82), (0, 0, 2.02), 1.48, 1.24, segs=16, mat_idx=1)
    add_cyl(bm, (0, 0, 2.02), (0, 0, 2.18), 1.32, 1.28, segs=16, mat_idx=2)
    # Anel sutil de iluminação no topo do pedestal + placa frontal (+X)
    add_cyl(bm, (0, 0, 2.17), (0, 0, 2.20), 0.96, 0.96, segs=20, mat_idx=3)
    add_box(bm, (1.35, 0.0, 1.40), (0.08, 0.65, 0.42), mat_idx=0)

    z_base = 2.18

    # Perna dianteira (avançada em +X, esquerda, levemente flexionada)
    leg_l = [
        make_ring_pts((0.30, 0.14, z_base + 0.02), 0.10, 0.09, segs=12),
        make_ring_pts((0.26, 0.14, z_base + 0.48), 0.10, 0.098, segs=12),
        make_ring_pts((0.22, 0.14, z_base + 0.96), 0.105, 0.102, segs=12),
        make_ring_pts((0.11, 0.15, z_base + 1.48), 0.145, 0.132, segs=12),
        make_ring_pts((0.03, 0.13, z_base + 1.78), 0.15, 0.145, segs=12),
    ]
    add_loft(bm, leg_l, mat_idx=0)

    # Perna traseira (apoio firme atrás em -X, direita)
    leg_r = [
        make_ring_pts((-0.38, -0.15, z_base + 0.02), 0.10, 0.09, segs=12),
        make_ring_pts((-0.27, -0.14, z_base + 0.50), 0.10, 0.098, segs=12),
        make_ring_pts((-0.16, -0.13, z_base + 0.98), 0.105, 0.102, segs=12),
        make_ring_pts((-0.07, -0.13, z_base + 1.48), 0.145, 0.132, segs=12),
        make_ring_pts((-0.01, -0.12, z_base + 1.78), 0.15, 0.145, segs=12),
    ]
    add_loft(bm, leg_r, mat_idx=0)

    # Quadril, saiote drapeado esvoaçante, torso atlético arqueado, pescoço e cabeça
    torso = [
        make_ring_pts((-0.14, 0.0, z_base + 1.44), 0.34, 0.27, segs=14, tilt_y=-0.14),
        make_ring_pts((-0.06, 0.0, z_base + 1.66), 0.26, 0.25, segs=14, tilt_y=-0.07),
        make_ring_pts((0.03, 0.0, z_base + 1.96), 0.18, 0.22, segs=14),
        make_ring_pts((0.10, 0.0, z_base + 2.34), 0.22, 0.25, segs=14, tilt_y=0.09),
        make_ring_pts((0.14, 0.0, z_base + 2.66), 0.19, 0.31, segs=14, tilt_y=0.11),
        make_ring_pts((0.16, 0.0, z_base + 2.83), 0.095, 0.095, segs=14),
        make_ring_pts((0.19, 0.0, z_base + 2.98), 0.095, 0.092, segs=14),
        make_ring_pts((0.23, 0.0, z_base + 3.16), 0.142, 0.120, segs=14),
        make_ring_pts((0.20, 0.0, z_base + 3.34), 0.120, 0.105, segs=14),
        make_ring_pts((0.16, 0.0, z_base + 3.45), 0.065, 0.065, segs=14),
    ]
    add_loft(bm, torso, mat_idx=0)

    # Cabelos longos esvoaçantes para trás e para baixo em S suave (-X)
    hair_offsets = [
        (0.0, 0.0, 0.16, 0.05),
        (-0.08, 0.04, 0.12, 0.06),
        (0.08, -0.04, 0.12, -0.06),
        (-0.13, -0.03, 0.10, 0.03),
        (0.13, 0.03, 0.10, -0.03),
    ]
    for hy, dz_off, r_start, wave_y in hair_offsets:
        hair_rings = []
        for s in range(9):
            u = s / 8.0
            hx = 0.14 - (u ** 0.9) * 1.15
            hy_cur = hy + math.sin(u * math.pi * 1.35) * wave_y
            # Arco que sobe na nuca e depois desce elegantemente ao vento
            hz = z_base + 3.32 + math.sin(u * math.pi * 0.75) * (0.18 + dz_off) - (u ** 1.45) * 0.85
            rx = max(0.018, r_start * (1.0 - 0.82 * u))
            ry = max(0.014, r_start * 0.78 * (1.0 - 0.82 * u))
            hair_rings.append(make_ring_pts((hx, hy_cur, hz), rx, ry, segs=8))
        add_loft(bm, hair_rings, mat_idx=0)

    # Braço esquerdo estendido para +X segurando o grande arco
    arm_l = [
        make_ring_pts((0.16, 0.26, z_base + 2.64), 0.078, 0.078, segs=10),
        make_ring_pts((0.50, 0.19, z_base + 2.66), 0.062, 0.062, segs=10),
        make_ring_pts((0.86, 0.08, z_base + 2.69), 0.052, 0.052, segs=10),
        make_ring_pts((1.10, 0.02, z_base + 2.71), 0.048, 0.048, segs=10),
    ]
    add_loft(bm, arm_l, mat_idx=0)

    # Braço direito puxando a corda/flecha junto ao ombro
    arm_r = [
        make_ring_pts((0.14, -0.26, z_base + 2.64), 0.078, 0.078, segs=10),
        make_ring_pts((0.28, -0.36, z_base + 2.46), 0.064, 0.064, segs=10),
        make_ring_pts((0.44, -0.15, z_base + 2.69), 0.052, 0.052, segs=10),
        make_ring_pts((0.52, -0.02, z_base + 2.73), 0.048, 0.048, segs=10),
    ]
    add_loft(bm, arm_r, mat_idx=0)

    # Grande arco teso vertical em +X (z_base+1.50 .. z_base+3.92)
    bow_rings = []
    bow_pts = []
    n_bow = 17
    for i in range(n_bow):
        u = (i / (n_bow - 1)) * 2.0 - 1.0
        bz = z_base + 2.71 + u * 1.22
        bx = 1.12 - (u * u) * 0.48 + (0.07 if abs(u) > 0.85 else 0.0)
        rad = 0.046 * (1.0 - 0.50 * abs(u))
        bow_pts.append(Vector((bx, 0.0, bz)))
        bow_rings.append(make_ring_pts((bx, 0.0, bz), rad, rad * 0.88, segs=8))
    add_loft(bm, bow_rings, mat_idx=0)

    top_tip = bow_pts[-1]
    bot_tip = bow_pts[0]
    pull_pt = Vector((0.52, 0.0, z_base + 2.73))
    add_cyl(bm, top_tip, pull_pt, 0.013, 0.013, segs=6, mat_idx=0)
    add_cyl(bm, bot_tip, pull_pt, 0.013, 0.013, segs=6, mat_idx=0)
    add_cyl(bm, pull_pt, (1.48, 0.0, z_base + 2.71), 0.017, 0.014, segs=6, mat_idx=0)
    add_cyl(bm, (1.48, 0.0, z_base + 2.71), (1.64, 0.0, z_base + 2.71), 0.040, 0.002, segs=6, mat_idx=0)

    obj = finalize_bmesh_object(
        "EstatuaIracemaGuardia",
        bm,
        mats,
        bevel_width=0.0,
        uv_scale=0.55,
        smooth=True,
    )
    ensure_ground_z0([obj])
    save_blend_and_export("landmarks/estatua_iracema.blend", "estatua_iracema.glb", [obj])


# ---------------------------------------------------------------------------
# 7. jangada_cearense.glb (Jangada do Mucuripe — proa +X, nó Sail separado)
# ---------------------------------------------------------------------------

def build_jangada_cearense():
    reset_scene()
    m_piuba = make_pbr_material("MadeiraPiuba", "madeira_piuba", roughness=0.86, normal_strength=1.25)
    m_dark_wood = make_pbr_material("MadeiraTorno", "madeira_brise", roughness=0.72, normal_strength=0.9)
    m_rope = make_pbr_material("CaboEstai", base_color=(0.74, 0.68, 0.54, 1.0), roughness=0.85)
    m_stone = make_pbr_material("PedraTauassu", base_color=(0.24, 0.25, 0.27, 1.0), roughness=0.92)
    m_sail = make_pbr_material("SailCanvas", base_color=(0.96, 0.95, 0.92, 1.0), roughness=0.68, double_sided=True)

    # Casco e estrutura principal (proa em +X, popa em -X)
    bm_hull = bmesh.new()
    # 6 toras de piúba curvando suavemente para cima na proa (+X)
    y_offsets = (-0.65, -0.39, -0.13, 0.13, 0.39, 0.65)
    for idx_l, ly in enumerate(y_offsets):
        # Toras externas ligeiramente mais curtas para dar formato afunilado tradicional
        edge_trim = 0.28 if abs(ly) > 0.55 else (0.10 if abs(ly) > 0.30 else 0.0)
        x_stern = -3.15 + edge_trim * 0.5
        x_bow = 3.25 - edge_trim
        rings = []
        n_sec = 9
        for s in range(n_sec):
            u = s / (n_sec - 1)
            px = x_stern + (x_bow - x_stern) * u
            # Curva ascendente na proa (u > 0.65)
            bow_lift = max(0.0, (u - 0.65) / 0.35) ** 1.7 * 0.42
            pz = 0.13 + bow_lift
            rad = 0.13 * (1.0 - 0.18 * max(0.0, (u - 0.8) / 0.2))
            rings.append(make_ring_pts((px, ly, pz), rad, rad, segs=8, tilt_y=math.pi * 0.5))
        add_loft(bm_hull, rings, mat_idx=0)

    # 2 travessas de amarração e tornos salientes
    for tx in (-1.45, 1.35):
        add_box(bm_hull, (tx, 0.0, 0.28), (0.14, 1.56, 0.10), mat_idx=1)
        for ty in (-0.65, -0.13, 0.13, 0.65):
            add_cyl(bm_hull, (tx, ty, 0.26), (tx, ty, 0.38), 0.025, 0.02, segs=6, mat_idx=1)

    # Carlinga (base do mastro) + banco de vela
    add_box(bm_hull, (0.45, 0.0, 0.31), (0.72, 0.34, 0.12), mat_idx=1)
    # Banco de vela elevado sobre 4 pés
    add_box(bm_hull, (-0.75, 0.0, 0.62), (0.95, 0.52, 0.06), mat_idx=1)
    for bx in (-1.10, -0.40):
        for by in (-0.20, 0.20):
            add_cyl(bm_hull, (bx, by, 0.25), (bx, by, 0.60), 0.032, 0.032, segs=6, mat_idx=1)

    # Banco de governo e espadela (leme tradicional na popa -X)
    add_box(bm_hull, (-2.05, 0.0, 0.46), (0.36, 0.48, 0.06), mat_idx=1)
    add_cyl(bm_hull, (-2.15, 0.08, 0.48), (-3.75, 0.12, 0.10), 0.035, 0.024, segs=6, mat_idx=1)
    add_box(bm_hull, (-3.65, 0.12, 0.14), (0.58, 0.04, 0.22), mat_idx=1)

    # Samburá (cesto de pesca) + pedra tauassu (âncora)
    add_cyl(bm_hull, (-1.40, -0.36, 0.26), (-1.40, -0.36, 0.66), 0.20, 0.24, segs=10, mat_idx=2)
    add_box(bm_hull, (1.85, 0.28, 0.34), (0.28, 0.24, 0.20), mat_idx=3)
    add_cyl(bm_hull, (1.85, 0.28, 0.26), (1.85, 0.28, 0.48), 0.02, 0.02, segs=6, mat_idx=1)

    # Mastro inclinado para trás, retranca e estais
    mast_bot = Vector((0.48, 0.0, 0.34))
    mast_top = Vector((-0.08, 0.0, 6.25))
    add_cyl(bm_hull, mast_bot, mast_top, 0.068, 0.038, segs=10, mat_idx=0)
    boom_fore = Vector((0.46, 0.0, 0.72))
    boom_aft = Vector((-2.65, 0.18, 1.32))
    add_cyl(bm_hull, boom_fore, boom_aft, 0.038, 0.026, segs=8, mat_idx=1)

    # Cabos / estais
    add_cyl(bm_hull, mast_top, (2.75, 0.0, 0.45), 0.012, 0.012, segs=5, mat_idx=2)
    add_cyl(bm_hull, mast_top, (-1.45, -0.72, 0.32), 0.012, 0.012, segs=5, mat_idx=2)
    add_cyl(bm_hull, mast_top, (-1.45, 0.72, 0.32), 0.012, 0.012, segs=5, mat_idx=2)

    obj_hull = finalize_bmesh_object(
        "JangadaCasco",
        bm_hull,
        [m_piuba, m_dark_wood, m_rope, m_stone],
        bevel_width=0.0,
        uv_scale=0.55,
        smooth=True,
    )

    # Objeto separado "Sail" (vela latina triangular enfunada, tintável em Three.js!)
    bm_sail = bmesh.new()
    uv_sail = bm_sail.loops.layers.uv.verify()
    nx, nz = 8, 10
    grid_v = []
    for j in range(nz + 1):
        v = j / nz  # 0=base na retranca, 1=topo do mastro
        # Borda frontal acompanha o mastro; borda traseira afunila até o topo
        p_fore = boom_fore.lerp(mast_top, v)
        p_aft = boom_aft.lerp(mast_top + Vector((-0.05, 0.02, -0.10)), v)
        row = []
        for i in range(nx + 1):
            u = i / nx
            pt = p_fore.lerp(p_aft, u)
            # Barriga tridimensional do vento alísio na vela
            billow = math.sin(u * math.pi) * math.sin(min(0.95, v + 0.05) * math.pi) * 0.56
            pt.y += billow
            row.append((bm_sail.verts.new(pt), u, v))
        grid_v.append(row)

    for j in range(nz):
        for i in range(nx):
            v00, u00, w00 = grid_v[j][i]
            v10, u10, w10 = grid_v[j][i + 1]
            v11, u11, w11 = grid_v[j + 1][i + 1]
            v01, u01, w01 = grid_v[j + 1][i]
            if j == nz - 1 and i == nx - 1:
                continue
            f = bm_sail.faces.new((v00, v10, v11, v01))
            f.material_index = 0
            for loop, uv_p in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                loop[uv_sail].uv = uv_p

    obj_sail = finalize_bmesh_object(
        "Sail",
        bm_sail,
        [m_sail],
        preserve_uv=True,
        smooth=True,
    )
    ensure_ground_z0([obj_hull, obj_sail])
    save_blend_and_export("maritime/jangada_cearense.blend", "jangada_cearense.glb", [obj_hull, obj_sail])


# ---------------------------------------------------------------------------
# 8. farol_mucuripe.glb (Novo Farol do Mucuripe 2017 — Branco, 71,1m!)
# ---------------------------------------------------------------------------

def build_farol_mucuripe():
    reset_scene()
    # Torre branca em concreto com normal/roughness/AO real (sem baseColor escuro)
    m_white_tower = make_pbr_material(
        "FarolConcretoBranco",
        "concreto_aparente",
        use_base_tex=False,
        base_color=(0.94, 0.95, 0.96, 1.0),
        roughness=0.72,
        normal_strength=0.65,
    )
    m_base_conc = make_pbr_material("BaseTecnicaConcreto", "concreto_aparente", roughness=0.82, normal_strength=0.95)
    m_metal = make_pbr_material("GaleriaMetal", base_color=(0.18, 0.22, 0.26, 1.0), metallic=0.85, roughness=0.32)
    m_slit = make_pbr_material("FrestaVentilacao", base_color=(0.08, 0.11, 0.15, 1.0), roughness=0.45)
    m_glass = make_pbr_material(
        "LanternaVidro", base_color=(0.75, 0.90, 0.98, 0.42), metallic=0.15, roughness=0.08, alpha=0.42, double_sided=True
    )
    m_beacon = make_pbr_material(
        "FresnelLuz",
        base_color=(1.0, 0.92, 0.62, 1.0),
        roughness=0.15,
        emission=(1.0, 0.85, 0.35),
        emission_strength=1.0,
    )
    mats = [m_white_tower, m_base_conc, m_metal, m_slit, m_glass, m_beacon]

    bm = bmesh.new()

    # Edificação técnica na base (z=0..4.8m)
    add_box(bm, (0.0, 0.0, 0.20), (10.4, 10.4, 0.40), mat_idx=1)  # Laje de base
    add_box(bm, (0.0, 0.0, 2.50), (8.6, 8.6, 4.20), mat_idx=0)    # Corpo técnico branco
    add_box(bm, (0.0, 0.0, 4.70), (9.0, 9.0, 0.28), mat_idx=1)    # Platibanda técnica
    add_box(bm, (0.0, 4.35, 1.65), (1.8, 0.14, 2.60), mat_idx=2)  # Porta metálica técnica

    # Torre cilíndrica branca esbelta (z=4.6..64.2m) com anéis sutis e frestas verticais
    add_cyl(bm, (0.0, 0.0, 4.6), (0.0, 0.0, 64.2), 2.35, 1.62, segs=24, mat_idx=0)
    # Anéis estruturais sutis a cada ~11m
    for z_ring, rr in ((14.0, 2.27), (26.0, 2.13), (38.0, 1.98), (50.0, 1.83), (62.0, 1.69)):
        add_cyl(bm, (0.0, 0.0, z_ring), (0.0, 0.0, z_ring + 0.36), rr, rr, segs=24, mat_idx=0)

    # 4 frestas verticais discretas ao longo do fuste
    for ang_deg in (0, 90, 180, 270):
        ang = math.radians(ang_deg)
        for seg_z in (18.0, 32.0, 46.0, 56.5):
            r_at = 2.35 - ((seg_z - 4.6) / 59.6) * (2.35 - 1.62)
            fx = math.cos(ang) * (r_at - 0.02)
            fy = math.sin(ang) * (r_at - 0.02)
            add_box(bm, (fx, fy, seg_z), (0.22, 0.24, 6.2), mat_idx=3, rot_euler=(0.0, 0.0, ang))

    # Galeria superior de observação (z=64.2..66.0m)
    add_cyl(bm, (0.0, 0.0, 64.2), (0.0, 0.0, 65.1), 1.62, 2.48, segs=24, mat_idx=0)
    add_cyl(bm, (0.0, 0.0, 65.1), (0.0, 0.0, 65.45), 2.52, 2.52, segs=24, mat_idx=0)
    # Guarda-corpo metálico (corrimão superior + montantes)
    add_cyl(bm, (0.0, 0.0, 66.45), (0.0, 0.0, 66.52), 2.45, 2.45, segs=24, mat_idx=2, cap_ends=False)
    for i in range(12):
        a = (i / 12.0) * 2.0 * math.pi
        px, py = math.cos(a) * 2.42, math.sin(a) * 2.42
        add_cyl(bm, (px, py, 65.45), (px, py, 66.50), 0.04, 0.04, segs=5, mat_idx=2)

    # Cúpula envidraçada da lanterna Fresnel (z=65.45..71.10m)
    add_cyl(bm, (0.0, 0.0, 65.45), (0.0, 0.0, 66.40), 1.38, 1.38, segs=20, mat_idx=0)
    add_cyl(bm, (0.0, 0.0, 66.40), (0.0, 0.0, 68.55), 1.32, 1.32, segs=20, mat_idx=4)  # Vidro lanterna
    add_cyl(bm, (0.0, 0.0, 66.85), (0.0, 0.0, 68.15), 0.72, 0.65, segs=16, mat_idx=5)  # Óptica Fresnel luminosa
    add_cyl(bm, (0.0, 0.0, 68.55), (0.0, 0.0, 69.90), 1.48, 0.15, segs=20, mat_idx=0)  # Cúpula cônica branca
    add_cyl(bm, (0.0, 0.0, 69.90), (0.0, 0.0, 71.10), 0.05, 0.015, segs=6, mat_idx=2)  # Para-raios exato em 71.10m

    obj = finalize_bmesh_object(
        "NovoFarolMucuripe",
        bm,
        mats,
        bevel_width=0.0,
        uv_scale=0.18,
        smooth=True,
    )
    ensure_ground_z0([obj])
    save_blend_and_export("landmarks/farol_mucuripe.blend", "farol_mucuripe.glb", [obj])


# ---------------------------------------------------------------------------
# 9. veiculo_urbano.glb (Hierárquico: Sedan, Hatch, SUV, Moto em +X)
# ---------------------------------------------------------------------------

def make_car_wheel(name, parent, loc, radius, width, mats_wheel):
    bm = bmesh.new()
    # Pneu (segs=16 divisível por 4 garante apoio exato z_min = 0.000)
    segs = 16
    m_tire = Matrix.Rotation(math.pi * 0.5, 4, "X")
    # Banda de rodagem chanfrada
    rings = [
        make_ring_pts((0, 0, -width * 0.50), radius * 0.86, radius * 0.86, segs=segs),
        make_ring_pts((0, 0, -width * 0.34), radius, radius, segs=segs),
        make_ring_pts((0, 0, width * 0.34), radius, radius, segs=segs),
        make_ring_pts((0, 0, width * 0.50), radius * 0.86, radius * 0.86, segs=segs),
    ]
    # Converte para eixo Y
    rot_x = Euler((math.pi * 0.5, 0.0, 0.0)).to_matrix()
    rings_y = [[tuple(rot_x @ Vector(p)) for p in r] for r in rings]
    add_loft(bm, rings_y, mat_idx=0, cap_start=True, cap_end=True)

    # Cavidade escura do freio recuada + aro estrela de 4 raios em liga leve (leitura clara do giro em movimento!)
    add_cyl(bm, (0, -width * 0.44, 0), (0, width * 0.44, 0), radius * 0.62, radius * 0.62, segs=10, mat_idx=0)
    add_box(bm, (0, 0, 0), (radius * 1.22, width * 1.04, radius * 0.21), mat_idx=1)
    add_box(bm, (0, 0, 0), (radius * 0.21, width * 1.04, radius * 1.22), mat_idx=1)
    add_cyl(bm, (0, -width * 0.54, 0), (0, width * 0.54, 0), radius * 0.20, radius * 0.20, segs=6, mat_idx=0)

    return finalize_bmesh_object(name, bm, mats_wheel, parent=parent, location=loc, uv_scale=1.2, smooth=True)


def build_veiculo_urbano():
    reset_scene()
    m_paint = make_pbr_material("CarPaint", base_color=(0.82, 0.84, 0.86, 1.0), metallic=0.38, roughness=0.22)
    m_glass = make_pbr_material("CabinGlass", base_color=(0.08, 0.14, 0.20, 1.0), metallic=0.25, roughness=0.08)
    m_trim = make_pbr_material("TrimDark", base_color=(0.11, 0.12, 0.13, 1.0), roughness=0.72)
    m_head = make_pbr_material(
        "Headlight", base_color=(0.98, 0.98, 0.92, 1.0), roughness=0.15, emission=(1.0, 0.96, 0.82), emission_strength=1.0
    )
    m_tail = make_pbr_material(
        "Taillight", base_color=(0.88, 0.10, 0.10, 1.0), roughness=0.20, emission=(0.95, 0.12, 0.10), emission_strength=0.90
    )
    m_tire = make_pbr_material("TireRubber", base_color=(0.09, 0.095, 0.10, 1.0), roughness=0.88)
    m_rim = make_pbr_material("AlloyRim", base_color=(0.76, 0.79, 0.83, 1.0), metallic=0.88, roughness=0.24)
    trim_mats = [m_glass, m_trim, m_head, m_tail, m_rim]
    wheel_mats = [m_tire, m_rim]

    all_objs = []

    def build_four_wheel_car(root_name, suffix, profile_pts, width, cabin_pts, cabin_w, wheel_r, wheel_x, wheel_y):
        root = bpy.data.objects.new(root_name, None)
        bpy.context.scene.collection.objects.link(root)
        all_objs.append(root)

        # Carroceria pintada (CarBody_*) com recortes reais para caixas de roda + teto pintado
        bm_b = bmesh.new()
        hy = width * 0.5
        xf, xr = wheel_x[0], wheel_x[1]
        z_arch = wheel_r * 1.98
        # Perfil lateral com arcos abertos sobre as rodas (para que os pneus/aros fiquem 100% visíveis!)
        x_front = max(p[0] for p in profile_pts)
        x_rear = min(p[0] for p in profile_pts)
        z_sill = wheel_r * 0.72
        z_belt = profile_pts[4][1]
        z_hood = profile_pts[3][1]
        z_trunk = profile_pts[-1][1]

        # Contorno com arcos de roda dianteiro (xf) e traseiro (xr)
        body_profile = [
            (x_rear, z_sill),
            (xr - wheel_r * 1.25, z_sill),
            (xr - wheel_r * 0.95, z_arch),
            (xr + wheel_r * 0.95, z_arch),
            (xr + wheel_r * 1.25, z_sill),
            (xf - wheel_r * 1.25, z_sill),
            (xf - wheel_r * 0.95, z_arch),
            (xf + wheel_r * 0.95, z_arch),
            (xf + wheel_r * 1.25, z_sill),
            (x_front - 0.08, z_sill),
            (x_front, z_sill + 0.30),
            (x_front - 0.14, z_hood),
            (cabin_pts[1][0], z_belt),
            (cabin_pts[0][0], z_belt),
            (x_rear, z_trunk),
        ]
        pts_l = [(x, -hy * (1.0 - max(0.0, z - 0.65) * 0.12), z) for (x, z) in body_profile]
        pts_r = [(x, hy * (1.0 - max(0.0, z - 0.65) * 0.12), z) for (x, z) in body_profile]
        add_loft(bm_b, [pts_l, pts_r], mat_idx=0, cap_start=True, cap_end=True)

        # Teto pintado + colunas A/B/C acima da estufa de vidro (para não parecer bloco de vidro)
        c_top_f = cabin_pts[2]
        c_top_r = cabin_pts[3]
        roof_y = cabin_w * 0.41
        add_box(
            bm_b,
            ((c_top_f[0] + c_top_r[0]) * 0.5, 0.0, c_top_f[1] + 0.02),
            (abs(c_top_f[0] - c_top_r[0]) + 0.10, roof_y * 2.0, 0.08),
            mat_idx=0,
        )
        # Colunas laterais pintadas conectando cintura ao teto
        for sy in (-roof_y * 0.96, roof_y * 0.96):
            add_cyl(bm_b, (cabin_pts[1][0], sy * 1.05, cabin_pts[1][1]), (c_top_f[0], sy, c_top_f[1]), 0.045, 0.04, segs=6, mat_idx=0)
            add_cyl(bm_b, (cabin_pts[0][0], sy * 1.05, cabin_pts[0][1]), (c_top_r[0], sy, c_top_r[1]), 0.055, 0.045, segs=6, mat_idx=0)

        obj_body = finalize_bmesh_object(
            f"CarBody_{suffix}", bm_b, [m_paint], parent=root, bevel_width=0.03, bevel_segments=1, weighted_normal=True, uv_scale=0.5
        )
        all_objs.append(obj_body)

        # Cabine envidraçada, cavas escuras das rodas, para-choques, faróis, lanternas e espelhos (CarTrim_*)
        bm_t = bmesh.new()
        cy = cabin_w * 0.48
        c_l = [(x, -cy * (1.0 - max(0.0, z - 0.85) * 0.18), z) for (x, z) in cabin_pts]
        c_r = [(x, cy * (1.0 - max(0.0, z - 0.85) * 0.18), z) for (x, z) in cabin_pts]
        add_loft(bm_t, [c_l, c_r], mat_idx=0, cap_start=True, cap_end=True)

        # Chassi/assoalho escuro interno entre eixos
        add_box(bm_t, (0.0, 0.0, z_sill + 0.16), (x_front - x_rear - 0.2, width * 0.72, 0.24), mat_idx=1)

        z_bumper = z_sill + 0.12
        add_box(bm_t, (x_front + 0.01, 0.0, z_bumper), (0.14, width * 0.92, 0.22), mat_idx=1)
        add_box(bm_t, (x_front + 0.02, 0.0, z_bumper + 0.22), (0.08, width * 0.46, 0.16), mat_idx=1)
        add_box(bm_t, (x_rear - 0.02, 0.0, z_bumper), (0.14, width * 0.92, 0.22), mat_idx=1)
        for sy in (-width * 0.36, width * 0.36):
            add_box(bm_t, (x_front - 0.02, sy, z_bumper + 0.26), (0.12, 0.28, 0.13), mat_idx=2)
            add_box(bm_t, (x_rear - 0.01, sy, z_bumper + 0.32), (0.10, 0.30, 0.13), mat_idx=3)
        x_mir = cabin_pts[1][0] - 0.12
        z_mir = cabin_pts[1][1] + 0.08
        for sy in (-cy - 0.12, cy + 0.12):
            add_box(bm_t, (x_mir, sy, z_mir), (0.14, 0.18, 0.10), mat_idx=1)

        obj_trim = finalize_bmesh_object(
            f"CarTrim_{suffix}", bm_t, trim_mats, parent=root, bevel_width=0.02, bevel_segments=1, weighted_normal=True, uv_scale=0.6
        )
        all_objs.append(obj_trim)

        # 4 Rodas com pivô no centro do eixo (z = wheel_r)
        w_names = (("Wheel_FL", wheel_x[0], wheel_y), ("Wheel_FR", wheel_x[0], -wheel_y),
                   ("Wheel_RL", wheel_x[1], wheel_y), ("Wheel_RR", wheel_x[1], -wheel_y))
        for wn, wx, wy in w_names:
            wobj = make_car_wheel(wn, root, (wx, wy, wheel_r), wheel_r, 0.24, wheel_mats)
            all_objs.append(wobj)

    # 1. Vehicle_Sedan (4.44m, rodas z=0.33)
    build_four_wheel_car(
        "Vehicle_Sedan",
        "Sedan",
        profile_pts=[(-2.18, 0.22), (2.18, 0.22), (2.22, 0.56), (2.06, 0.78), (1.05, 0.88), (-1.45, 0.90), (-2.18, 0.84)],
        width=1.82,
        cabin_pts=[(-1.38, 0.86), (1.00, 0.86), (0.42, 1.42), (-0.82, 1.42)],
        cabin_w=1.48,
        wheel_r=0.33,
        wheel_x=(1.34, -1.34),
        wheel_y=0.80,
    )

    # 2. Vehicle_Hatch (3.90m, rodas z=0.32)
    build_four_wheel_car(
        "Vehicle_Hatch",
        "Hatch",
        profile_pts=[(-1.90, 0.22), (1.90, 0.22), (1.95, 0.54), (1.80, 0.78), (0.95, 0.88), (-1.75, 0.88), (-1.92, 0.72)],
        width=1.76,
        cabin_pts=[(-1.62, 0.86), (0.90, 0.86), (0.38, 1.46), (-1.28, 1.44)],
        cabin_w=1.46,
        wheel_r=0.32,
        wheel_x=(1.18, -1.18),
        wheel_y=0.77,
    )

    # 3. Vehicle_SUV (4.58m, rodas z=0.37)
    build_four_wheel_car(
        "Vehicle_SUV",
        "SUV",
        profile_pts=[(-2.24, 0.28), (2.24, 0.28), (2.29, 0.68), (2.15, 0.98), (1.05, 1.08), (-2.10, 1.06), (-2.26, 0.84)],
        width=1.94,
        cabin_pts=[(-1.95, 1.04), (0.98, 1.04), (0.52, 1.72), (-1.68, 1.70)],
        cabin_w=1.62,
        wheel_r=0.37,
        wheel_x=(1.38, -1.38),
        wheel_y=0.84,
    )

    # 4. Vehicle_Moto (2.12m, 2 rodas Wheel_F / Wheel_R com pivô em z=0.32)
    moto_root = bpy.data.objects.new("Vehicle_Moto", None)
    bpy.context.scene.collection.objects.link(moto_root)
    all_objs.append(moto_root)

    bm_mb = bmesh.new()
    # Tanque, carenagem frontal e capacete do motociclista tintáveis (CarBody_Moto)
    add_box(bm_mb, (0.24, 0.0, 0.84), (0.56, 0.34, 0.24), mat_idx=0, rot_euler=(0.0, 0.14, 0.0))
    add_box(bm_mb, (0.56, 0.0, 0.92), (0.26, 0.28, 0.26), mat_idx=0, rot_euler=(0.0, 0.36, 0.0))
    add_box(bm_mb, (-0.52, 0.0, 0.80), (0.52, 0.24, 0.14), mat_idx=0, rot_euler=(0.0, -0.18, 0.0))
    # Capacete integral aerodinâmico do piloto na cor da moto
    m_helm = Matrix.Translation((0.06, 0.0, 1.48)) @ Matrix.Diagonal((0.145, 0.125, 0.135, 1.0))
    ret_h = bmesh.ops.create_icosphere(bm_mb, subdivisions=1, radius=1.0, matrix=m_helm)
    h_verts = set(ret_h["verts"])
    for f in bm_mb.faces:
        if all(v in h_verts for v in f.verts):
            f.material_index = 0
    obj_mb = finalize_bmesh_object(
        "CarBody_Moto", bm_mb, [m_paint], parent=moto_root, bevel_width=0.02, bevel_segments=1, weighted_normal=True, uv_scale=0.8
    )
    all_objs.append(obj_mb)

    bm_mt = bmesh.new()
    # Motor, quadro, banco, garfo, guidão, retrovisores, escape, luzes e motociclista (CarTrim_Moto)
    add_box(bm_mt, (0.02, 0.0, 0.50), (0.44, 0.20, 0.28), mat_idx=1)  # Bloco motor estreito
    add_box(bm_mt, (-0.26, 0.0, 0.78), (0.64, 0.24, 0.12), mat_idx=1) # Banco escuro
    add_cyl(bm_mt, (0.72, -0.09, 0.32), (0.44, -0.09, 1.06), 0.026, 0.026, segs=6, mat_idx=4)  # Garfo L
    add_cyl(bm_mt, (0.72, 0.09, 0.32), (0.44, 0.09, 1.06), 0.026, 0.026, segs=6, mat_idx=4)   # Garfo R
    add_cyl(bm_mt, (0.44, -0.36, 1.08), (0.44, 0.36, 1.08), 0.020, 0.020, segs=6, mat_idx=1)  # Guidão
    add_box(bm_mt, (0.45, -0.34, 1.20), (0.05, 0.12, 0.08), mat_idx=1)  # Retrovisor L
    add_box(bm_mt, (0.45, 0.34, 1.20), (0.05, 0.12, 0.08), mat_idx=1)   # Retrovisor R
    add_cyl(bm_mt, (-0.12, -0.16, 0.36), (-0.82, -0.18, 0.48), 0.036, 0.044, segs=8, mat_idx=4)  # Escapamento
    add_box(bm_mt, (0.68, 0.0, 0.94), (0.10, 0.20, 0.15), mat_idx=2)   # Farol
    add_box(bm_mt, (-0.82, 0.0, 0.84), (0.09, 0.16, 0.09), mat_idx=3)  # Lanterna traseira

    # Motociclista articulado (silhueta nítida na câmera de jogo + faixa refletiva nas costas)
    add_box(bm_mt, (-0.18, 0.0, 0.90), (0.24, 0.30, 0.18), mat_idx=1)  # Quadril no selim
    add_box(bm_mt, (-0.08, 0.0, 1.17), (0.24, 0.34, 0.42), mat_idx=1, rot_euler=(0.0, 0.38, 0.0))  # Tronco/jaqueta
    add_box(bm_mt, (-0.20, 0.0, 1.19), (0.04, 0.26, 0.10), mat_idx=4, rot_euler=(0.0, 0.38, 0.0))  # Faixa refletiva dorsal
    add_box(bm_mt, (0.16, 0.0, 1.48), (0.10, 0.21, 0.09), mat_idx=0)   # Viseira escura do capacete
    for sy in (-0.16, 0.16):
        add_box(bm_mt, (0.00, sy, 0.78), (0.34, 0.11, 0.12), mat_idx=1, rot_euler=(0.0, 0.35, 0.0))   # Coxa
        add_box(bm_mt, (-0.02, sy, 0.54), (0.12, 0.10, 0.32), mat_idx=1, rot_euler=(0.0, -0.20, 0.0)) # Canela/bota
        add_cyl(bm_mt, (0.02, sy * 1.12, 1.30), (0.42, sy * 1.85, 1.09), 0.045, 0.036, segs=5, mat_idx=1) # Braço ao guidão
    obj_mt = finalize_bmesh_object("CarTrim_Moto", bm_mt, trim_mats, parent=moto_root, uv_scale=0.8)
    all_objs.append(obj_mt)

    all_objs.append(make_car_wheel("Wheel_F", moto_root, (0.72, 0.0, 0.32), 0.32, 0.12, wheel_mats))
    all_objs.append(make_car_wheel("Wheel_R", moto_root, (-0.68, 0.0, 0.32), 0.32, 0.14, wheel_mats))

    save_blend_and_export("vehicles/veiculo_urbano.blend", "veiculo_urbano.glb", all_objs, hierarchical=True, strip_wheel_suffix=True)


# ---------------------------------------------------------------------------
# 10. feirinha_pavilhao.glb (Nova Feirinha da Beira-Mar — frente +Y)
# ---------------------------------------------------------------------------

def build_feirinha_pavilhao():
    reset_scene()
    m_mem = make_pbr_material("MembranaVela", base_color=(0.95, 0.96, 0.97, 1.0), roughness=0.58, double_sided=True)
    m_mast = make_pbr_material("MastroFeirinha", base_color=(0.16, 0.19, 0.22, 1.0), metallic=0.85, roughness=0.32)
    m_conc = make_pbr_material("PisoFeirinha", "concreto_aparente", roughness=0.82, normal_strength=0.9)
    m_wood = make_pbr_material("BoxMadeira", "madeira_brise", roughness=0.65, normal_strength=1.0)
    m_box_wall = make_pbr_material("BoxPainel", "fachada_meireles", roughness=0.58, normal_strength=0.8)
    m_warm = make_pbr_material(
        "BoxLuzQuente",
        base_color=(1.0, 0.85, 0.56, 1.0),
        roughness=0.25,
        emission=(1.0, 0.76, 0.38),
        emission_strength=0.92,
    )
    mats = [m_mem, m_mast, m_conc, m_wood, m_box_wall, m_warm]

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # Piso/passeio elevado (z=0..0.14)
    add_box(bm, (0.0, 0.0, 0.07), (18.2, 11.4, 0.14), mat_idx=2)

    # 3 pares de velas tensionadas brancas (inspiradas em jangadas — Marina Nottingham)
    mast_x = (-6.0, 0.0, 6.0)
    for mx in mast_x:
        # Mastro central inclinado sutilmente e mastros de borda
        add_cyl(bm, (mx, -4.6, 0.14), (mx, -5.0, 4.4), 0.09, 0.07, segs=8, mat_idx=1)
        add_cyl(bm, (mx, 4.6, 0.14), (mx, 5.0, 4.4), 0.09, 0.07, segs=8, mat_idx=1)
        add_cyl(bm, (mx, 0.0, 0.14), (mx + 0.35, 0.0, 7.35), 0.13, 0.09, segs=10, mat_idx=1)
        # Tirantes metálicos
        add_cyl(bm, (mx + 0.35, 0.0, 7.20), (mx, -5.0, 4.35), 0.018, 0.018, segs=5, mat_idx=1)
        add_cyl(bm, (mx + 0.35, 0.0, 7.20), (mx, 5.0, 4.35), 0.018, 0.018, segs=5, mat_idx=1)
        add_cyl(bm, (mx + 0.35, 0.0, 7.20), (mx - 2.6, 0.0, 4.85), 0.018, 0.018, segs=5, mat_idx=1)
        add_cyl(bm, (mx + 0.35, 0.0, 7.20), (mx + 2.6, 0.0, 4.85), 0.018, 0.018, segs=5, mat_idx=1)

        # Membrana em formato de duas velas opostas (sul/norte) tensionadas
        for side_y in (-1.0, 1.0):
            nu, nv = 6, 6
            grid = []
            for j in range(nv + 1):
                v = j / nv  # 0 = próximo ao eixo, 1 = borda externa
                row = []
                for i in range(nu + 1):
                    u = (i / nu) * 2.0 - 1.0  # -1..1 ao longo de X
                    px = mx + u * 2.95
                    py = side_y * (0.20 + v * 4.85)
                    # Curvatura catenária/parabólica (sobe no mastro central v=0,u=0 e nas pontas laterais)
                    peak = 7.15 * (1.0 - v * 0.42) + 0.65 * (u * u) * v
                    sag = -1.15 * math.sin(v * math.pi * 0.85) * (1.0 - 0.6 * u * u)
                    pz = max(3.9, peak + sag - (u * u) * 0.85)
                    row.append((bm.verts.new((px, py, pz)), i / nu, v))
                grid.append(row)
            for j in range(nv):
                for i in range(nu):
                    v00, u00, w00 = grid[j][i]
                    v10, u10, w10 = grid[j][i + 1]
                    v11, u11, w11 = grid[j + 1][i + 1]
                    v01, u01, w01 = grid[j + 1][i]
                    f = bm.faces.new((v00, v10, v11, v01))
                    f.material_index = 0
                    for l, uvp in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                        l[uv_layer].uv = uvp

    # 8 Boxes estruturados de artesanato (2 fileiras de 4 boxes, corredor central)
    for row_y, dir_face in ((-2.7, 1.0), (2.7, -1.0)):
        for bx in (-6.3, -2.1, 2.1, 6.3):
            add_box(bm, (bx, row_y, 1.34), (3.3, 2.0, 2.40), mat_idx=4)
            add_box(bm, (bx, row_y + dir_face * 1.02, 0.56), (3.1, 0.42, 0.85), mat_idx=3)  # Balcão exposição
            add_box(bm, (bx, row_y + dir_face * 0.96, 1.72), (2.8, 0.14, 1.15), mat_idx=5)  # Interior iluminado
            add_box(bm, (bx, row_y, 2.58), (3.45, 2.15, 0.12), mat_idx=1)

    obj = finalize_bmesh_object(
        "FeirinhaBeiraMar",
        bm,
        mats,
        bevel_width=0.02,
        bevel_segments=1,
        weighted_normal=True,
        uv_scale=0.35,
        smooth=True,
    )
    ensure_ground_z0([obj])
    save_blend_and_export("landmarks/feirinha_pavilhao.blend", "feirinha_pavilhao.glb", [obj])


# ---------------------------------------------------------------------------
# 11. mercado_peixes.glb (Mercado dos Peixes do Mucuripe — frente +Y)
# ---------------------------------------------------------------------------

def build_mercado_peixes():
    reset_scene()
    m_conc = make_pbr_material("MercadoConcreto", "concreto_aparente", roughness=0.80, normal_strength=0.95)
    m_wall = make_pbr_material("MercadoCeramica", "fachada_meireles", roughness=0.52, normal_strength=0.9)
    m_wood = make_pbr_material("MercadoForroMadeira", "madeira_brise", roughness=0.62, normal_strength=1.0)
    m_roof = make_pbr_material("MercadoCobertura", base_color=(0.86, 0.89, 0.92, 1.0), metallic=0.35, roughness=0.38)
    m_steel = make_pbr_material("MercadoEstrutura", base_color=(0.20, 0.24, 0.28, 1.0), metallic=0.82, roughness=0.30)
    m_inox = make_pbr_material("InoxBalcao", base_color=(0.80, 0.84, 0.87, 1.0), metallic=0.92, roughness=0.20)
    m_warm = make_pbr_material(
        "MercadoLuzBoxes",
        base_color=(1.0, 0.88, 0.64, 1.0),
        roughness=0.24,
        emission=(1.0, 0.78, 0.42),
        emission_strength=0.92,
    )
    m_sign = make_pbr_material(
        "BoxNumeroPlaca",
        base_color=(0.14, 0.62, 0.78, 1.0),
        roughness=0.3,
        emission=(0.22, 0.75, 0.92),
        emission_strength=0.55,
    )
    mats = [m_conc, m_wall, m_wood, m_roof, m_steel, m_inox, m_warm, m_sign]

    bm = bmesh.new()

    # Plataforma/deck principal em concreto aparente (z=0..0.24)
    add_box(bm, (0.0, 0.0, 0.12), (24.0, 13.4, 0.24), mat_idx=0)
    # Degraus frontais (+Y)
    add_box(bm, (0.0, 6.95, 0.06), (22.0, 0.65, 0.12), mat_idx=0)

    # 3 grandes coberturas metálicas esculturais em balanço (asas onduladas inclinadas para +Y)
    for idx_r, rx in enumerate((-7.8, 0.0, 7.8)):
        z_lift = 0.25 if idx_r == 1 else 0.0
        tilt = math.radians(-8.5 if idx_r == 1 else -6.5)
        add_box(bm, (rx, 0.9, 5.45 + z_lift), (7.65, 11.4, 0.32), mat_idx=3, rot_euler=(tilt, 0.0, 0.0))
        add_box(bm, (rx, 0.9, 5.25 + z_lift), (7.35, 10.8, 0.10), mat_idx=2, rot_euler=(tilt, 0.0, 0.0))
        add_box(bm, (rx, 0.8, 5.63 + z_lift), (6.6, 0.8, 0.14), mat_idx=6, rot_euler=(tilt, 0.0, 0.0))

    # Pilares inclinados em V sustentando o balanço
    for px in (-10.8, -3.6, 3.6, 10.8):
        add_cyl(bm, (px, -0.8, 0.24), (px, -2.4, 4.95), 0.16, 0.13, segs=8, mat_idx=4)
        add_cyl(bm, (px, -0.8, 0.24), (px, 1.8, 5.42), 0.16, 0.13, segs=8, mat_idx=4)

    # Sequência de 5 boxes numerados em -Y abrindo para +Y com balcões em aço inox + pilastras traseiras
    for idx, bx in enumerate((-8.8, -4.4, 0.0, 4.4, 8.8)):
        add_box(bm, (bx, -3.9, 1.56), (4.0, 3.4, 2.64), mat_idx=1)
        add_box(bm, (bx - 1.98, -5.62, 1.56), (0.28, 0.22, 2.74), mat_idx=0)  # Pilastra traseira
        add_box(bm, (bx, -5.62, 2.25), (2.2, 0.08, 0.65), mat_idx=2)           # Brise ventilação traseiro
        add_box(bm, (bx, -2.25, 1.85), (3.4, 0.18, 1.35), mat_idx=6)
        add_box(bm, (bx, -1.92, 0.62), (3.8, 0.72, 0.78), mat_idx=1)
        add_box(bm, (bx, -1.86, 1.04), (3.9, 0.92, 0.08), mat_idx=5)
        add_box(bm, (bx, -2.14, 2.74), (1.3, 0.10, 0.34), mat_idx=7)

    # Área frontal de mesas de degustação (+Y)
    for mx in (-7.2, -2.4, 2.4, 7.2):
        my = 3.45
        add_cyl(bm, (mx, my, 0.24), (mx, my, 0.96), 0.06, 0.06, segs=8, mat_idx=4)
        add_box(bm, (mx, my, 0.98), (1.45, 0.92, 0.07), mat_idx=2)
        for by_off in (-0.72, 0.72):
            add_box(bm, (mx, my + by_off, 0.66), (1.35, 0.32, 0.06), mat_idx=2)
            add_box(bm, (mx - 0.5, my + by_off, 0.45), (0.08, 0.24, 0.40), mat_idx=4)
            add_box(bm, (mx + 0.5, my + by_off, 0.45), (0.08, 0.24, 0.40), mat_idx=4)

    obj = finalize_bmesh_object(
        "MercadoDosPeixes",
        bm,
        mats,
        bevel_width=0.03,
        bevel_segments=1,
        weighted_normal=True,
        uv_scale=0.35,
    )
    ensure_ground_z0([obj])
    save_blend_and_export("landmarks/mercado_peixes.blend", "mercado_peixes.glb", [obj])


# ---------------------------------------------------------------------------
# 12. mobiliario_urbano.glb (Hierárquico: Poste, Banco, Academia, Rocha, Iracema Mucuripe)
# ---------------------------------------------------------------------------

def build_mobiliario_urbano():
    reset_scene()
    m_conc = make_pbr_material("MobConcreto", "concreto_aparente", roughness=0.80, normal_strength=0.95)
    m_wood = make_pbr_material("MobMadeira", "madeira_brise", roughness=0.62, normal_strength=1.05)
    m_metal = make_pbr_material("MobMetalEscuro", base_color=(0.16, 0.19, 0.22, 1.0), metallic=0.85, roughness=0.30)
    m_led = make_pbr_material(
        "MobLedOrla", base_color=(1.0, 0.92, 0.74, 1.0), roughness=0.18, emission=(1.0, 0.84, 0.48), emission_strength=1.0
    )
    m_acad_teal = make_pbr_material("AcademiaTurquesa", base_color=(0.06, 0.55, 0.62, 1.0), metallic=0.35, roughness=0.38)
    m_acad_yel = make_pbr_material("AcademiaAmarelo", base_color=(0.94, 0.68, 0.12, 1.0), metallic=0.25, roughness=0.40)
    m_rock = make_pbr_material("GranitoEspigao", "rocha_granito", roughness=0.90, normal_strength=1.35)
    m_muc_stone = make_pbr_material("MucuripeEscultura", "concreto_aparente", roughness=0.78, normal_strength=0.95)
    m_muc_patina = make_pbr_material("MucuripePatina", "patina_iracema", roughness=0.52, normal_strength=0.9)

    all_objs = []

    def make_prop_root(name):
        emp = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(emp)
        all_objs.append(emp)
        return emp

    # 1. Prop_PosteOrla (poste curvo moderno da Nova Beira-Mar sem fiação aérea, ~8.4m)
    r_poste = make_prop_root("Prop_PosteOrla")
    bm_p = bmesh.new()
    add_cyl(bm_p, (0, 0, 0.0), (0, 0, 0.45), 0.24, 0.18, segs=10, mat_idx=0)  # Base concreto
    # Haste curva elegante (loft de 10 pontos)
    pole_rings = []
    for i in range(10):
        u = i / 9.0
        px = (max(0.0, u - 0.55) / 0.45) ** 1.8 * 1.65
        pz = 0.45 + u * 7.85 - (max(0.0, u - 0.85) ** 2) * 1.2
        rad = 0.11 * (1.0 - 0.52 * u)
        pole_rings.append(make_ring_pts((px, 0.0, pz), rad, rad, segs=8))
    add_loft(bm_p, pole_rings, mat_idx=1)
    # Luminária LED plana moderna na ponta (+X)
    add_box(bm_p, (1.82, 0.0, 8.20), (0.68, 0.30, 0.10), mat_idx=1, rot_euler=(0.0, math.radians(8.0), 0.0))
    add_box(bm_p, (1.84, 0.0, 8.14), (0.52, 0.22, 0.04), mat_idx=2, rot_euler=(0.0, math.radians(8.0), 0.0))
    obj_p = finalize_bmesh_object("PosteOrlaMesh", bm_p, [m_conc, m_metal, m_led], parent=r_poste, uv_scale=0.5)
    ensure_ground_z0([obj_p])
    all_objs.append(obj_p)

    # 2. Prop_BancoOrla (banco concreto + ripas de madeira, ~2.0m)
    r_banco = make_prop_root("Prop_BancoOrla")
    bm_b = bmesh.new()
    for sx in (-0.78, 0.78):
        add_box(bm_b, (sx, 0.0, 0.22), (0.14, 0.56, 0.44), mat_idx=0)
        add_box(bm_b, (sx, -0.22, 0.58), (0.12, 0.10, 0.34), mat_idx=0, rot_euler=(math.radians(-12.0), 0.0, 0.0))
    # Ripas do assento e encosto
    for ry in (-0.15, 0.0, 0.15):
        add_box(bm_b, (0.0, ry, 0.46), (1.95, 0.11, 0.05), mat_idx=1)
    for rz in (0.60, 0.74):
        add_box(bm_b, (0.0, -0.24, rz), (1.95, 0.05, 0.10), mat_idx=1, rot_euler=(math.radians(-12.0), 0.0, 0.0))
    obj_b = finalize_bmesh_object("BancoOrlaMesh", bm_b, [m_conc, m_wood], parent=r_banco, bevel_width=0.012, uv_scale=0.6)
    ensure_ground_z0([obj_b])
    all_objs.append(obj_b)

    # 3. Prop_Academia (aparelho duplo de academia ao ar livre)
    r_acad = make_prop_root("Prop_Academia")
    bm_a = bmesh.new()
    add_box(bm_a, (0.0, 0.0, 0.04), (2.10, 0.90, 0.08), mat_idx=0)
    add_cyl(bm_a, (0.0, 0.0, 0.08), (0.0, 0.0, 1.56), 0.065, 0.065, segs=10, mat_idx=1)  # Coluna central turquesa
    add_cyl(bm_a, (-0.82, 0.0, 1.46), (0.82, 0.0, 1.46), 0.042, 0.042, segs=8, mat_idx=2)  # Barra transversal amarela
    for sx in (-0.64, 0.64):
        # Pêndulos e pedais duplos
        for py in (-0.14, 0.14):
            add_cyl(bm_a, (sx, py, 1.44), (sx, py, 0.24), 0.025, 0.025, segs=6, mat_idx=2)
            add_box(bm_a, (sx, py, 0.22), (0.34, 0.16, 0.04), mat_idx=3)
        # Apoio de mãos
        add_cyl(bm_a, (sx, -0.24, 1.12), (sx, 0.24, 1.12), 0.024, 0.024, segs=6, mat_idx=1)
    add_box(bm_a, (0.0, 0.08, 1.62), (0.42, 0.04, 0.28), mat_idx=2)  # Placa instruções
    obj_a = finalize_bmesh_object("AcademiaOrlaMesh", bm_a, [m_conc, m_acad_teal, m_acad_yel, m_metal], parent=r_acad, uv_scale=0.6)
    ensure_ground_z0([obj_a])
    all_objs.append(obj_a)

    # 4. Prop_RochaEspigao (bloco esculpido de granito para espigões)
    r_rock = make_prop_root("Prop_RochaEspigao")
    bm_r = bmesh.new()
    bmesh.ops.create_icosphere(bm_r, subdivisions=2, radius=1.25)
    rng_r = random.Random(909)
    for v in bm_r.verts:
        # Deformação prismática de bloco costeiro de granito
        n_fac = 0.82 + 0.34 * math.sin(v.co.x * 2.1 + 0.5) * math.cos(v.co.y * 1.9)
        v.co.x *= 1.25 * n_fac + rng_r.uniform(-0.08, 0.08)
        v.co.y *= 1.02 * n_fac + rng_r.uniform(-0.08, 0.08)
        v.co.z *= 0.68 * n_fac
        if v.co.z < -0.55:
            v.co.z = -0.55
        v.co.z += 0.55
    obj_r = finalize_bmesh_object("RochaEspigaoMesh", bm_r, [m_rock], parent=r_rock, bevel_width=0.0, uv_scale=0.45, smooth=False)
    ensure_ground_z0([obj_r])
    all_objs.append(obj_r)

    # 5. Prop_EstatuaMucuripe (Iracema do Mucuripe — Corbiniano Lins 1965)
    r_muc = make_prop_root("Prop_EstatuaMucuripe")
    bm_m = bmesh.new()
    # Base de pedra escalonada + jangada escultural branca/concreto (Corbiniano Lins 1965)
    add_box(bm_m, (0.0, 0.0, 0.24), (3.6, 2.0, 0.48), mat_idx=0)
    add_box(bm_m, (0.0, 0.0, 0.74), (3.0, 1.50, 0.52), mat_idx=1)
    # Casco estilizado de jangada horizontal sobre onda de concreto (z=1.00..1.32)
    add_loft(
        bm_m,
        [
            make_ring_pts((-1.35, 0.0, 1.12), 0.12, 0.44, segs=10, tilt_y=math.pi * 0.5),
            make_ring_pts((0.0, 0.0, 1.12), 0.14, 0.48, segs=10, tilt_y=math.pi * 0.5),
            make_ring_pts((1.15, 0.0, 1.22), 0.11, 0.38, segs=10, tilt_y=math.pi * 0.5),
            make_ring_pts((1.48, 0.0, 1.36), 0.07, 0.16, segs=10, tilt_y=math.pi * 0.5),
        ],
        mat_idx=1,
    )
    add_cyl(bm_m, (0.18, 0.0, 1.24), (0.02, 0.0, 3.22), 0.045, 0.028, segs=8, mat_idx=2)

    # Martim (figura masculina esculpida com loft segurando mastro/vela)
    martim_rings = [
        make_ring_pts((-0.38, 0.12, 1.24), 0.11, 0.13, segs=10),
        make_ring_pts((-0.35, 0.12, 1.75), 0.10, 0.12, segs=10),
        make_ring_pts((-0.32, 0.12, 2.15), 0.11, 0.15, segs=10),
        make_ring_pts((-0.28, 0.12, 2.55), 0.12, 0.21, segs=10),
        make_ring_pts((-0.26, 0.12, 2.70), 0.065, 0.065, segs=10),
        make_ring_pts((-0.24, 0.12, 2.88), 0.095, 0.085, segs=10),
        make_ring_pts((-0.24, 0.12, 2.98), 0.045, 0.045, segs=10),
    ]
    add_loft(bm_m, martim_rings, mat_idx=1)
    add_cyl(bm_m, (-0.28, 0.26, 2.50), (0.04, 0.04, 2.56), 0.042, 0.035, segs=6, mat_idx=1)

    # Iracema (figura feminina esculpida voltada para +X com cabelos longos e braço estendido)
    iracema_m_rings = [
        make_ring_pts((0.46, -0.10, 1.26), 0.14, 0.16, segs=10),
        make_ring_pts((0.48, -0.10, 1.74), 0.12, 0.13, segs=10),
        make_ring_pts((0.49, -0.10, 2.08), 0.09, 0.11, segs=10),
        make_ring_pts((0.52, -0.10, 2.46), 0.11, 0.17, segs=10),
        make_ring_pts((0.54, -0.10, 2.60), 0.058, 0.058, segs=10),
        make_ring_pts((0.56, -0.10, 2.76), 0.085, 0.075, segs=10),
        make_ring_pts((0.54, -0.10, 2.86), 0.042, 0.042, segs=10),
    ]
    add_loft(bm_m, iracema_m_rings, mat_idx=1)
    add_cyl(bm_m, (0.54, -0.22, 2.46), (0.98, -0.14, 2.58), 0.040, 0.030, segs=6, mat_idx=1)
    add_loft(
        bm_m,
        [
            make_ring_pts((0.50, -0.10, 2.78), 0.07, 0.08, segs=7),
            make_ring_pts((0.26, -0.10, 2.64), 0.06, 0.07, segs=7),
            make_ring_pts((0.08, -0.12, 2.34), 0.03, 0.04, segs=7),
        ],
        mat_idx=2,
    )

    # Moacir (cesto/berço) + cão Jati esculpido à proa (+X)
    add_cyl(bm_m, (0.14, -0.22, 1.24), (0.14, -0.22, 1.56), 0.15, 0.19, segs=10, mat_idx=2)
    add_loft(
        bm_m,
        [
            make_ring_pts((0.82, 0.14, 1.44), 0.10, 0.12, segs=8, tilt_y=math.pi * 0.5),
            make_ring_pts((1.10, 0.14, 1.48), 0.11, 0.12, segs=8, tilt_y=math.pi * 0.5),
            make_ring_pts((1.22, 0.14, 1.66), 0.08, 0.08, segs=8, tilt_y=math.pi * 0.5),
        ],
        mat_idx=2,
    )
    add_cyl(bm_m, (0.86, 0.07, 1.26), (0.86, 0.07, 1.44), 0.03, 0.03, segs=6, mat_idx=2)
    add_cyl(bm_m, (1.08, 0.21, 1.26), (1.08, 0.21, 1.46), 0.03, 0.03, segs=6, mat_idx=2)

    obj_m = finalize_bmesh_object("EstatuaMucuripeMesh", bm_m, [m_rock, m_muc_stone, m_muc_patina], parent=r_muc, uv_scale=0.5)
    ensure_ground_z0([obj_m])
    all_objs.append(obj_m)

    save_blend_and_export("urban/mobiliario_urbano.blend", "mobiliario_urbano.glb", all_objs, hierarchical=True)


# ---------------------------------------------------------------------------
# Executor principal
# ---------------------------------------------------------------------------

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    builders = [
        build_edificio_orla_luxo,
        build_edificio_orla_var2,
        build_hotel_beira_mar,
        build_coqueiro_fortaleza,
        build_quiosque_orla,
        build_estatua_iracema,
        build_jangada_cearense,
        build_farol_mucuripe,
        build_veiculo_urbano,
        build_feirinha_pavilhao,
        build_mercado_peixes,
        build_mobiliario_urbano,
    ]
    for fn in builders:
        fn()
    print("All 12 Fortaleza 3D assets built (.blend + .glb).")


if __name__ == "__main__":
    main()
