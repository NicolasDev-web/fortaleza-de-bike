#!/usr/bin/env python3
"""
Exportador oficial dos 12 arquivos `.blend` fonte em `assets/3d/source/**/` para
`public/assets/models/*.glb` utilizando `tools/blender/gltf_bridge.py`.

Funcionalidades de otimização para WebGL:
  - Garante presença de camada UV em 100% das malhas.
  - Preserva os mestres 512x512 em `assets/3d/textures/` e gera versões otimizadas 256x256
    (box-filter 2x2 + renormalização tangente para normal maps + Paeth/zlib9) em buffer temporário
    para manter o conjunto completo dos 12 GLBs enxuto para web (~5 MB).
  - Normaliza nomes `Wheel_*` no `.glb` hierárquico de veículos (removendo `.001`/`.002` do Blender).

Uso:
  mkdir -p /tmp/blender_cfg
  BLENDER_USER_CONFIG=/tmp/blender_cfg blender --background --python tools/blender/export_glb.py
"""

import json
import math
import os
import re
import struct
import sys
import zlib
import bpy
import bmesh

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(os.path.dirname(TOOLS_DIR))
TEX_DIR = os.path.join(ROOT_DIR, "assets", "3d", "textures")
SRC_DIR = os.path.join(ROOT_DIR, "assets", "3d", "source")
OUT_DIR = os.path.join(ROOT_DIR, "public", "assets", "models")
WEB_TEX_CACHE = "/tmp/fortaleza_webgl_tex_256"

sys.path.insert(0, TOOLS_DIR)
from gltf_bridge import export_blender_to_glb

EXPORT_MANIFEST = [
    ("buildings/edificio_orla_luxo.blend", "edificio_orla_luxo.glb", False, False),
    ("buildings/edificio_orla_var2.blend", "edificio_orla_var2.glb", False, False),
    ("buildings/hotel_beira_mar.blend", "hotel_beira_mar.glb", False, False),
    ("vegetation/coqueiro_fortaleza.blend", "coqueiro_fortaleza.glb", False, False),
    ("urban/quiosque_orla.blend", "quiosque_orla.glb", False, False),
    ("landmarks/estatua_iracema.blend", "estatua_iracema.glb", False, False),
    ("maritime/jangada_cearense.blend", "jangada_cearense.glb", False, False),
    ("landmarks/farol_mucuripe.blend", "farol_mucuripe.glb", False, False),
    ("vehicles/veiculo_urbano.blend", "veiculo_urbano.glb", True, True),
    ("landmarks/feirinha_pavilhao.blend", "feirinha_pavilhao.glb", False, False),
    ("landmarks/mercado_peixes.blend", "mercado_peixes.glb", False, False),
    ("urban/mobiliario_urbano.blend", "mobiliario_urbano.glb", True, False),
]


def _png_chunk(tag, payload):
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)


def _decode_png_rgb(path):
    data = open(path, "rb").read()
    pos = 8
    w = h = 0
    idat = bytearray()
    while pos < len(data):
        ln, typ = struct.unpack_from(">I4s", data, pos)
        chunk = data[pos + 8 : pos + 8 + ln]
        if typ == b"IHDR":
            w, h, _, _ = struct.unpack_from(">IIBB", chunk, 0)
        elif typ == b"IDAT":
            idat.extend(chunk)
        pos += 12 + ln
    raw = zlib.decompress(bytes(idat))
    stride = 1 + w * 3
    rows = []
    prev = bytearray(w * 3)
    for y in range(h):
        ft = raw[y * stride]
        scan = bytearray(raw[y * stride + 1 : (y + 1) * stride])
        if ft == 1:
            for i in range(3, len(scan)):
                scan[i] = (scan[i] + scan[i - 3]) & 255
        elif ft == 2:
            for i in range(len(scan)):
                scan[i] = (scan[i] + prev[i]) & 255
        elif ft == 3:
            for i in range(len(scan)):
                a = scan[i - 3] if i >= 3 else 0
                scan[i] = (scan[i] + ((a + prev[i]) >> 1)) & 255
        elif ft == 4:
            for i in range(len(scan)):
                a = scan[i - 3] if i >= 3 else 0
                b = prev[i]
                c = prev[i - 3] if i >= 3 else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                scan[i] = (scan[i] + pr) & 255
        rows.append(scan)
        prev = scan
    return w, h, rows


def _encode_png_rgb_paeth(w, h, rows):
    row_bytes = w * 3
    filtered = bytearray()
    prev = bytearray(row_bytes)
    for row in rows:
        filtered.append(4)
        for i in range(row_bytes):
            a = row[i - 3] if i >= 3 else 0
            b = prev[i]
            c = prev[i - 3] if i >= 3 else 0
            p = a + b - c
            pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
            filtered.append((row[i] - pr) & 255)
        prev = row
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(filtered), 9)
    return b"\x89PNG\r\n\x1a\n" + _png_chunk(b"IHDR", ihdr) + _png_chunk(b"IDAT", idat) + _png_chunk(b"IEND", b"")


def build_web_texture_cache():
    """Gera cópias 256x256 otimizadas em `/tmp` preservando os PNGs 512x512 mestres."""
    os.makedirs(WEB_TEX_CACHE, exist_ok=True)
    mapping = {}
    for fname in sorted(os.listdir(TEX_DIR)):
        if not fname.lower().endswith(".png"):
            continue
        src = os.path.join(TEX_DIR, fname)
        dst = os.path.join(WEB_TEX_CACHE, fname)
        is_normal = fname.endswith("_normal.png")
        w, h, rows = _decode_png_rgb(src)
        if w == 512 and h == 512:
            nw, nh = 256, 256
            out_rows = []
            for y in range(nh):
                r0 = rows[y * 2]
                r1 = rows[y * 2 + 1]
                orow = bytearray(nw * 3)
                for x in range(nw):
                    i0 = (x * 2) * 3
                    i1 = (x * 2 + 1) * 3
                    di = x * 3
                    if is_normal:
                        nx = ((r0[i0] + r0[i1] + r1[i0] + r1[i1]) * 0.25 / 255.0) * 2.0 - 1.0
                        ny = ((r0[i0 + 1] + r0[i1 + 1] + r1[i0 + 1] + r1[i1 + 1]) * 0.25 / 255.0) * 2.0 - 1.0
                        nz = ((r0[i0 + 2] + r0[i1 + 2] + r1[i0 + 2] + r1[i1 + 2]) * 0.25 / 255.0) * 2.0 - 1.0
                        inv = 1.0 / max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
                        orow[di] = int((nx * inv * 0.5 + 0.5) * 255.0 + 0.5)
                        orow[di + 1] = int((ny * inv * 0.5 + 0.5) * 255.0 + 0.5)
                        orow[di + 2] = int((nz * inv * 0.5 + 0.5) * 255.0 + 0.5)
                    else:
                        for c in range(3):
                            orow[di + c] = (r0[i0 + c] + r0[i1 + c] + r1[i0 + c] + r1[i1 + c] + 2) >> 2
                out_rows.append(orow)
            with open(dst, "wb") as f:
                f.write(_encode_png_rgb_paeth(nw, nh, out_rows))
        else:
            with open(dst, "wb") as f:
                f.write(open(src, "rb").read())
        mapping[os.path.abspath(src)] = dst
    return mapping


def ensure_uvs_on_scene():
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or len(obj.data.uv_layers) > 0:
            continue
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        uv_layer = bm.loops.layers.uv.verify()
        bm.normal_update()
        for f in bm.faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for l in f.loops:
                co = l.vert.co
                if az >= ax and az >= ay:
                    l[uv_layer].uv = (co.x * 0.4, co.y * 0.4)
                elif ax >= ay and ax >= az:
                    l[uv_layer].uv = (co.y * 0.4, co.z * 0.4)
                else:
                    l[uv_layer].uv = (co.x * 0.4, co.z * 0.4)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()


def normalize_wheel_names_in_glb(glb_path):
    with open(glb_path, "rb") as f:
        data = f.read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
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


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    web_tex_map = build_web_texture_cache()
    total_bytes = 0

    for rel_blend, glb_name, hierarchical, strip_wheels in EXPORT_MANIFEST:
        bpath = os.path.join(SRC_DIR, rel_blend)
        gpath = os.path.join(OUT_DIR, glb_name)
        bpy.ops.wm.open_mainfile(filepath=bpath)
        ensure_uvs_on_scene()

        # Redireciona apenas em memória para texturas WebGL 256x256 antes do export
        for img in bpy.data.images:
            ap = os.path.abspath(bpy.path.abspath(img.filepath)) if img.filepath else ""
            if ap in web_tex_map:
                img.filepath = web_tex_map[ap]

        objs = [o for o in bpy.context.scene.objects if o.type in ("MESH", "EMPTY")]
        res = export_blender_to_glb(gpath, objects=objs, hierarchical=hierarchical)
        if strip_wheels:
            normalize_wheel_names_in_glb(gpath)
        fbytes = os.path.getsize(gpath)
        total_bytes += fbytes
        print(
            f"Exported {glb_name:24s} | hierarchical={str(hierarchical):5s} | "
            f"{res['meshes']:2d} meshes | {res['materials']:2d} mats | {fbytes:7d} bytes"
        )

    print(f"All 12 GLBs exported to {OUT_DIR} (total {total_bytes} bytes / {total_bytes / 1048576:.2f} MB)")


if __name__ == "__main__":
    main()
