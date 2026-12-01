# Relatório de Performance e Orçamento Técnico 3D — Grande Prêmio Orla Beira-Mar (v2.3)

**Motor Gráfico**: Three.js (`GLTFLoader` + PBR `MeshStandardMaterial` + `InstancedMesh` + Culling Espacial por Chunks)  
**Pipeline 3D**: Blender `4.3.2` (`bpy`) → Ponte glTF 2.0 (`tools/blender/gltf_bridge.py`) → Exportação `.glb` com mapas PBR `512×512` embutidos (`base`, `orm`, `normal`)

---

## 1. Resumo Comparativo: Assets Before (`v2.2`) vs. After (`v2.3 Blender PBR`)

| Métrica de Inventário | Antes (`assets/3d/archive_v2_2`) | Depois (`public/assets/models`) | Variação / Diagnóstico |
|---|---:|---:|---|
| Arquivos `.glb` | 8 | 12 | +4 novos marcos/prop packs (`edificio_orla_var2`, `feirinha_pavilhao`, `mercado_peixes`, `mobiliario_urbano`) |
| Peso total em disco | 831.116 B (`0,79 MB`) | 8.508.464 B (`8,11 MB`) | Aumento justificado pelas 84 imagens PNG PBR (`512×512`) embutidas nos binários |
| Triângulos totais do catálogo | 8.608 tris | 40.780 tris | +373,7% de detalhamento arquitetônico e silhueta, mantendo orçamento web |
| Malhas sem UV | 100% (`uv_layers_max = 0`) | 0% (`uv_layers_max = 1`, `no_uv = 0`) | Todos os 12 `.glb` passaram na validação UV |
| Texturas PBR embutidas | 0 imagens | 84 imagens (`*_base`, `*_orm`, `*_normal`) | 11/12 assets com atlas PBR completos (`veiculo_urbano.glb` usa PBR escalar para pintura metálica, vidro e alumínio) |
| Erro de cota no solo (`ground_offset_z`) | Até `-0,2057 m` (jangada) e `-0,1256 m` (coqueiro) | `0,0000 m` em todos os 12 `.glb` | Corrigido na origem Blender (`INVENTARIO_ASSETS.json`: `all_passed: true`) |

---

## 2. Comparação Individual por Modelo (`.glb`)

| Arquivo | Antes (Bytes / Tris / Mat.) | Depois (Bytes / Tris / Mat. / Imgs) | Status Validação |
|---|---:|---:|---|
| `coqueiro_fortaleza.glb` | 51.204 B · 1.200 tris · 3 mat. | 443.836 B · 2.276 tris · 5 mat. · 3 imgs | PASS (`z=0.0`) |
| `edificio_orla_luxo.glb` | 302.420 B · 2.244 tris · 7 mat. | 979.568 B · 5.844 tris · 9 mat. · 9 imgs | PASS (`z=0.0`) |
| `edificio_orla_var2.glb` | *(inexistente)* | 826.676 B · 4.436 tris · 9 mat. · 9 imgs | PASS (`z=0.0`) |
| `hotel_beira_mar.glb` | 207.296 B · 1.536 tris · 5 mat. | 887.812 B · 5.000 tris · 10 mat. · 9 imgs | PASS (`z=0.0`) |
| `quiosque_orla.glb` | 75.556 B · 848 tris · 5 mat. | 573.560 B · 2.976 tris · 8 mat. · 6 imgs | PASS (`z=0.0`) |
| `estatua_iracema.glb` | 49.688 B · 980 tris · 3 mat. | 866.792 B · 2.036 tris · 4 mat. · 9 imgs | PASS (`z=0.0`) |
| `jangada_cearense.glb` | 41.588 B · 764 tris · 3 mat. | 491.484 B · 1.510 tris · 5 mat. · 6 imgs | PASS (`z=0.0`) |
| `farol_mucuripe.glb` | 40.004 B · 476 tris · 4 mat. | 279.724 B · 1.524 tris · 6 mat. · 3 imgs | PASS (`z=0.0`) |
| `veiculo_urbano.glb` | 63.360 B · 560 tris · 6 mat. | 680.884 B · 5.936 tris · 7 mat. · 0 imgs | PASS (`z=0.0`, multi-classe 4 veículos) |
| `feirinha_pavilhao.glb` | *(inexistente)* | 704.172 B · 3.336 tris · 6 mat. · 9 imgs | PASS (`z=0.0`) |
| `mercado_peixes.glb` | *(inexistente)* | 816.680 B · 4.360 tris · 8 mat. · 9 imgs | PASS (`z=0.0`) |
| `mobiliario_urbano.glb` | *(inexistente)* | 957.276 B · 1.546 tris · 9 mat. · 12 imgs | PASS (`z=0.0`, 5 props modulares) |

---

## 3. Benchmark da Cena Completa em Three.js (`buildCorridorWorld`)

Medição executada diretamente em Node.js com carregamento real dos 12 arquivos `.glb` de `public/assets/models/`, do traçado oficial (`3.345,27 m`, `837` amostras a cada `4 m`, `infraPct = 95%`) e de `buildCorridorWorld` (`src/race/corridorWorld.js`, `src/race/fortalezaLandmarks.js`, `src/race/raceLife.js`):

### 3.1 Sem Culling Espacial vs. Com Culling por Chunks de `200 m` (`CHUNK_LEN = 200`, janela `[-80m, +480m]` / `dS > -180 && dS < 580`)

- **Cena completa sem culling (`18` chunks)**: `3.206` drawables ativos, `1.093.834` triângulos únicos (`1.098.714` instanciados).
- **Com culling espacial por estação (`playerS`)**:

| Estação (`playerS`) | Trecho | Chunks Ativos (de 18) | Drawables Visíveis | Triângulos Únicos | Triângulos Instanciados | Redução vs. Sem Culling |
|---:|---|---:|---:|---:|---:|---:|
| `s = 0 m` | Aterrinho / Iracema Guardiã | 3 | 1.073 | 249.312 | 254.192 | **-76,9%** |
| `s = 795 m` | Fronteira de Chunk (Meireles Oeste) | 4 | 1.243 | 320.116 | 324.996 | **-70,4%** |
| `s = 800 m` | Pós-fronteira (Meireles Oeste) | 4 | 1.243 | 320.116 | 324.996 | **-70,4%** |
| `s = 1600 m` | Nova Feirinha / Des. Moreira | 4 | 1.224 | 303.356 | 308.236 | **-71,9%** |
| `s = 2400 m` | Volta da Jurema / Jardim Japonês | 4 | 1.304 | 329.594 | 334.474 | **-69,6%** |
| `s = 3100 m` | Mucuripe / Mercado dos Peixes | 3 | 862 | 167.296 | 172.176 | **-84,3%** |

> [!NOTE]
> Observe a continuidade perfeita em `s = 795 m` e `s = 800 m` (`4` chunks visíveis e `1.243` drawables idênticos), eliminando o risco de *popping* abrupto em divisas de bloco.

### 3.2 Integridade Física, Tráfego e Memória

- **Desobstrução da pista**: `526` objetos estáticos verificados dentro dos chunks contra a faixa útil da via + ciclovia (`±5,4 m`, `y < 2,2 m`); **`0` objetos obstruindo a pista (`blockingObjectsCount: 0`)**.
- **Pivôs de roda por classe de veículo (`raceLife.js`)**:
  - `Vehicle_Sedan`: `4` pivôs (`Wheel_FL_2`, `Wheel_FR_2`, `Wheel_RL_2`, `Wheel_RR_2`)
  - `Vehicle_Hatch`: `4` pivôs (`Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`)
  - `Vehicle_SUV`: `4` pivôs (`Wheel_FL_1`, `Wheel_FR_1`, `Wheel_RL_1`, `Wheel_RR_1`)
  - `Vehicle_Moto`: `2` pivôs (`Wheel_F`, `Wheel_R`)
- **Descarte (`world.dispose()`)**: `0` objetos remanescentes na cena após saída do modo corrida.

---

## 4. Limitações de Medição & Otimizações Aplicadas

- **FPS em navegador com GPU real**: Não foi executado benchmark em Chromium headless com WebGL renderizando frames reais na CLI; portanto, a meta de fluidez em tempo real é respaldada aqui pelas medições exatas de redução de geometria ativa (`-69,6%` a `-84,3%` de triângulos via spatial chunk culling), compartilhamento de texturas `512×512`, `InstancedMesh` para tachões/balizadores e `dispose()` limpo.
- **Build de Produção (`npm run build`)**: Vite `6.4.6` gerou `dist/assets/index-CEDRlmH7.js` (`878,35 kB`, gzip `246,63 kB`) e `dist/assets/index-slQTqQY5.css` (`46,40 kB`, gzip `9,57 kB`) em `1,63 s`.
