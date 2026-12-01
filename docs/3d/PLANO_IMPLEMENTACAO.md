# Plano de Implementação 3D — Pipeline Blender 4.3.2 CLI

## 1. Fases do Fluxo (Spec-Driven Development)

1. **Fase 1 — Auditoria e Documentação (`docs/3d/`)**
   - Consolidar achados de `docs/3d/audit_before.json` e `docs/3d/before/*.png` em `AUDITORIA_3D.md`.
   - Registrar referências reais em `REFERENCIAS_FORTALEZA.md` e `MANIFESTO_GEOGRAFICO.json`.
   - Definir materiais, eixos e orçamentos em `DIRECAO_ARTISTICA.md` e `SPEC_3D.md`.

2. **Fase 2 — Geração de Texturas PBR (`tools/blender/bake_textures.py`)**
   - Gerar em Python puro dentro do Blender (`bpy.data.images.new(512, 512)`) os 7 conjuntos `*_base.png`, `*_orm.png` (`R=AO, G=Roughness, B=Metallic`) e `*_normal.png` (derivado do heightmap por operador Sobel para tangente glTF) em `assets/3d/textures/`.

3. **Fase 3 — Modelagem Real e Arquivos Fonte `.blend` (`tools/blender/build_assets.py`)**
   - Criar módulos reutilizáveis em `bmesh` + curvas Bézier + `Bevel` + `WeightedNormal` + `smart_project` / projeção UV cúbica/cilíndrica determinística garantindo 100% de UVs.
   - Vincular materiais `Principled BSDF` às texturas PNG de `assets/3d/textures/`.
   - Salvar cada um dos 12 arquivos `.blend` em `assets/3d/source/**/`.
   - Exportar os 12 `.glb` iniciais via `gltf_bridge.export_blender_to_glb`.

4. **Fase 4 — Otimização, LODs e Exportação Controlada (`tools/blender/generate_lods.py`, `tools/blender/export_glb.py`)**
   - `generate_lods.py`: ler os `.blend` fonte, avaliar contagens de triângulos, aplicar decimação/simplificação controlada apenas onde exceder orçamento WebGL (preservando silhueta, `Sail`, `CarBody_*`, `Wheel_*`, `Prop_*` e pivôs), mantendo uma coleção/estado otimizado ou gerando relatório LOD.
   - `export_glb.py`: reexportar os 12 `.glb` finais em `public/assets/models/` a partir dos `.blend` com flags `hierarchical=True` para `veiculo_urbano.glb` e `mobiliario_urbano.glb`.

5. **Fase 5 — Validação Automática e Comparativo Visual (`tools/blender/validate_assets.py`, `render_previews.py`)**
   - `validate_assets.py`: inspecionar os 12 `.glb` tanto via `gltf_bridge.import_glb_to_blender` quanto via leitura direta do chunk JSON/BIN glTF 2.0 (verificando `images`, `textures`, `TEXCOORD_0`, nós hierárquicos obrigatórios, orçamento de triângulos, peso em bytes e assentamento `min_y ≈ 0` no espaço glTF `+Y up` / `min_z ≈ 0` no Blender) e gravar `docs/3d/INVENTARIO_ASSETS.json`.
   - `render_previews.py`: gerar `docs/3d/after/*.png` (384×384, 8 samples Cycles) para inspeção visual comparativa Antes × Depois.

---

## 2. Comandos de Execução Padronizados

```bash
mkdir -p /tmp/blender_cfg
export BLENDER_USER_CONFIG=/tmp/blender_cfg

blender --background --python tools/blender/bake_textures.py
blender --background --python tools/blender/build_assets.py
blender --background --python tools/blender/generate_lods.py
blender --background --python tools/blender/export_glb.py
blender --background --python tools/blender/validate_assets.py
blender --background --python tools/blender/render_previews.py -- --input public/assets/models --output docs/3d/after --res 384 --samples 8
```

---

## 3. Critérios de Aceite

- [ ] 21 texturas PNG PBR (`7 × 3`) geradas em `assets/3d/textures/`.
- [ ] 12 arquivos `.blend` salvos em `assets/3d/source/**/`.
- [ ] 12 arquivos `.glb` válidos em `public/assets/models/` com `meshes_without_uv == 0` e texturas PNG embutidas.
- [ ] `farol_mucuripe.glb` branco com `~71,1 m` de altura; `estatua_iracema.glb` figurativa com arco em `+X`; `quiosque_orla.glb` padrão Nova Beira-Mar.
- [ ] `veiculo_urbano.glb` e `mobiliario_urbano.glb` exportados com hierarquias nomeadas exigidas por `src/race/modelLoader.js`.
- [ ] `jangada_cearense.glb` com nó `Sail` separado e proa em `+X`.
- [ ] `docs/3d/INVENTARIO_ASSETS.json` gerado com 0 falhas de validação.
- [ ] 12 renders comparativos em `docs/3d/after/*.png`.
