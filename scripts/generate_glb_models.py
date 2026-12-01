#!/usr/bin/env python3
"""
Compilador de modelos 3D glTF 2.0 binários (.glb) para o projeto Fortaleza de Bike.
Gera 8 assets arquitetônicos, esculturais e urbanos multi-materiais em public/assets/models/.
"""

import json
import math
import os
import struct

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "assets", "models")


def v_sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def v_add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def v_cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def v_norm(v):
    l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if l < 1e-8:
        return (0.0, 1.0, 0.0)
    return (v[0] / l, v[1] / l, v[2] / l)


class MeshBuilder:
    """Acumula triângulos com vértices, normais e cores por material para exportação GLB."""

    def __init__(self, name="Mesh"):
        self.name = name
        # material_index -> {pos: [], norm: [], col: [], idx: []}
        self.parts = {}

    def _part(self, mat_idx):
        if mat_idx not in self.parts:
            self.parts[mat_idx] = {"pos": [], "norm": [], "col": [], "idx": []}
        return self.parts[mat_idx]

    def add_triangle_flat(self, p0, p1, p2, mat_idx, color=(1.0, 1.0, 1.0, 1.0)):
        p = self._part(mat_idx)
        n = v_norm(v_cross(v_sub(p1, p0), v_sub(p2, p0)))
        base = len(p["pos"])
        for pt in (p0, p1, p2):
            p["pos"].append(pt)
            p["norm"].append(n)
            p["col"].append(color)
        p["idx"].extend((base, base + 1, base + 2))

    def add_quad_flat(self, p0, p1, p2, p3, mat_idx, color=(1.0, 1.0, 1.0, 1.0)):
        self.add_triangle_flat(p0, p1, p2, mat_idx, color)
        self.add_triangle_flat(p0, p2, p3, mat_idx, color)

    def add_box(self, cx, cy, cz, sx, sy, sz, mat_idx, color=(1.0, 1.0, 1.0, 1.0), rot_y=0.0):
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        corners = [
            (-hx, -hy, -hz),
            (hx, -hy, -hz),
            (hx, hy, -hz),
            (-hx, hy, -hz),
            (-hx, -hy, hz),
            (hx, -hy, hz),
            (hx, hy, hz),
            (-hx, hy, hz),
        ]
        ca, sa = math.cos(rot_y), math.sin(rot_y)
        pts = []
        for x, y, z in corners:
            rx = x * ca + z * sa + cx
            rz = -x * sa + z * ca + cz
            pts.append((rx, y + cy, rz))
        faces = [
            (4, 5, 6, 7),  # +Z
            (1, 0, 3, 2),  # -Z
            (5, 1, 2, 6),  # +X
            (0, 4, 7, 3),  # -X
            (7, 6, 2, 3),  # +Y
            (0, 1, 5, 4),  # -Y
        ]
        for a, b, c, d in faces:
            self.add_quad_flat(pts[a], pts[b], pts[c], pts[d], mat_idx, color)

    def add_cylinder(
        self,
        cx,
        cy,
        cz,
        r_bot,
        r_top,
        height,
        segs,
        mat_idx,
        color=(1.0, 1.0, 1.0, 1.0),
        cap_top=True,
        cap_bot=True,
        tilt_x=0.0,
        tilt_z=0.0,
    ):
        p = self._part(mat_idx)
        base = len(p["pos"])
        rings = []
        ct_x, st_x = math.cos(tilt_x), math.sin(tilt_x)
        ct_z, st_z = math.cos(tilt_z), math.sin(tilt_z)

        def xform(x, y, z):
            # rotate Z then X
            x1 = x * ct_z - y * st_z
            y1 = x * st_z + y * ct_z
            y2 = y1 * ct_x - z * st_x
            z2 = y1 * st_x + z * ct_x
            return (x1 + cx, y2 + cy, z2 + cz)

        for iy, (y, r) in enumerate([(-height * 0.5, r_bot), (height * 0.5, r_top)]):
            ring = []
            for i in range(segs + 1):
                a = (i / segs) * math.pi * 2.0
                ca, sa = math.cos(a), math.sin(a)
                pt = xform(ca * r, y, sa * r)
                n_raw = (ca, (r_bot - r_top) / max(height, 1e-4), sa)
                nx, ny, nz = v_norm(n_raw)
                nx1 = nx * ct_z - ny * st_z
                ny1 = nx * st_z + ny * ct_z
                ny2 = ny1 * ct_x - nz * st_x
                nz2 = ny1 * st_x + nz * ct_x
                p["pos"].append(pt)
                p["norm"].append(v_norm((nx1, ny2, nz2)))
                p["col"].append(color)
                ring.append(base + iy * (segs + 1) + i)
            rings.append(ring)

        for i in range(segs):
            a0, a1 = rings[0][i], rings[0][i + 1]
            b0, b1 = rings[1][i], rings[1][i + 1]
            p["idx"].extend((a0, b0, a1, a1, b0, b1))

        if cap_top and r_top > 1e-5:
            tc = xform(0.0, height * 0.5, 0.0)
            for i in range(segs):
                a = (i / segs) * math.pi * 2.0
                b = ((i + 1) / segs) * math.pi * 2.0
                p0 = xform(math.cos(a) * r_top, height * 0.5, math.sin(a) * r_top)
                p1 = xform(math.cos(b) * r_top, height * 0.5, math.sin(b) * r_top)
                self.add_triangle_flat(tc, p1, p0, mat_idx, color)
        if cap_bot and r_bot > 1e-5:
            bc = xform(0.0, -height * 0.5, 0.0)
            for i in range(segs):
                a = (i / segs) * math.pi * 2.0
                b = ((i + 1) / segs) * math.pi * 2.0
                p0 = xform(math.cos(a) * r_bot, -height * 0.5, math.sin(a) * r_bot)
                p1 = xform(math.cos(b) * r_bot, -height * 0.5, math.sin(b) * r_bot)
                self.add_triangle_flat(bc, p0, p1, mat_idx, color)

    def add_sphere(self, cx, cy, cz, rx, ry, rz, segs_u, segs_v, mat_idx, color=(1.0, 1.0, 1.0, 1.0)):
        p = self._part(mat_idx)
        base = len(p["pos"])
        for iv in range(segs_v + 1):
            phi = (iv / segs_v) * math.pi
            sp, cp = math.sin(phi), math.cos(phi)
            for iu in range(segs_u + 1):
                theta = (iu / segs_u) * math.pi * 2.0
                ct, st = math.cos(theta), math.sin(theta)
                nx, ny, nz = sp * ct, cp, sp * st
                p["pos"].append((cx + nx * rx, cy + ny * ry, cz + nz * rz))
                p["norm"].append(v_norm((nx / max(rx, 1e-4), ny / max(ry, 1e-4), nz / max(rz, 1e-4))))
                p["col"].append(color)
        stride = segs_u + 1
        for iv in range(segs_v):
            for iu in range(segs_u):
                a = base + iv * stride + iu
                b = a + 1
                c = a + stride
                d = c + 1
                p["idx"].extend((a, c, b, b, c, d))

    def add_tube_path(self, points, radii, segs, mat_idx, color=(1.0, 1.0, 1.0, 1.0)):
        """Varre uma seção circular ao longo de pontos 3D com raios variáveis."""
        p = self._part(mat_idx)
        base = len(p["pos"])
        n_pts = len(points)
        rings = []
        for k in range(n_pts):
            pt = points[k]
            r = radii[k]
            if k == 0:
                tang = v_norm(v_sub(points[1], points[0]))
            elif k == n_pts - 1:
                tang = v_norm(v_sub(points[-1], points[-2]))
            else:
                tang = v_norm(v_sub(points[k + 1], points[k - 1]))
            up_ref = (1.0, 0.0, 0.0) if abs(tang[1]) > 0.9 else (0.0, 1.0, 0.0)
            right = v_norm(v_cross(tang, up_ref))
            up = v_norm(v_cross(right, tang))
            ring = []
            for i in range(segs + 1):
                a = (i / segs) * math.pi * 2.0
                ca, sa = math.cos(a), math.sin(a)
                nx = right[0] * ca + up[0] * sa
                ny = right[1] * ca + up[1] * sa
                nz = right[2] * ca + up[2] * sa
                p["pos"].append((pt[0] + nx * r, pt[1] + ny * r, pt[2] + nz * r))
                p["norm"].append((nx, ny, nz))
                p["col"].append(color)
                ring.append(base + k * (segs + 1) + i)
            rings.append(ring)
        for k in range(n_pts - 1):
            for i in range(segs):
                a0, a1 = rings[k][i], rings[k][i + 1]
                b0, b1 = rings[k + 1][i], rings[k + 1][i + 1]
                p["idx"].extend((a0, b0, a1, a1, b0, b1))


def export_glb(filepath, materials, mesh_builders):
    """Empacota materiais e MeshBuilders em um arquivo .glb glTF 2.0 válido."""
    bin_data = bytearray()
    buffer_views = []
    accessors = []
    meshes_json = []
    nodes_json = []

    def append_bytes(raw_bytes, target=None):
        while len(bin_data) % 4 != 0:
            bin_data.append(0)
        offset = len(bin_data)
        bin_data.extend(raw_bytes)
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw_bytes)}
        if target is not None:
            view["target"] = target
        idx = len(buffer_views)
        buffer_views.append(view)
        return idx

    for m_idx, mb in enumerate(mesh_builders):
        primitives = []
        for mat_idx, part in sorted(mb.parts.items()):
            if not part["idx"]:
                continue
            count = len(part["pos"])
            min_p = [min(v[i] for v in part["pos"]) for i in range(3)]
            max_p = [max(v[i] for v in part["pos"]) for i in range(3)]

            pos_bytes = b"".join(struct.pack("<3f", *v) for v in part["pos"])
            norm_bytes = b"".join(struct.pack("<3f", *n) for n in part["norm"])
            col_bytes = b"".join(struct.pack("<4f", *c) for c in part["col"])
            idx_bytes = b"".join(struct.pack("<I", i) for i in part["idx"])

            bv_pos = append_bytes(pos_bytes, 34962)
            bv_norm = append_bytes(norm_bytes, 34962)
            bv_col = append_bytes(col_bytes, 34962)
            bv_idx = append_bytes(idx_bytes, 34963)

            acc_pos = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_pos,
                    "componentType": 5126,
                    "count": count,
                    "type": "VEC3",
                    "min": min_p,
                    "max": max_p,
                }
            )
            acc_norm = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_norm,
                    "componentType": 5126,
                    "count": count,
                    "type": "VEC3",
                }
            )
            acc_col = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_col,
                    "componentType": 5126,
                    "count": count,
                    "type": "VEC4",
                }
            )
            acc_idx = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_idx,
                    "componentType": 5125,
                    "count": len(part["idx"]),
                    "type": "SCALAR",
                }
            )

            primitives.append(
                {
                    "attributes": {
                        "POSITION": acc_pos,
                        "NORMAL": acc_norm,
                        "COLOR_0": acc_col,
                    },
                    "indices": acc_idx,
                    "material": mat_idx,
                }
            )

        if primitives:
            meshes_json.append({"name": mb.name, "primitives": primitives})
            nodes_json.append({"name": mb.name, "mesh": len(meshes_json) - 1})

    while len(bin_data) % 4 != 0:
        bin_data.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "Fortaleza de Bike Python 3D Pipeline"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes_json)))}],
        "nodes": nodes_json,
        "meshes": meshes_json,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_data)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    with open(filepath, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_data), 0x004E4942))
        f.write(bin_data)
    print(f"Exported {os.path.basename(filepath)} ({total_len} bytes, {len(meshes_json)} meshes)")


def make_mat(name, base, metal=0.0, rough=0.7, emissive=(0.0, 0.0, 0.0), double_sided=False, alpha=1.0):
    m = {
        "name": name,
        "pbrMetallicRoughness": {
            "baseColorFactor": [base[0], base[1], base[2], alpha],
            "metallicFactor": metal,
            "roughnessFactor": rough,
        },
        "emissiveFactor": list(emissive),
        "doubleSided": double_sided,
    }
    if alpha < 1.0:
        m["alphaMode"] = "BLEND"
    return m


# ---------------------------------------------------------------------------
# 1. Edifício Residencial de Luxo da Beira-Mar
# ---------------------------------------------------------------------------
def build_edificio_orla_luxo():
    mats = [
        make_mat("StonePodium", (0.24, 0.27, 0.30), 0.05, 0.72),
        make_mat("TowerConcrete", (0.82, 0.84, 0.86), 0.08, 0.55),
        make_mat("WarmLobby", (0.98, 0.82, 0.54), 0.0, 0.25, (0.95, 0.72, 0.38)),
        make_mat("GlassBalcony", (0.14, 0.42, 0.56), 0.75, 0.14, (0.04, 0.16, 0.24), alpha=0.82),
        make_mat("LitWindowWarm", (0.98, 0.84, 0.56), 0.0, 0.2, (0.88, 0.66, 0.32)),
        make_mat("LitWindowCyan", (0.58, 0.90, 0.98), 0.0, 0.2, (0.28, 0.65, 0.82)),
        make_mat("RoofCrown", (0.16, 0.20, 0.24), 0.6, 0.35, (0.05, 0.08, 0.10)),
    ]
    mb = MeshBuilder("EdificioOrlaLuxo")
    # Pódio térreo + colunata
    mb.add_box(0, 1.8, 0, 14.0, 3.6, 13.0, 0)
    mb.add_box(0, 1.9, -6.2, 11.4, 3.0, 1.0, 2)  # Lobby envidraçado iluminado
    for x in (-6.0, -3.0, 0.0, 3.0, 6.0):
        mb.add_box(x, 1.8, -6.4, 0.55, 3.6, 0.75, 1)

    # 14 andares residenciais com varandas salientes panorâmicas
    floors = 14
    floor_h = 2.65
    for f in range(floors):
        y = 3.6 + f * floor_h + floor_h * 0.5
        # Núcleo do andar
        mb.add_box(0, y, 0.3, 11.4, floor_h - 0.18, 10.0, 1)
        # Laje da varanda saliente voltada para o mar (-Z) e laterais
        mb.add_box(0, y - floor_h * 0.45, -1.2, 13.2, 0.28, 12.2, 1)
        # Guarda-corpo de vidro azul-ciano das varandas
        mb.add_box(0, y - 0.55, -7.2, 13.0, 0.92, 0.18, 3)
        mb.add_box(-6.55, y - 0.55, -1.2, 0.18, 0.92, 12.0, 3)
        mb.add_box(6.55, y - 0.55, -1.2, 0.18, 0.92, 12.0, 3)

        # Janelas iluminadas variadas
        for col in range(-2, 3):
            mat_w = 4 if ((f + col) % 3 != 0) else 5
            if (f * 5 + col) % 4 == 0:
                continue
            mb.add_box(col * 2.1, y + 0.1, -4.85, 1.5, 1.45, 0.2, mat_w)
            mb.add_box(col * 2.1, y + 0.1, 5.4, 1.5, 1.45, 0.2, mat_w)

    # Aletas arquitetônicas verticais e cobertura iluminada
    top_y = 3.6 + floors * floor_h
    mb.add_box(-5.9, 3.6 + floors * floor_h * 0.5, -5.8, 0.55, floors * floor_h, 0.8, 1)
    mb.add_box(5.9, 3.6 + floors * floor_h * 0.5, -5.8, 0.55, floors * floor_h, 0.8, 1)
    mb.add_box(0, top_y + 0.65, 0, 12.6, 1.3, 11.2, 6)
    mb.add_box(0, top_y + 1.45, -4.8, 12.4, 0.22, 0.4, 4)  # Friso LED no topo

    export_glb(os.path.join(OUT_DIR, "edificio_orla_luxo.glb"), mats, [mb])


# ---------------------------------------------------------------------------
# 2. Hotel Beira-Mar Clássico
# ---------------------------------------------------------------------------
def build_hotel_beira_mar():
    mats = [
        make_mat("FacadeCream", (0.86, 0.83, 0.78), 0.05, 0.62),
        make_mat("WarmStone", (0.28, 0.26, 0.25), 0.1, 0.72),
        make_mat("HotelGlass", (0.12, 0.26, 0.36), 0.75, 0.18, (0.04, 0.10, 0.15)),
        make_mat("MarqueeGlow", (1.0, 0.84, 0.50), 0.0, 0.2, (0.95, 0.72, 0.34)),
        make_mat("CyanPool", (0.28, 0.88, 0.98), 0.1, 0.12, (0.18, 0.72, 0.88)),
    ]
    mb = MeshBuilder("HotelBeiraMar")
    # Base ampla + marquise iluminada
    mb.add_box(0, 2.1, 0, 16.5, 4.2, 13.5, 1)
    mb.add_box(0, 3.5, -7.8, 10.0, 0.5, 3.2, 0)
    mb.add_box(0, 3.2, -7.8, 9.6, 0.18, 2.8, 3)
    mb.add_box(0, 1.6, -6.9, 9.0, 2.8, 0.4, 3)

    # Torre escalonada de 11 andares com brises horizontais
    floors = 11
    fh = 2.5
    for f in range(floors):
        w = 14.5 if f < 6 else 11.5
        d = 10.6 if f < 6 else 9.0
        y = 4.2 + f * fh + fh * 0.5
        mb.add_box(0, y, 0.6, w, fh - 0.18, d, 0)
        mb.add_box(0, y - fh * 0.45, 0.2, w + 0.9, 0.24, d + 1.0, 0)
        cols = 5 if f < 6 else 4
        for c in range(cols):
            wx = (c - (cols - 1) * 0.5) * 2.4
            mat_w = 3 if (f + c) % 3 != 1 else 2
            mb.add_box(wx, y + 0.05, 0.6 - d * 0.5 - 0.05, 1.65, 1.35, 0.16, mat_w)
            mb.add_box(wx, y + 0.05, 0.6 + d * 0.5 + 0.05, 1.65, 1.35, 0.16, mat_w)

    top_y = 4.2 + floors * fh
    mb.add_box(0, top_y + 0.5, 0.6, 10.8, 1.0, 8.2, 1)
    mb.add_box(0, top_y + 1.05, -1.8, 7.6, 0.2, 3.2, 4)  # Deck iluminado no rooftop

    export_glb(os.path.join(OUT_DIR, "hotel_beira_mar.glb"), mats, [mb])


# ---------------------------------------------------------------------------
# 3. Quiosque / Barraca da Orla
# ---------------------------------------------------------------------------
def build_quiosque_orla():
    mats = [
        make_mat("WoodDeck", (0.48, 0.31, 0.18), 0.02, 0.84),
        make_mat("ThatchRoof", (0.76, 0.60, 0.36), 0.0, 0.92),
        make_mat("WarmLight", (1.0, 0.85, 0.52), 0.0, 0.2, (1.0, 0.76, 0.36)),
        make_mat("UmbrellaRed", (0.90, 0.22, 0.22), 0.05, 0.65, (0.14, 0.02, 0.02)),
        make_mat("Chrome", (0.78, 0.82, 0.86), 0.85, 0.25),
    ]
    mb = MeshBuilder("QuiosqueOrla")
    # Deck e balcão octogonal
    mb.add_cylinder(0, 0.12, 0, 3.2, 3.3, 0.24, 8, 0)
    mb.add_cylinder(0, 0.72, 0, 1.45, 1.55, 1.1, 8, 0)
    mb.add_cylinder(0, 1.32, 0, 1.78, 1.78, 0.12, 8, 0)

    # 4 pilares de madeira + telhado tropical cônico duplo
    for i in range(4):
        a = (i / 4.0) * math.pi * 2.0 + math.pi * 0.25
        mb.add_cylinder(math.cos(a) * 1.35, 2.0, math.sin(a) * 1.35, 0.09, 0.08, 3.4, 8, 0)
    mb.add_cylinder(0, 3.65, 0, 3.2, 0.2, 1.35, 10, 1)
    mb.add_cylinder(0, 4.35, 0, 1.2, 0.05, 0.65, 10, 1)
    # Luminária central quente
    mb.add_sphere(0, 2.85, 0, 0.28, 0.24, 0.28, 10, 8, 2)

    # Bancos ao redor do balcão
    for i in range(5):
        a = (i / 5.0) * math.pi * 2.0
        bx, bz = math.cos(a) * 2.15, math.sin(a) * 2.15
        mb.add_cylinder(bx, 0.45, bz, 0.04, 0.04, 0.65, 6, 4)
        mb.add_cylinder(bx, 0.78, bz, 0.22, 0.22, 0.08, 8, 0)

    # Guarda-sol + mesinha lateral
    mb.add_cylinder(2.9, 1.25, 1.4, 0.04, 0.04, 2.3, 6, 4)
    mb.add_cylinder(2.9, 2.35, 1.4, 1.35, 0.05, 0.45, 10, 3)
    mb.add_cylinder(2.9, 0.78, 1.4, 0.55, 0.55, 0.08, 10, 0)

    export_glb(os.path.join(OUT_DIR, "quiosque_orla.glb"), mats, [mb])


# ---------------------------------------------------------------------------
# 4. Estátua de Iracema Guardiã
# ---------------------------------------------------------------------------
def build_estatua_iracema():
    mats = [
        make_mat("GranitePlinth", (0.28, 0.31, 0.34), 0.08, 0.78),
        make_mat("UplightAmber", (1.0, 0.80, 0.45), 0.0, 0.2, (1.0, 0.68, 0.28)),
        make_mat("BronzePatina", (0.64, 0.46, 0.26), 0.78, 0.26, (0.14, 0.08, 0.02)),
    ]
    mb = MeshBuilder("EstatuaIracema")
    # Pedestal escalonado + anel iluminado
    mb.add_cylinder(0, 0.3, 0, 3.1, 2.9, 0.6, 12, 0)
    mb.add_cylinder(0, 1.45, 0, 2.0, 1.65, 1.7, 12, 0)
    mb.add_cylinder(0, 2.35, 0, 1.78, 1.78, 0.14, 16, 1)

    y0 = 2.42
    # Pernas em passo dinâmico
    mb.add_tube_path([(0.0, y0, -0.16), (0.12, y0 + 0.75, -0.14), (0.05, y0 + 1.45, -0.12)], [0.16, 0.13, 0.14], 8, 2)
    mb.add_tube_path([(-0.18, y0, 0.16), (-0.05, y0 + 0.75, 0.14), (0.05, y0 + 1.45, 0.12)], [0.15, 0.12, 0.14], 8, 2)
    # Quadril e torso curvado à frente
    mb.add_sphere(0.04, y0 + 1.48, 0, 0.24, 0.22, 0.26, 10, 8, 2)
    mb.add_tube_path([(0.04, y0 + 1.5, 0), (0.12, y0 + 2.15, 0), (0.20, y0 + 2.68, 0)], [0.22, 0.19, 0.24], 10, 2)
    # Cabeça + cabelos longos esvoaçantes para trás (-X)
    mb.add_sphere(0.26, y0 + 2.98, 0, 0.21, 0.25, 0.19, 12, 10, 2)
    mb.add_tube_path([(0.16, y0 + 3.05, 0), (-0.25, y0 + 2.98, 0.04), (-0.82, y0 + 2.75, 0.08), (-1.28, y0 + 2.48, 0.10)], [0.19, 0.16, 0.11, 0.04], 8, 2)
    # Braço estendido + grande arco voltado para o mar (+X)
    mb.add_tube_path([(0.22, y0 + 2.55, -0.18), (0.65, y0 + 2.52, -0.10), (1.05, y0 + 2.52, 0.0)], [0.09, 0.075, 0.065], 8, 2)
    mb.add_tube_path([(0.18, y0 + 2.55, 0.18), (0.48, y0 + 2.52, 0.14), (0.68, y0 + 2.52, 0.05)], [0.09, 0.075, 0.065], 8, 2)

    bow_pts = []
    for i in range(13):
        t = (i / 12.0 - 0.5) * math.pi * 0.92
        bx = 0.85 + math.cos(t) * 0.42
        by = y0 + 2.52 + math.sin(t) * 1.15
        bow_pts.append((bx, by, 0.0))
    mb.add_tube_path(bow_pts, [0.045] * len(bow_pts), 8, 2)
    # Flecha brilhante apontada para o horizonte
    mb.add_tube_path([(0.68, y0 + 2.52, 0.0), (1.75, y0 + 2.52, 0.0)], [0.025, 0.02], 6, 1)

    export_glb(os.path.join(OUT_DIR, "estatua_iracema.glb"), mats, [mb])


# ---------------------------------------------------------------------------
# 5. Jangada Cearense (casco de 6 toras + banco + mastro + vela curva)
# ---------------------------------------------------------------------------
def build_jangada_cearense():
    mats = [
        make_mat("WoodLogs", (0.58, 0.40, 0.24), 0.02, 0.86),
        make_mat("DarkWood", (0.38, 0.24, 0.14), 0.02, 0.88),
        make_mat("SailCanvas", (0.97, 0.97, 0.96), 0.0, 0.58, (0.08, 0.08, 0.08), double_sided=True),
    ]
    hull_mb = MeshBuilder("JangadaHull")
    # 6 toras de piúba arqueadas na proa (+X)
    for k in range(6):
        z = (k - 2.5) * 0.30
        pts = [
            (-2.6, 0.06, z),
            (-1.2, 0.05, z),
            (0.4, 0.06, z),
            (1.9, 0.14, z * 0.88),
            (2.9, 0.36, z * 0.62),
        ]
        hull_mb.add_tube_path(pts, [0.14, 0.15, 0.15, 0.13, 0.09], 8, 0)
    # Travessas e banco do jangadeiro
    hull_mb.add_box(0.2, 0.24, 0, 0.24, 0.10, 1.9, 1)
    hull_mb.add_box(-1.3, 0.24, 0, 0.24, 0.10, 1.9, 1)
    hull_mb.add_box(-0.7, 0.58, 0, 0.42, 0.12, 1.3, 1)
    hull_mb.add_cylinder(-0.7, 0.36, -0.5, 0.06, 0.06, 0.42, 6, 1)
    hull_mb.add_cylinder(-0.7, 0.36, 0.5, 0.06, 0.06, 0.42, 6, 1)
    # Samburá (cesto de pesca) + remo de leme
    hull_mb.add_cylinder(-1.45, 0.42, 0.38, 0.26, 0.30, 0.44, 10, 1)
    hull_mb.add_tube_path([(-2.5, 0.28, 0), (-3.5, -0.15, 0)], [0.04, 0.07], 6, 1)
    # Mastro e retranca
    hull_mb.add_tube_path([(0.55, 0.18, 0), (0.35, 3.2, 0), (0.12, 6.4, 0)], [0.08, 0.065, 0.04], 8, 1)
    hull_mb.add_tube_path([(0.45, 0.88, 0), (-3.7, 1.15, 0)], [0.05, 0.035], 6, 1)

    sail_mb = MeshBuilder("Sail")
    # Vela latina em malha curva suave (material 2)
    su, sv = 10, 10
    p = sail_mb._part(2)
    for iv in range(sv + 1):
        v = iv / sv
        row_len = 4.2 * (1.0 - v * 0.94)
        top_x = 0.45 - v * 0.33
        for iu in range(su + 1):
            u = iu / su
            x = top_x - (1.0 - u) * row_len
            y = 0.90 + v * 5.45
            belly = math.sin(u * math.pi) * math.sin(v * math.pi * 0.88) * 0.72
            p["pos"].append((x, y, belly))
            p["norm"].append(v_norm((0.0, 0.12, 1.0)))
            p["col"].append((1.0, 1.0, 1.0, 1.0))
    stride = su + 1
    for iv in range(sv):
        for iu in range(su):
            a = iv * stride + iu
            b = a + 1
            c = a + stride
            d = c + 1
            p["idx"].extend((a, b, c, b, d, c))

    export_glb(os.path.join(OUT_DIR, "jangada_cearense.glb"), mats, [hull_mb, sail_mb])


# ---------------------------------------------------------------------------
# 6. Coqueiro Cearense Esculpido
# ---------------------------------------------------------------------------
def build_coqueiro_fortaleza():
    mats = [
        make_mat("PalmTrunk", (0.45, 0.33, 0.23), 0.0, 0.90),
        make_mat("PalmFrond", (0.20, 0.58, 0.28), 0.02, 0.68, double_sided=True),
        make_mat("CoconutGreen", (0.34, 0.56, 0.16), 0.04, 0.55),
    ]
    mb = MeshBuilder("CoqueiroFortaleza")
    # Tronco orgânico em S suave com anéis naturais
    pts = []
    radii = []
    steps = 12
    for i in range(steps + 1):
        t = i / steps
        x = math.sin(t * math.pi * 0.85) * 0.95 + t * 0.35
        y = t * 6.8
        r = 0.30 * (1.0 - t * 0.55) + (0.04 if i == 0 else 0.0)
        pts.append((x, y, 0.0))
        radii.append(r)
    mb.add_tube_path(pts, radii, 10, 0)

    cx, cy = pts[-1][0], pts[-1][1]
    # Cacho de cocos verdes sob a copa
    for i in range(6):
        a = (i / 6.0) * math.pi * 2.0
        mb.add_sphere(cx + math.cos(a) * 0.24, cy - 0.32 - (i % 2) * 0.12, math.sin(a) * 0.24, 0.14, 0.18, 0.14, 8, 6, 2)

    # 12 palmas arqueadas com folhagem V-fold
    p = mb._part(1)
    for f_idx in range(12):
        outer = f_idx < 8
        yaw = (f_idx / (8 if outer else 4)) * math.pi * 2.0 + (0.2 if not outer else 0.0)
        length = 2.85 if outer else 2.05
        droop = 1.35 if outer else 0.70
        pitch = 0.22 if outer else 0.62
        cy_f = cy + (0.0 if outer else 0.15)
        ca, sa = math.cos(yaw), math.sin(yaw)

        base = len(p["pos"])
        segs = 8
        for i in range(segs + 1):
            t = i / segs
            lx = t * length
            ly = math.sin(t * math.pi * 0.72) * 0.55 + t * pitch - t * t * droop
            w = 0.62 * math.sin(math.pow(t, 0.55) * math.pi) + 0.03 * (1.0 - t)
            for edge_z, edge_y in ((-w, -0.10 * t), (0.0, 0.05), (w, -0.10 * t)):
                wx = cx + lx * ca - edge_z * sa
                wz = lx * sa + edge_z * ca
                wy = cy_f + ly + edge_y
                p["pos"].append((wx, wy, wz))
                p["norm"].append((0.0, 1.0, 0.0))
                p["col"].append((1.0, 1.0, 1.0, 1.0))
        for i in range(segs):
            b = base + i * 3
            n = b + 3
            p["idx"].extend((b, n, b + 1, b + 1, n, n + 1, b + 1, n + 1, b + 2, b + 2, n + 1, n + 2))

    export_glb(os.path.join(OUT_DIR, "coqueiro_fortaleza.glb"), mats, [mb])


# ---------------------------------------------------------------------------
# 7. Farol do Mucuripe
# ---------------------------------------------------------------------------
def build_farol_mucuripe():
    mats = [
        make_mat("StoneFort", (0.34, 0.37, 0.40), 0.05, 0.85),
        make_mat("TowerWhite", (0.92, 0.93, 0.91), 0.05, 0.48),
        make_mat("TowerRed", (0.82, 0.18, 0.15), 0.08, 0.45),
        make_mat("BeaconGlow", (1.0, 0.94, 0.72), 0.0, 0.1, (1.0, 0.85, 0.42)),
    ]
    mb = MeshBuilder("FarolMucuripe")
    # Base octogonal
    mb.add_cylinder(0, 1.2, 0, 4.6, 4.1, 2.4, 8, 0)
    mb.add_box(0, 1.4, -3.9, 1.2, 2.0, 0.4, 2)

    # Torre cônica com 7 faixas alternadas vermelho/branco
    bands = 7
    total_h = 20.5
    bh = total_h / bands
    for i in range(bands):
        t0 = i / bands
        t1 = (i + 1) / bands
        r0 = 2.65 - t0 * 1.1
        r1 = 2.65 - t1 * 1.1
        mb.add_cylinder(0, 2.4 + (i + 0.5) * bh, 0, r0, r1, bh + 0.02, 16, 2 if i % 2 == 0 else 1, cap_top=False, cap_bot=False)

    top_y = 2.4 + total_h
    mb.add_cylinder(0, top_y + 0.35, 0, 2.2, 2.4, 0.7, 16, 2)
    # Lanternim emissivo e cúpula vermelha
    mb.add_cylinder(0, top_y + 1.8, 0, 1.25, 1.25, 2.2, 14, 3)
    mb.add_cylinder(0, top_y + 3.6, 0, 1.6, 0.08, 1.5, 14, 2)
    mb.add_cylinder(0, top_y + 4.7, 0, 0.06, 0.03, 1.2, 8, 2)

    export_glb(os.path.join(OUT_DIR, "farol_mucuripe.glb"), mats, [mb])


# ---------------------------------------------------------------------------
# 8. Veículo Urbano (trânsito vivo na avenida)
# ---------------------------------------------------------------------------
def build_veiculo_urbano():
    mats = [
        make_mat("CarPaint", (0.85, 0.87, 0.90), 0.72, 0.24),
        make_mat("CabinGlass", (0.08, 0.14, 0.20), 0.85, 0.08),
        make_mat("TrimDark", (0.12, 0.13, 0.15), 0.2, 0.75),
        make_mat("AlloyRim", (0.76, 0.80, 0.84), 0.9, 0.22),
        make_mat("Headlight", (1.0, 0.96, 0.84), 0.0, 0.1, (1.0, 0.94, 0.76)),
        make_mat("Taillight", (0.98, 0.14, 0.14), 0.0, 0.15, (0.95, 0.08, 0.08)),
    ]
    body_mb = MeshBuilder("CarBody")
    # Carroceria principal (+X = frente do carro)
    body_mb.add_box(0.0, 0.56, 0.0, 4.15, 0.56, 1.78, 0)
    body_mb.add_box(1.48, 0.52, 0.0, 1.25, 0.44, 1.70, 0)  # Capô inclinado
    body_mb.add_box(-0.22, 1.06, 0.0, 2.05, 0.50, 1.52, 0)  # Teto da cabine

    trim_mb = MeshBuilder("CarDetails")
    # Vidros escuros brilhantes
    trim_mb.add_box(-0.22, 1.04, 0.0, 2.12, 0.44, 1.56, 1)
    # Para-choques dianteiro e traseiro
    trim_mb.add_box(2.08, 0.38, 0.0, 0.18, 0.28, 1.78, 2)
    trim_mb.add_box(-2.08, 0.38, 0.0, 0.18, 0.28, 1.78, 2)
    # Retrovisores
    trim_mb.add_box(0.55, 0.92, -0.96, 0.18, 0.12, 0.18, 2)
    trim_mb.add_box(0.55, 0.92, 0.96, 0.18, 0.12, 0.18, 2)
    # Faróis dianteiros (+X) e lanternas traseiras (-X)
    for sz in (-0.64, 0.64):
        trim_mb.add_box(2.10, 0.58, sz, 0.12, 0.16, 0.34, 4)
        trim_mb.add_box(-2.10, 0.60, sz, 0.12, 0.16, 0.36, 5)
    # 4 Rodas (pneu + aro de liga leve)
    for wx in (-1.28, 1.32):
        for wz in (-0.88, 0.88):
            trim_mb.add_cylinder(wx, 0.34, wz, 0.34, 0.34, 0.24, 14, 2, tilt_x=math.pi * 0.5)
            trim_mb.add_cylinder(wx, 0.34, wz, 0.21, 0.21, 0.26, 12, 3, tilt_x=math.pi * 0.5)

    export_glb(os.path.join(OUT_DIR, "veiculo_urbano.glb"), mats, [body_mb, trim_mb])


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    build_edificio_orla_luxo()
    build_hotel_beira_mar()
    build_quiosque_orla()
    build_estatua_iracema()
    build_jangada_cearense()
    build_coqueiro_fortaleza()
    build_farol_mucuripe()
    build_veiculo_urbano()


if __name__ == "__main__":
    main()
