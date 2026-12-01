# Especificação Técnica 3D (`SPEC_3D`) — Orla Beira-Mar

## 1. Requisitos Globais de Pipeline e Exportação

| Critério | Especificação Obrigatória |
|---|---|
| **Software de modelagem** | Blender 4.3.2 CLI (`BLENDER_USER_CONFIG=/tmp/blender_cfg blender --background --python ...`) |
| **Bridge glTF 2.0** | `tools/blender/gltf_bridge.py` (`export_blender_to_glb` — puro Python, sem dependência de `numpy`) |
| **Arquivos fonte editáveis** | 12 arquivos `.blend` salvos em `assets/3d/source/<categoria>/<nome>.blend` |
| **Saída de produção** | 12 arquivos `.glb` em `public/assets/models/<nome>.glb` |
| **Texturas PBR** | 7 conjuntos em `assets/3d/textures/*_{base,orm,normal}.png` (512×512 PNG, canal ORM `R=AO, G=Roughness, B=Metallic`) |
| **Mapeamento UV** | 100% das malhas exportadas devem possuir `UVMap` (`TEXCOORD_0` presente, `meshes_without_uv == 0`) |
| **Normais e chanfros** | Modificadores `Bevel` + `WeightedNormal` em volumes arquitetônicos/mecânicos; `use_smooth = True` avaliado |
| **Assentamento** | Base mínima em `z = 0.000 ± 0.015 m` (Blender) -> `y = 0.000 m` (Three.js) |
| **Peso total WebGL** | Alvo recomendado ≤ 8 MB somando todos os 12 `.glb` (com texturas PBR embutidas) |

---

## 2. Especificação Individual dos 12 Assets

### 1) `edificio_orla_luxo.glb` (`assets/3d/source/buildings/edificio_orla_luxo.blend`)
- **Referência:** Torre Residencial Tipo A — Beira-Mar / Meireles (~44 m de altura).
- **Dimensões:** `~16,0 m (X) × 15,0 m (Y) × 44,0 m (Z)`.
- **Estrutura:** Embasamento/pilotis com rampa de garagem, guarita frontal (`+Y`), gradil perimetral metálico e jardineiras com vegetação baixa; 14 pavimentos tipo com **varandas reais** (laje em balanço + recuo interno de `1,4 m` + esquadrias escuras + guarda-corpo de vidro translúcido e perfil de alumínio); brises verticais nas laterais; recuo técnico na cobertura com casa de máquinas e caixa d'água; iluminação seletiva (~35% das janelas com emissivo variado).
- **Frente:** `+Y` (Blender) / `-Z` (Three.js).
- **Orçamento:** `3.500 – 9.000` triângulos.

### 2) `edificio_orla_var2.glb` (`assets/3d/source/buildings/edificio_orla_var2.blend`)
- **Referência:** Torre Residencial Tipo B — Volta da Jurema / Meireles (~38 m).
- **Dimensões:** `~15,5 m (X) × 14,5 m (Y) × 38,0 m (Z)`.
- **Estrutura:** Planta chanfrada / em L escalonada para quebrar repetição visual da orla, revestimento `fachada_meireles`, varandas recuadas com guarda-corpos e **brises horizontais em madeira (`madeira_brise`)**, térreo em pilotis com pórtico de acesso e cobertura com pérgola sutilmente iluminada.
- **Frente:** `+Y` (Blender) / `-Z` (Three.js).
- **Orçamento:** `3.000 – 8.000` triângulos.

### 3) `hotel_beira_mar.glb` (`assets/3d/source/buildings/hotel_beira_mar.blend`)
- **Referência:** Hotel da Orla Beira-Mar (~34 m).
- **Dimensões:** `~18,0 m (X) × 16,5 m (Y) × 34,0 m (Z)`.
- **Estrutura:** *Porte-cochère* / marquise em balanço na entrada (`+Y`), lobby em pé-direito duplo envidraçado e iluminado acolhedor, 10 pavimentos com varandas anguladas para o mar, brises laterais e terraço/rooftop com piscina/deck e guarda-corpo.
- **Frente:** `+Y` (Blender) / `-Z` (Three.js).
- **Orçamento:** `3.000 – 8.000` triângulos.

### 4) `coqueiro_fortaleza.glb` (`assets/3d/source/vegetation/coqueiro_fortaleza.blend`)
- **Referência:** Coqueiro cearense costeiro (*Cocos nucifera*).
- **Dimensões:** Altura `~8,0 – 8,6 m`, copa `~5,8 m`.
- **Estrutura:** Tronco anelado orgânico gerado por curva Bézier inclinada pelo vento alísio com raiz alargada em `z = 0`, bainha fibrosa no topo do estipe, 3 folhas secas pendentes marrons, 13 palmas verdes arqueadas irregularmente com folíolos entalhados e cachos de cocos.
- **Orçamento:** `1.800 – 3.500` triângulos, poucas draw calls (1–2 objetos).

### 5) `quiosque_orla.glb` (`assets/3d/source/urban/quiosque_orla.blend`)
- **Referência:** Quiosque padronizado da Nova Beira-Mar (SEINF).
- **Dimensões:** `~7,2 m (X) × 6,4 m (Y) × 3,2 m (Z)` (incluindo deck/mesas).
- **Estrutura:** Volume retangular contemporâneo em `concreto_aparente`, laje superior fina com pergolado metálico escuro e brises de `madeira_brise`, balcão frontal (`+Y`) iluminado com placa de cardápio, 2 conjuntos de mesa e cadeiras com guarda-sóis quadrados bege/off-white, lixeira dupla e canteiro baixo integrado.
- **Frente:** `+Y` (Blender) / `-Z` (Three.js).
- **Orçamento:** `1.500 – 3.800` triângulos.

### 6) `estatua_iracema.glb` (`assets/3d/source/landmarks/estatua_iracema.blend`)
- **Referência:** *Iracema Guardiã* (Zenon Barreto, 1996) — Aterrinho da Praia de Iracema.
- **Dimensões:** Pedestal `~2,1 m` + escultura `~3,7 m` = `~5,8 – 6,0 m` total.
- **Estrutura:** Pedestal escalonado em concreto/granito (`z = 0`), figura feminina esguia esculpida em `bmesh` (pernas em passo dinâmico, quadril, saiote/drapeado estilizado, torso arqueado, cabeça erguida, longos cabelos esvoaçantes para trás em `-X`, dois braços segurando grande arco teso verticalmente à frente em `+X`). Material `patina_iracema`.
- **Frente do arco:** `+X` (Blender) / `+X` (Three.js).
- **Orçamento:** `1.800 – 4.500` triângulos.

### 7) `jangada_cearense.glb` (`assets/3d/source/maritime/jangada_cearense.blend`)
- **Referência:** Jangada tradicional do Mucuripe.
- **Dimensões:** `~6,6 m` comprimento (`X`) × `1,9 m` largura (`Y`) × `~6,5 m` altura do mastro (`Z`).
- **Estrutura:** 6 toras roliças de piúba (`madeira_piuba`) elevando-se na proa (`+X`) amarradas por travessas/tornos, banco de vela, carlinga, mastro inclinado, retranca, cabos/estais, **objeto/nó separado chamado `Sail`** para a vela latina triangular enfunada (compatível com `cloneModelWithTint(..., 'Sail')` em `modelLoader.js`), espadela (leme na popa), samburá e pedra *tauassu*.
- **Proa:** `+X` (Blender) / `+X` (Three.js).
- **Orçamento:** `1.500 – 3.600` triângulos.

### 8) `farol_mucuripe.glb` (`assets/3d/source/landmarks/farol_mucuripe.blend`)
- **Referência:** Novo Farol do Mucuripe (Marinha do Brasil, 2017).
- **Dimensões:** Base `~10 m`, altura total exata **`71,1 m`** (`Z = 0 .. 71.1`).
- **Estrutura:** Edificação técnica térrea na base, torre cilíndrica branca esbelta em concreto armado com anéis sutis e frestas verticais escuras, galeria circular superior com guarda-corpo metálico e cúpula envidraçada abrigando a lanterna Fresnel luminosa no topo.
- **Orçamento:** `1.200 – 3.200` triângulos.

### 9) `veiculo_urbano.glb` (`assets/3d/source/vehicles/veiculo_urbano.blend`)
- **Exportação hierárquica obrigatória (`hierarchical=True`).**
- **Grupos raiz em `(0, 0, 0)` voltados para `+X`:**
  - `Vehicle_Sedan` (`~4,45 m` comp.)
  - `Vehicle_Hatch` (`~3,88 m` comp.)
  - `Vehicle_SUV` (`~4,58 m` comp.)
  - `Vehicle_Moto` (`~2,12 m` comp.)
- **Regras de nós filhos:**
  - Carroceria nomeada com prefixo `CarBody_` (`CarBody_Sedan`, `CarBody_Hatch`, `CarBody_SUV`, `CarBody_Moto`) para compatibilidade com `cloneModelWithTint(..., 'CarBody')`.
  - Rodas como objetos filhos separados com pivô local exatamente no centro do eixo (`z = 0.32..0.38 m`): `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR` (carros) e `Wheel_F`, `Wheel_R` (moto).
- **Orçamento:** `2.500 – 6.500` triângulos somando as 4 variantes (`~700–1.900` por carro).

### 10) `feirinha_pavilhao.glb` (`assets/3d/source/landmarks/feirinha_pavilhao.blend`)
- **Referência:** Nova Feirinha da Beira-Mar (Marina Nottingham / SEINF).
- **Dimensões:** Módulo replicável `~18,0 m (X) × 11,5 m (Y) × 7,4 m (Z)`.
- **Estrutura:** Piso elevado baixo (`z = 0`), mastros metálicos e tirantes tensionados sustentando membranas brancas duplamente curvadas em formato de velas de jangada, além de fileira dupla de boxes de artesanato estruturados com balcões e luz interna quente.
- **Frente:** `+Y` (Blender) / `-Z` (Three.js).
- **Orçamento:** `2.000 – 4.500` triângulos.

### 11) `mercado_peixes.glb` (`assets/3d/source/landmarks/mercado_peixes.blend`)
- **Referência:** Mercado dos Peixes do Mucuripe (Fausto Nilo / Ricardo Muratori / Esdras Santos, 2016).
- **Dimensões:** Módulo arquitetônico `~24,0 m (X) × 13,5 m (Y) × 6,4 m (Z)`.
- **Estrutura:** Deck/laje em concreto aparente (`z = 0`), pilares esbeltos sustentando grandes coberturas metálicas/concreto em balanço escultural, 4–5 boxes numerados com fechamento parcial, balcões em aço inox iluminados e área frontal (`+Y`) com conjuntos de mesas.
- **Frente:** `+Y` (Blender) / `-Z` (Three.js).
- **Orçamento:** `2.000 – 4.800` triângulos.

### 12) `mobiliario_urbano.glb` (`assets/3d/source/urban/mobiliario_urbano.blend`)
- **Exportação hierárquica obrigatória (`hierarchical=True`).**
- **Grupos raiz centrados individualmente em `(0, 0, 0)` com `min_z = 0`:**
  - `Prop_PosteOrla` — Poste curvo contemporâneo sem fiação aérea da Nova Beira-Mar (`~8,4 m` altura, luminária LED inclinada).
  - `Prop_BancoOrla` — Banco urbano em `concreto_aparente` e ripas de `madeira_brise` (`~2,0 m` largura).
  - `Prop_Academia` — Aparelho duplo de academia ao ar livre (simulador de caminhada/remada com estrutura tubular colorida e placas de apoio).
  - `Prop_RochaEspigao` — Bloco multifacetado e chanfrado de `rocha_granito` para enrocamento de espigões (`~2,6 m`).
  - `Prop_EstatuaMucuripe` — Escultura histórica *Iracema do Mucuripe* (Corbiniano Lins, 1965) sobre base de pedra com composição estilizada da jangada/figuras.
- **Orçamento:** `1.800 – 4.800` triângulos no conjunto completo.
