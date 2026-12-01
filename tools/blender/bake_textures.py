#!/usr/bin/env python3
"""
Gerador PBR puro-Python no Blender 4.3.2 (sem dependência de numpy).
Gera 7 conjuntos completos de texturas tileable 512x512 em `assets/3d/textures/`:
  - *_base.png   (BaseColor sRGB)
  - *_orm.png    (R=Ambient Occlusion, G=Roughness, B=Metallic — glTF 2.0)
  - *_normal.png (Tangent-space Normal Map OpenGL +Y)

Uso:
  mkdir -p /tmp/blender_cfg
  BLENDER_USER_CONFIG=/tmp/blender_cfg blender --background --python tools/blender/bake_textures.py
"""

import array
import math
import os
import struct
import zlib
import bpy

TEX_SIZE = 512
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT_DIR, "assets", "3d", "textures")


def _clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else (hi if v > hi else v)


def _lerp(a, b, t):
    return a + (b - a) * t


def _smoothstep(t):
    return t * t * (3.0 - 2.0 * t)


def _hash2(ix, iy, seed):
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return (n & 0xFFFFFF) / 16777215.0


def make_noise_grid(period, seed):
    """Pré-computa grade periódica para interpolação rápida."""
    return [[_hash2(x % period, y % period, seed) for x in range(period)] for y in range(period)]


def sample_periodic(grid, period, u, v):
    x = (u % 1.0) * period
    y = (v % 1.0) * period
    x0 = int(x) % period
    y0 = int(y) % period
    x1 = (x0 + 1) % period
    y1 = (y0 + 1) % period
    fx = _smoothstep(x - int(x))
    fy = _smoothstep(y - int(y))
    row0 = grid[y0]
    row1 = grid[y1]
    a = row0[x0]
    b = row0[x1]
    c = row1[x0]
    d = row1[x1]
    return _lerp(_lerp(a, b, fx), _lerp(c, d, fx), fy)


class TileNoise:
    """FBM periódico pré-tabelado rápido para 512x512 em Python puro."""

    def __init__(self, seed=42):
        self.g4 = make_noise_grid(4, seed + 1)
        self.g8 = make_noise_grid(8, seed + 2)
        self.g16 = make_noise_grid(16, seed + 3)
        self.g32 = make_noise_grid(32, seed + 4)
        self.g64 = make_noise_grid(64, seed + 5)
        self.g128 = make_noise_grid(128, seed + 6)

    def fbm(self, u, v, octaves=5):
        val = 0.50 * sample_periodic(self.g8, 8, u, v)
        amp_sum = 0.50
        if octaves >= 2:
            val += 0.25 * sample_periodic(self.g16, 16, u, v)
            amp_sum += 0.25
        if octaves >= 3:
            val += 0.14 * sample_periodic(self.g32, 32, u, v)
            amp_sum += 0.14
        if octaves >= 4:
            val += 0.08 * sample_periodic(self.g64, 64, u, v)
            amp_sum += 0.08
        if octaves >= 5:
            val += 0.04 * sample_periodic(self.g128, 128, u, v)
            amp_sum += 0.04
        return val / amp_sum

    def low(self, u, v):
        return 0.65 * sample_periodic(self.g4, 4, u, v) + 0.35 * sample_periodic(self.g8, 8, u, v)


def _png_chunk(tag, payload):
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)


def save_png(name, width, height, rgba_list, colorspace):
    """Salva PNG RGB 8-bit com filtro Paeth + zlib level 9 (100% lossless e enxuto para glTF)."""
    # Atualiza buffer via bpy.data.images (requisito do pipeline) e escreve bytes PNG otimizados
    img = bpy.data.images.new(name, width=width, height=height, alpha=False)
    img.colorspace_settings.name = colorspace
    buf = array.array("f", rgba_list)
    img.pixels.foreach_set(buf)

    # Blender armazena y=0 na base; PNG armazena y=0 no topo
    row_bytes = width * 3
    rows = []
    for y in range(height - 1, -1, -1):
        base = y * width * 4
        row = bytearray(row_bytes)
        for x in range(width):
            si = base + x * 4
            di = x * 3
            row[di] = int(_clamp(rgba_list[si]) * 255.0 + 0.5)
            row[di + 1] = int(_clamp(rgba_list[si + 1]) * 255.0 + 0.5)
            row[di + 2] = int(_clamp(rgba_list[si + 2]) * 255.0 + 0.5)
        rows.append(row)

    # Filtro Paeth (4) por linha para compressão máxima sem perda
    filtered = bytearray()
    prev = bytearray(row_bytes)
    for row in rows:
        filtered.append(4)
        for i in range(row_bytes):
            a = row[i - 3] if i >= 3 else 0
            b = prev[i]
            c = prev[i - 3] if i >= 3 else 0
            p = a + b - c
            pa = abs(p - a)
            pb = abs(p - b)
            pc = abs(p - c)
            pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
            filtered.append((row[i] - pr) & 255)
        prev = row

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(filtered), 9)
    png_bytes = b"\x89PNG\r\n\x1a\n" + _png_chunk(b"IHDR", ihdr) + _png_chunk(b"IDAT", idat) + _png_chunk(b"IEND", b"")

    path = os.path.join(OUT_DIR, name)
    with open(path, "wb") as f:
        f.write(png_bytes)
    bpy.data.images.remove(img)
    return path


def height_to_normal_rgba(height_buf, size, strength=2.4):
    """Converte heightmap [0..1] tileable em mapa normal OpenGL (+Y up) via Sobel."""
    out = [0.0] * (size * size * 4)
    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        row_m = ym * size
        row_0 = y * size
        row_p = yp * size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            tl = height_buf[row_m + xm]
            t = height_buf[row_m + x]
            tr = height_buf[row_m + xp]
            l = height_buf[row_0 + xm]
            r = height_buf[row_0 + xp]
            bl = height_buf[row_p + xm]
            b = height_buf[row_p + x]
            br = height_buf[row_p + xp]

            gx = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl)
            gy = (bl + 2.0 * b + br) - (tl + 2.0 * t + tr)

            nx = -gx * strength
            ny = -gy * strength
            nz = 1.0
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            idx = (row_0 + x) * 4
            out[idx] = nx * inv * 0.5 + 0.5
            out[idx + 1] = ny * inv * 0.5 + 0.5
            out[idx + 2] = nz * inv * 0.5 + 0.5
            out[idx + 3] = 1.0
    return out


def write_pbr_set(prefix, gen_fn, size=TEX_SIZE, normal_strength=2.4):
    base_rgba = [0.0] * (size * size * 4)
    orm_rgba = [0.0] * (size * size * 4)
    height = [0.5] * (size * size)
    inv_s = 1.0 / size

    for y in range(size):
        v = y * inv_s
        row = y * size
        for x in range(size):
            u = x * inv_s
            r, g, b, ao, rough, met, h = gen_fn(u, v, x, y)
            p = row + x
            idx = p * 4
            base_rgba[idx] = _clamp(r)
            base_rgba[idx + 1] = _clamp(g)
            base_rgba[idx + 2] = _clamp(b)
            base_rgba[idx + 3] = 1.0

            orm_rgba[idx] = _clamp(ao)
            orm_rgba[idx + 1] = _clamp(rough)
            orm_rgba[idx + 2] = _clamp(met)
            orm_rgba[idx + 3] = 1.0

            height[p] = h

    norm_rgba = height_to_normal_rgba(height, size, strength=normal_strength)
    save_png(f"{prefix}_base.png", size, size, base_rgba, "sRGB")
    save_png(f"{prefix}_orm.png", size, size, orm_rgba, "Non-Color")
    save_png(f"{prefix}_normal.png", size, size, norm_rgba, "Non-Color")
    print(f"Baked PBR set: {prefix} ({size}x{size})")


def make_concreto_aparente():
    n = TileNoise(101)
    n2 = TileNoise(102)

    def eval_px(u, v, x, y):
        macro = n.low(u, v)
        grain = n.fbm(u * 2.0, v * 2.0, 5)
        pores = n2.fbm(u * 4.0, v * 4.0, 3)

        # Juntas sutis de fôrma arquitetônica (2x4 placas)
        fx = (u * 2.0) % 1.0
        fy = (v * 4.0) % 1.0
        seam_x = 1.0 if (fx < 0.014 or fx > 0.986) else 0.0
        seam_y = 1.0 if (fy < 0.022 or fy > 0.978) else 0.0
        seam = max(seam_x, seam_y)

        # Furos sutis de tirante de fôrma no centro-borda das placas
        dx_hole = abs(fx - 0.5)
        dy_hole = min(abs(fy - 0.16), abs(fy - 0.84))
        d_hole = math.hypot(dx_hole * 2.0, dy_hole)
        tie_hole = _clamp((0.045 - d_hole) / 0.015)

        # Desgaste salino costeiro leve próximo às bordas
        salt = _clamp((macro - 0.55) * 1.4) * 0.05
        val = 0.71 + (macro - 0.5) * 0.08 + (grain - 0.5) * 0.09 + salt
        if pores < 0.28:
            val -= (0.28 - pores) * 0.28
        val -= seam * 0.13 + tie_hole * 0.18

        r = val * 1.01
        g = val * 0.995
        b = val * 0.96
        ao = _clamp(0.96 - seam * 0.32 - tie_hole * 0.35 - (0.35 - min(0.35, pores)) * 0.25)
        rough = _clamp(0.80 + (grain - 0.5) * 0.14 + seam * 0.08)
        h = 0.60 + (grain - 0.5) * 0.18 - seam * 0.25 - tie_hole * 0.32 - max(0.0, 0.28 - pores) * 0.30
        return r, g, b, ao, rough, 0.0, h

    return eval_px, 2.2


def make_fachada_meireles():
    n = TileNoise(203)

    def eval_px(u, v, x, y):
        # Placas de porcelanato/cerâmica claro (4 col x 8 linhas)
        col = int(u * 4.0) % 4
        row = int(v * 8.0) % 8
        stagger = 0.5 if (row % 2 == 1) else 0.0
        su = ((u * 4.0) + stagger) % 1.0
        sv = (v * 8.0) % 1.0
        tile_id = ((int((u * 4.0) + stagger) % 4) * 17 + row * 31)
        tile_tint = (_hash2(tile_id, row, 299) - 0.5) * 0.045

        grout_x = 1.0 if (su < 0.025 or su > 0.975) else 0.0
        grout_y = 1.0 if (sv < 0.04 or sv > 0.96) else 0.0
        grout = max(grout_x, grout_y)

        grain = n.fbm(u * 2.5, v * 2.5, 4)
        base_v = 0.87 + tile_tint + (grain - 0.5) * 0.035
        if grout > 0.5:
            base_v *= 0.72

        r = base_v * 1.02
        g = base_v * 0.99
        b = base_v * 0.93
        ao = 0.98 - grout * 0.34
        rough = _clamp(0.50 + (grain - 0.5) * 0.10 + grout * 0.32)
        h = 0.65 + (grain - 0.5) * 0.04 - grout * 0.28
        return r, g, b, ao, rough, 0.0, h

    return eval_px, 2.4


def make_madeira_brise():
    n = TileNoise(307)

    def eval_px(u, v, x, y):
        # 8 ripas horizontais de madeira tropical
        slat_f = (v * 8.0) % 1.0
        slat_id = int(v * 8.0) % 8
        gap = 1.0 if (slat_f < 0.07 or slat_f > 0.93) else 0.0

        # Veio alongado no eixo U
        fiber = n.fbm((u * 1.2 + slat_id * 0.23) % 1.0, (v * 9.0) % 1.0, 4)
        streak = n.fbm((u * 0.7 + slat_id * 0.41) % 1.0, (v * 24.0) % 1.0, 3)
        tone = (_hash2(slat_id, 5, 311) - 0.5) * 0.09

        r = 0.56 + tone + (fiber - 0.5) * 0.16 + (streak - 0.5) * 0.08
        g = 0.34 + tone * 0.7 + (fiber - 0.5) * 0.11 + (streak - 0.5) * 0.05
        b = 0.18 + tone * 0.4 + (fiber - 0.5) * 0.07
        if gap > 0.5:
            r *= 0.22
            g *= 0.22
            b *= 0.22

        ao = 0.95 - gap * 0.60 - (0.5 - fiber) * 0.10
        rough = _clamp(0.60 + (fiber - 0.5) * 0.14 + gap * 0.25)
        h = 0.62 + (fiber - 0.5) * 0.12 - gap * 0.45
        return r, g, b, ao, rough, 0.0, h

    return eval_px, 2.6


def make_madeira_piuba():
    n = TileNoise(409)
    n2 = TileNoise(419)

    def eval_px(u, v, x, y):
        # Madeira rústica de jangada com desgaste salino e fibras verticais
        warp = (n.low(u, v) - 0.5) * 0.08
        fiber = n.fbm((u * 6.0 + warp) % 1.0, (v * 1.0) % 1.0, 5)
        crack = n2.fbm((u * 14.0) % 1.0, (v * 1.5) % 1.0, 3)
        salt = _clamp((n2.low(u, v) - 0.45) * 1.3)

        r = 0.47 + (fiber - 0.5) * 0.18 + salt * 0.11
        g = 0.39 + (fiber - 0.5) * 0.15 + salt * 0.11
        b = 0.29 + (fiber - 0.5) * 0.12 + salt * 0.12
        if crack < 0.22:
            f = (0.22 - crack) * 2.2
            r -= f * 0.22
            g -= f * 0.18
            b -= f * 0.14

        ao = _clamp(0.90 - max(0.0, 0.26 - crack) * 1.5 - (0.5 - fiber) * 0.16)
        rough = _clamp(0.84 + (fiber - 0.5) * 0.10 + salt * 0.06)
        h = 0.55 + (fiber - 0.5) * 0.24 - max(0.0, 0.24 - crack) * 0.45
        return r, g, b, ao, rough, 0.0, h

    return eval_px, 3.0


def make_patina_iracema():
    n = TileNoise(503)
    n2 = TileNoise(521)

    def eval_px(u, v, x, y):
        m = n.fbm(u * 2.0, v * 2.0, 5)
        ox = n2.fbm(u * 3.0, v * 3.0, 4)
        # Bronze escurecido com oxidação verde-turquesa costeira
        verdigris = _clamp((ox - 0.56) * 2.6)
        r = _lerp(0.24 + (m - 0.5) * 0.10, 0.21, verdigris)
        g = _lerp(0.18 + (m - 0.5) * 0.08, 0.43, verdigris)
        b = _lerp(0.12 + (m - 0.5) * 0.06, 0.36, verdigris)

        ao = _clamp(0.88 - (0.5 - m) * 0.18)
        rough = _clamp(0.42 + verdigris * 0.24 + (m - 0.5) * 0.12)
        met = _clamp(0.55 - verdigris * 0.35)
        h = 0.52 + (m - 0.5) * 0.16 + verdigris * 0.08
        return r, g, b, ao, rough, met, h

    return eval_px, 2.0


def make_rocha_granito():
    n = TileNoise(607)
    n2 = TileNoise(613)

    def eval_px(u, v, x, y):
        macro = n.fbm(u * 1.5, v * 1.5, 4)
        speck = n2.fbm(u * 4.0, v * 4.0, 3)
        # Fraturas angulares em granito costeiro
        ridge1 = abs(n.fbm((u * 2.0) % 1.0, (v * 2.0) % 1.0, 3) - 0.5) * 2.0
        ridge2 = abs(n2.fbm((u * 3.0) % 1.0, (v * 3.0) % 1.0, 3) - 0.5) * 2.0
        crevice = _clamp((0.12 - min(ridge1, ridge2)) / 0.12)

        mineral = 0.25 + (macro - 0.5) * 0.14 + (speck - 0.5) * 0.13
        if speck > 0.68:
            mineral += 0.06  # quartzo claro
        elif speck < 0.30:
            mineral -= 0.06  # biotita escura
        mineral -= crevice * 0.15

        r = mineral * 0.98
        g = mineral * 0.99
        b = mineral * 1.03
        ao = _clamp(0.92 - crevice * 0.48 - (0.5 - macro) * 0.15)
        rough = _clamp(0.86 + (speck - 0.5) * 0.09 + crevice * 0.08)
        h = 0.58 + (macro - 0.5) * 0.32 + (speck - 0.5) * 0.10 - crevice * 0.36
        return r, g, b, ao, rough, 0.0, h

    return eval_px, 2.8


def make_coqueiro_casca():
    n = TileNoise(701)
    n2 = TileNoise(709)

    def eval_px(u, v, x, y):
        # Anéis foliares horizontais característicos do coqueiro (10 anéis por tile)
        warp = (n.low(u, v) - 0.5) * 0.12
        ring_phase = (v * 10.0 + warp * 3.0) % 1.0
        # Degrau abaixo de cada anel
        ring_shadow = _clamp((0.24 - ring_phase) / 0.24) if ring_phase < 0.24 else 0.0
        ring_ridge = math.sin(ring_phase * math.pi)

        fib = n.fbm((u * 8.0) % 1.0, (v * 2.0) % 1.0, 4)
        cr = n2.fbm((u * 12.0) % 1.0, (v * 4.0) % 1.0, 3)

        val = 0.44 + (fib - 0.5) * 0.14 + ring_ridge * 0.06 - ring_shadow * 0.18
        if cr < 0.25:
            val -= 0.08
        r = val * 1.06
        g = val * 0.92
        b = val * 0.78
        ao = _clamp(0.92 - ring_shadow * 0.42 - max(0.0, 0.3 - cr) * 0.4)
        rough = _clamp(0.88 + (fib - 0.5) * 0.08)
        h = 0.50 + ring_ridge * 0.22 - ring_shadow * 0.32 + (fib - 0.5) * 0.15
        return r, g, b, ao, rough, 0.0, h

    return eval_px, 3.0


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    generators = [
        ("concreto_aparente", make_concreto_aparente),
        ("fachada_meireles", make_fachada_meireles),
        ("madeira_brise", make_madeira_brise),
        ("madeira_piuba", make_madeira_piuba),
        ("patina_iracema", make_patina_iracema),
        ("rocha_granito", make_rocha_granito),
        ("coqueiro_casca", make_coqueiro_casca),
    ]

    for prefix, factory in generators:
        fn, strength = factory()
        write_pbr_set(prefix, fn, TEX_SIZE, normal_strength=strength)

    print(f"All {len(generators) * 3} PBR textures saved to {OUT_DIR}")


if __name__ == "__main__":
    main()
