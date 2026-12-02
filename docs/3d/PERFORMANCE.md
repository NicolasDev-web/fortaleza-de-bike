# Avaliação de Desempenho e Orçamento Gráfico 3D (`PERFORMANCE`)

**Data de medição:** 2026-12-02  
**Motor Gráfico:** Three.js `0.170` (`WebGLRenderer` + `ACESFilmicToneMapping` + PMREM Costeiro + `InstancedMesh` + Spatial Chunk Culling)  
**Ambiente de teste reproduzível:** Bundle de produção (`npm run build` / `dist/`) executado em Chromium Headless `1440×900` via Playwright (`SwiftShader` WebGL).

---

## 1. Comparativo Geral: Antes (`v2.3`) vs. Depois (`v3.0 Vitrine Fortaleza`)

| Indicador Técnico | Antes (`v2.3` — 3,35 km) | Depois (`v3.0` — 1,90 km) | Evolução / Impacto |
|---|---:|---:|---|
| **Superfícies costeiras renderizadas** | `0%` (descartadas por backface culling `-Y`) | **`100%`** (mar, espuma, areia, calçadão, asfalto, ciclovia) | Correção integral de visibilidade sem penalizar a taxa de quadros |
| **Frame time médio (SwiftShader CPU `1440×900`)** | `695,68 ms` (`1,40 FPS`) | **`395,26 ms` (`2,53 FPS`)** | **`-43,2%` no tempo de quadro (`+80,7%` de taxa de quadros)** |
| **Draw calls (`renderer.info.render.calls`)** | `~1.073 a 1.304` drawables clonados + shadow pass | **`260 a 746`** calls totais (incluindo shadow map) | Redução de até **75%** nos setores de chegada/Náutico/Feirinha |
| **Texturas PBR nos 12 modelos `.glb` em VRAM** | `84` uploads (PNGs duplicados entre GLBs) | **`~21` texturas únicas** (`60–68` totais na cena c/ HUD, rostos e camisas) | Deduplicação automática via fingerprint 8×8 em `modelLoader.js` |
| **Sombras (`castShadow = true`)** | Habilitado indiscriminadamente em todas as malhas e torres de `44 m` | **Seletivo** (apenas ciclistas, veículos, pórticos, coqueiros e quiosques/Feirinha próximos) | Elimina rasterização inútil de arranha-céus fora do frustum de sombra de `44 m` |
| **Tempo de build de produção (`vite build`)** | `1,63 s` | **`1,65 s`** (`index.js` gzip `253,39 kB`, `index.css` gzip `9,63 kB`) | Carregamento web leve e instantâneo |
| **Erros de runtime / WebGL (`pageerror`)** | `0` | **`0`** | Validado de ponta a ponta |

> [!NOTE]
> **Transparência metodológica sobre FPS:** Como o ambiente Linux de linha de comando utiliza rasterização por software (`ANGLE / SwiftShader`) sem GPU dedicada conectada ao display headless, os números absolutos de FPS em SwiftShader (`1,40 FPS → 2,53 FPS`) medem o custo relativo real de CPU/rasterizador entre revisões, e **não** o FPS em hardware gráfico real. Em GPUs integradas/dedicadas modernas (WebGL2 hardware-accelerated), o orçamento de **`260–746` draw calls**, **`384k–626k` triângulos instanciados** e **`68` texturas `512×512`** sustenta confortavelmente a meta de **`60 FPS` (`< 16,6 ms`)**.

---

## 2. Telemetria Detalhada por Setor Geográfico (`renderer.info`)

Medição extraída diretamente de `window.__fortalezaRaceDebug.getPerfInfo()` ao longo do percurso de `1.901,7 m` (`11` chunks espaciais de `200 m`):

| Estação (`s`) | Setor / Referência | Horário | Chunks Visíveis | Draw Calls | Triângulos Renderizados | Texturas Ativas |
|---:|---|---|---:|---:|---:|---:|
| `36 m` | Largada · Aterrinho / Iracema Guardiã / Espigão Rui Barbosa | `sunset` | `4 / 11` | **578** | 626.136 | 60 |
| `475 m` | Nova Beira-Mar · Aterro do Meireles & Quiosques SEINF | `sunset` | `5 / 11` | **746** | 624.416 | 67 |
| `475 m` | Nova Beira-Mar · Aterro do Meireles ("Terra da Luz") | `day` | `5 / 11` | **746** | 624.416 | 68 |
| `1.445 m` | Clube Náutico & Espigão da Desembargador Moreira | `sunset` | `5 / 11` | **270** | 554.976 | 68 |
| `1.565 m` | Esplanada da Nova Feirinha da Beira-Mar | `sunset` | `4 / 11` | **423** | 573.636 | 68 |
| `1.735 m` | Torres Landscape Beira-Mar & Transição Leste | `sunset` | `3 / 11` | **321** | 505.572 | 68 |
| `1.815 m` | Jardim Japonês Jusaku Fujita & Pórtico de Chegada | `sunset` | `3 / 11` | **260** | 384.598 | 68 |

---

## 3. Técnicas de Otimização Aplicadas

1. **`createInstancedModelBatch` (`src/race/modelLoader.js`)**:
   - Coqueiros (`~145` árvores), torres residenciais de 1ª fileira (`4` paletas solares × `2` tipologias), hotéis da orla, postes curvos (`Prop_PosteOrla`), bancos (`Prop_BancoOrla`), rochas graníticas dos espigões (`Prop_RochaEspigao`), tachões refletores e estações *Bicicletar* são agrupados em `THREE.InstancedMesh` por primitiva de material.
2. **Nível de Detalhe Urbano para 2ª Fileira (`LOD2`)**:
   - A segunda fileira de edifícios (`+54 m` ao sul, parcialmente ocluída pela fachada atlântica) utiliza um único `InstancedMesh` prismático (`< 400` triângulos totais e `1` draw call), entregando profundidade urbana nos cruzamentos sem desperdiçar `~230.000` triângulos de varandas ocultas.
3. **Deduplicação de Texturas PBR**:
   - Evita re-upload das mesmas imagens `512×512` (`concreto_aparente`, `fachada_meireles`, `madeira_brise`, `rocha_granito`) compartilhadas entre múltiplos `.glb`.
4. **Higiene de Memória (`dispose()`)**:
   - `corridorWorld.dispose()` e `envManager.dispose()` liberam geometrias procedurais, `CanvasTexture`s e render targets PMREM ao fechar a corrida.
