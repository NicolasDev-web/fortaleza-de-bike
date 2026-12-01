# Auditoria Técnica e Visual 3D — Orla Beira-Mar (Antes da Refatoração)

**Data da auditoria:** 2026-12-01  
**Ferramenta:** Blender 4.3.2 CLI + Cycles (`tools/blender/audit_models.py` e `tools/blender/render_previews.py`)  
**Fonte auditada:** `assets/3d/archive_v2_2/` (8 arquivos `.glb` originalmente em `public/assets/models/`, gerados pelo script procedural `scripts/generate_glb_models.py`) e inspeção de `docs/3d/before/*.png`, `src/race/routeBuilder.js` e `src/race/fortalezaLandmarks.js`.

---

## 1. Resumo Executivo

Os 8 modelos originais somavam **831.116 bytes** e **8.608 triângulos**, mas apresentavam falhas estruturais graves de realismo arquitetônico, mapeamento UV/PBR, fidelidade geográfica a Fortaleza e hierarquia de cena. Nenhum dos modelos foi produzido em editor 3D ou com fluxo `.blend` editável: todos eram gerados via triângulos planos sem UV (`uv_layers_max = 0`), sem texturas PBR embutidas (`embedded_textures_refs = 0`) e com materiais puramente baseados em cores sólidas (`baseColorFactor`).

---

## 2. Inventário Quantitativo de Origem (`docs/3d/audit_before.json`)

| Arquivo `.glb` | Tamanho (B) | Malhas | Vértices | Triângulos | Materiais | UV Layers | Texturas PBR | Dimensões (m) `[X, Y, Z]` | Offset Z |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|
| `coqueiro_fortaleza.glb` | 51.204 | 1 | 845 | 1.200 | 3 | 0 | 0 | `5.70 × 5.70 × 7.783` | `-0.1256` |
| `edificio_orla_luxo.glb` | 302.420 | 1 | 6.732 | 2.244 | 7 | 0 | 0 | `14.00 × 13.80 × 42.26` | `0.0000` |
| `estatua_iracema.glb` | 49.688 | 1 | 876 | 980 | 3 | 0 | 0 | `6.20 × 6.20 × 6.118` | `0.0000` |
| `farol_mucuripe.glb` | 40.004 | 1 | 764 | 476 | 4 | 0 | 0 | `9.20 × 9.20 × 28.20` | `0.0000` |
| `hotel_beira_mar.glb` | 207.296 | 1 | 4.608 | 1.536 | 5 | 0 | 0 | `16.50 × 16.15 × 32.85` | `0.0000` |
| `jangada_cearense.glb` | 41.588 | 2 | 736 | 764 | 3 | 0 | 0 | `6.675 × 1.90 × 6.609` | `-0.2057` |
| `quiosque_orla.glb` | 75.556 | 1 | 1.519 | 848 | 5 | 0 | 0 | `7.55 × 6.60 × 4.675` | `0.0000` |
| `veiculo_urbano.glb` | 63.360 | 2 | 1.280 | 560 | 6 | 0 | 0 | `4.34 × 2.10 × 1.301` | `0.0085` |
| **Total** | **831.116** | **10** | **17.360** | **8.608** | **36** | **0** | **0** | — | — |

---

## 3. Classificação dos Problemas Encontrados

### Severidade CRÍTICA (Impacto direto em fidelidade, pipeline PBR e geografia)

1. **Ausência total de UVs e texturas PBR (`uv_layers_max = 0`, `embedded_textures_refs = 0`)**:  
   Todas as 10 malhas nos 8 GLBs não possuem camada `TEXCOORD_0` nem mapas `BaseColor`, `ORM (AO/Roughness/Metallic)` ou `Normal`. Em Cycles (`docs/3d/before/*.png`) e Three.js, as superfícies parecem plástico fosco ou papelão liso, sem micro-relevo de concreto, madeira, granito, casca ou bronze.
2. **Farol do Mucuripe fictício (`docs/3d/before/farol_mucuripe.png`)**:  
   O modelo antigo representava um farol genérico de **28,2 m** com faixas **vermelhas e brancas** (`TowerRed`, `TowerWhite`) sobre um forte octogonal cinza (`StoneFort`). Esse monumento não corresponde ao **Novo Farol do Mucuripe (2017)** — uma torre cilíndrica esbelta **branca em concreto armado com 71,1 m** de altura — nem ao farol histórico de 1846 no Alto da Balança/Mucuripe.
3. **Estátua de Iracema Guardiã abstrata (`docs/3d/before/estatua_iracema.png`)**:  
   Escultura reduzida a cilindros e esferas primitivos ("boneco de palito" dourado) com um cone triangular rígido projetado atrás da cabeça simulando cabelo, sem anatomia, drapeado, proporções esculturais ou arco teso característico da obra de **Zenon Barreto (1996)** no Aterrinho da Praia de Iracema.
4. **Erro geográfico histórico na rota e nos marcos (`src/race/routeBuilder.js` / `src/race/fortalezaLandmarks.js`)**:  
   A rota original do corredor cicloviário limitava-se ao trecho inicial sem encadear continuamente a Beira-Mar até o Mucuripe (segmentos `29 → 35 → 38 → 26` em `public/data/dados.json`, totalizando ~3,34 km entre Av. Rui Barbosa e Mercado dos Peixes / Av. da Abolição). Adicionalmente, `buildPonteDosIngleses` em `fortalezaLandmarks.js` forçava a **Ponte dos Ingleses** (`-3.71848, -38.51696`) em `s = 200 m` (em pleno Meireles, antes de Iracema Guardiã), apesar de a Ponte dos Ingleses localizar-se **1,31 km a oeste** do início da rota na Praia de Iracema.
5. **Quiosque desatualizado em relação à Nova Beira-Mar (`docs/3d/before/quiosque_orla.png`)**:  
   O modelo anterior exibia uma barraca octogonal rústica com cobertura cônica de palha (`ThatchRoof`) e guarda-sol vermelho, contradizendo o padrão arquitetônico oficial da **Nova Beira-Mar (Seinf)** — módulos retangulares contemporâneos em concreto aparente, pergolado metálico escuro com brises em madeira, balcão iluminado e guarda-sóis claros quadrados.

### Severidade ALTA (Silhueta, realismo arquitetônico e animação)

6. **Torres e Hotel em blocos genéricos com janelas coladas (`edificio_orla_luxo.png`, `hotel_beira_mar.png`)**:  
   Fachadas sem recuo real de varanda, lajes finas sem guarda-corpo de vidro detalhado, sem pilotis/rampa de garagem/guarita/jardineiras, sem brises verticais ou horizontais, e com mais de 60% das janelas uniformemente emissivas (`LitWindowWarm` / `LitWindowCyan`), gerando repetição artificial ao longo de todo o Meireles e ausência de variedade tipológica (apenas 1 torre residencial + 1 hotel).
7. **Veículo urbano em caixa simples sem sub-pivôs de roda (`veiculo_urbano.png`)**:  
   Carro composto por dois paralelepípedos sobrepostos com rodas integradas à malha (sem pivôs locais `Wheel_FL/FR/RL/RR` no centro dos eixos para rotação animada), além de `ground_offset_z = +0.0085 m` e ausência de diversidade de frota (Sedan, Hatch, SUV, Moto).
8. **Ausência de ativos essenciais da paisagem real**:  
   Faltavam arquivos dedicados para a **Nova Feirinha da Beira-Mar** (membranas tensionadas brancas inspiradas em velas), **Mercado dos Peixes do Mucuripe**, segunda tipologia residencial (`edificio_orla_var2.glb`) e kit modular de **Mobiliário Urbano** (postes modernos sem fiação aérea da Nova Beira-Mar, bancos, academia ao ar livre, rochas graníticas dos espigões e a escultura histórica *Iracema do Mucuripe* de 1965).

### Severidade MÉDIA (Topologia orgânica, assentamento e iluminação)

9. **Coqueiro esquemático (`coqueiro_fortaleza.png`)**:  
   Tronco liso sem anéis de crescimento nem raiz alargada, palmas rígidas em formato de losango sem bainha fibrosa, sem folhas secas pendentes nem folíolos entalhados, e pivô enterrado (`ground_offset_z = -0.1256 m`).
10. **Jangada simplificada (`jangada_cearense.png`)**:  
    Casco excessivamente plano e enterrado (`ground_offset_z = -0.2057 m`), vela plana rígida sem curvatura eólica nem estais completos, ausência de tauassu e samburá detalhados.
11. **Incompatibilidade do `io_scene_gltf2` no Blender 4.3.2 do ambiente**:  
    O Python embarcado do ambiente não possui `numpy`, inviabilizando `bpy.ops.import_scene.gltf` e `bpy.ops.export_scene.gltf`. Como solução arquitetônica, foi criada a ponte puro-Python `tools/blender/gltf_bridge.py`, que exporta geometria avaliada (com modificadores `Bevel` e `WeightedNormal` aplicados), normais, `TEXCOORD_0`, `COLOR_0`, hierarquia pai-filho (`hierarchical=True`) e texturas PNG PBR (`baseColorTexture`, `metallicRoughnessTexture`, `occlusionTexture`, `normalTexture`) com conversão exata `+Z up (Blender) -> +Y up (glTF/Three.js)`.
    *Observação técnica verificada:* na versão inicial de `gltf_bridge.py`, `import_glb_to_blender` lê apenas fatores escalares (`baseColorFactor`, `metallicFactor`, `roughnessFactor`) sem reconstruir nós `TEX_IMAGE` ao reimportar `.glb` com texturas embutidas; portanto, a validação de texturas PBR no pipeline deve inspecionar diretamente o container binário `.glb` além da auditoria via `bpy`.

### Severidade BAIXA (Acabamento e ergonomia de cena)

12. **Normalização de pivôs e normais**:  
    Várias malhas antigas dependiam de sombreamento plano (`flat shading` implícito em triângulos não indexados) sem `Bevel` nem `WeightedNormal`, causando arestas duras serrilhadas nos veículos e edifícios sob luz crepuscular.

---

## 4. Diretriz de Correção

Todos os problemas acima são atacados pelo novo pipeline em `tools/blender/`:
1. `bake_textures.py` → 7 conjuntos PBR completos (`*_base.png`, `*_orm.png`, `*_normal.png`, 512×512) em `assets/3d/textures/`.
2. `build_assets.py` → construção paramétrica real em Blender 4.3.2 com `bmesh`, curvas Bézier, `Bevel`, `WeightedNormal`, UV Unwrap 100%, salvamento de `.blend` em `assets/3d/source/**/` e exportação via `gltf_bridge.py`.
3. `generate_lods.py`, `export_glb.py` e `validate_assets.py` → otimização WebGL, verificação de orçamentos, assentamento `z = 0`, hierarquias e geração de `docs/3d/INVENTARIO_ASSETS.json`.
