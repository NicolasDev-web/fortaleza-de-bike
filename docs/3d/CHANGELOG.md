# Changelog Técnico — Reconstrução 3D e Experiência Fortaleza de Bike (v2.3)

## Resumo das Entregas

### 1. Identidade Visual, Dark Mode Exclusivo & Transições (`v2.1` → `v2.2`)
- Tema bloqueado exclusivamente em **Dark Mode** (`src/styles/tokens.css`, `src/styles/layout.css`, `src/main.js`, `src/map/mapController.js`), removendo alternância clara e adicionando `#topRaceBtn`, `#mapAura` e `#chapterBanner`.
- **Ciclistas 3D no Hero (`src/three/*`)**: texturas de camisa `1024×1024` com os escudos oficiais de **Fortaleza**, **Ceará** e **Ferroviário** (`public/assets/escudos/*.svg`), mapa facial PBR `512×512`, cabeça esculpida, óculos translúcidos e bicicleta com IK de 2 ossos em estúdio PBR.
- **Coreografia de Transições (`src/transitions/*`)**: banner narrativo de capítulos, pulso de aura no mapa, animação escalonada de tabelas e rotas no mapa, marcadores *pop-in*, *marcha de linhas* e *zoom-warp* no modal.

### 2. Pipeline Profissional Blender 4.3.2 (Spec-Driven Development)
- **Auditoria Inicial**: modelos originais `v2.2` preservados em `assets/3d/archive_v2_2/*.glb`, auditados em `docs/3d/audit_before.json` e `docs/3d/AUDITORIA_3D.md`, e renderizados em Cycles (`docs/3d/before/*.png`).
- **Ponte glTF 2.0 em Python Puro (`tools/blender/gltf_bridge.py`)**: desenvolvida para contornar a ausência de `numpy` no Python `3.13` embarcado no Blender `4.3.2`, permitindo importação e exportação glTF `.glb` completa com hierarquia de nós pai-filho e texturas PNG PBR embutidas.
- **Arquitetura de Produção em Blender**:
  - `tools/blender/bake_textures.py`: geração de 21 texturas PNG PBR `512×512` (`*_base.png`, `*_orm.png`, `*_normal.png`) em `assets/3d/textures/`.
  - `tools/blender/build_assets.py` & `generate_lods.py` & `export_glb.py`: criação de 12 arquivos `.blend` editáveis em `assets/3d/source/` e exportação validada de 12 `.glb` em `public/assets/models/`.
  - `tools/blender/validate_assets.py`: geração de `docs/3d/INVENTARIO_ASSETS.json` (`12` arquivos, `40.780` tris totais, `84` imagens embutidas, `0` malhas sem UV, `ground_offset_z: 0.0` em todos os assets, `all_passed: true`).
  - `tools/blender/render_previews.py`: geração de renders comparativos pós-reconstrução em `docs/3d/after/*.png`.

### 3. Reconstrução Geográfica da Orla Beira-Mar (`src/race/*`)
- **`src/race/routeBuilder.js`**: percurso único contínuo utilizando a cadeia oficial georreferenciada `Segs [29, 35, 38, 26]` (`3.345,27 m`, passo de `4 m`, `837` amostras, `infraPct = 95%`), projeção real via `projectCoordOnCircuit()`, larguras variáveis de praia/calçadão/enrocamento e 8 `geoRefs` / 7 marcos (`milestones`).
- **`src/race/corridorWorld.js`**: corredor costeiro de 6 zonas com texturas PBR procedurais (piso intertravado, piso tátil, cooper, ciclovia verde, asfalto desgastado com faixas, meio-fio e tachões), mar animado em Hora Azul e culling espacial em chunks de `200 m` (`dS > -180 && dS < 580`).
- **`src/race/fortalezaLandmarks.js`**: posicionamento fiel dos marcos reais da Beira-Mar: silhueta oeste da Ponte dos Ingleses, Espigão da Rui Barbosa, Estátua de Iracema Guardiã, quiosques/bancos/academias/postes LED modernos da Nova Beira-Mar, skyline do Meireles com 3 tipologias arquitetônicas (`edificio`, `edificioVar2`, `hotel`), Espigão da Des. Moreira, Nova Feirinha (`feirinha_pavilhao.glb`), Jardim Japonês, Iracema do Mucuripe, jangadas com velas coloridas, Mercado dos Peixes (`mercado_peixes.glb`) e Novo Farol do Mucuripe (`71,1 m`) sobre o Morro Santa Terezinha.
- **`src/race/raceLife.js`**: tráfego multi-classe (`Vehicle_Sedan`, `Vehicle_Hatch`, `Vehicle_SUV`, `Vehicle_Moto`) com rotação exata no pivô pai de cada roda (`4` rodas para carros, `2` para motos), pedestres/corredores/torcedores dessincronizados, coqueiros ao vento e fragatas/gaivotas costeiras.

### 4. Documentação Spec-Driven (`docs/3d/`)
- [`AUDITORIA_3D.md`](AUDITORIA_3D.md) & [`audit_before.json`](audit_before.json)
- [`REFERENCIAS_FORTALEZA.md`](REFERENCIAS_FORTALEZA.md) & [`MANIFESTO_GEOGRAFICO.json`](MANIFESTO_GEOGRAFICO.json)
- [`DIRECAO_ARTISTICA.md`](DIRECAO_ARTISTICA.md), [`SPEC_3D.md`](SPEC_3D.md), [`PLANO_IMPLEMENTACAO.md`](PLANO_IMPLEMENTACAO.md)
- [`INVENTARIO_ASSETS.json`](INVENTARIO_ASSETS.json), [`PERFORMANCE.md`](PERFORMANCE.md), [`CHANGELOG.md`](CHANGELOG.md)

---

## Matriz Ponderada de Avaliação Final (SDD — Fortaleza 3D Architect)

| Critério | Peso | Nota (0–10) | Evidência Verificada | Observação / Limitação Remanescente |
|---|---:|---:|---|---|
| 1. Fidelidade geográfica a Fortaleza | 25% | **8,5** | Rota `3.345,27 m` sobre `Segs [29, 35, 38, 26]` reais com 8 `geoRefs` e 7 marcos reais de Aterrinho → Mucuripe (`routeBuilder.js`, `MANIFESTO_GEOGRAFICO.json`) | Prédios residenciais intermediários usam espaçamento regularizado sobre 3 tipologias (`representative`) em vez de *footprints* individuais cadastrais de cada lote |
| 2. Qualidade dos modelos no Blender | 20% | **8,8** | 12 `.blend` + 12 `.glb` validados no Blender `4.3.2` (`40.780` tris, `uv_layers_max = 1`, `0` malhas sem UV, `ground_offset_z = 0.0`) e inspecionados via `docs/3d/after/*.png` | Geometrias de pedestres, ciclistas da corrida e aves costeiras permanecem procedurais em Three.js (`raceLife.js`) sem malha GLB *rigged* |
| 3. Materiais PBR e iluminação | 15% | **8,5** | 84 texturas PNG PBR (`512×512` `base`/`orm`/`normal`) embutidas nos `.glb` + iluminação de Hora Azul balanceada (`hemi=1.05`, `sun=1.75`, `fill=0.65`, `toneMappingExposure=1.06`) | `veiculo_urbano.glb` utiliza materiais PBR escalares (`metallic/roughness`) para pintura, vidro e rodas sem bitmap embutido |
| 4. Coerência urbana e paisagística | 15% | **8,8** | 6 zonas de pavimentação, postes LED modernos sem fiação aérea, enrocamento na Volta da Jurema, `526` objetos estáticos validados com **`0` obstruções na pista** | Algumas transições laterais entre calçadão e recuo dos prédios ainda dependem de variação procedural modular |
| 5. Imersão durante a corrida | 10% | **8,7** | Pelotão com escudos oficiais, alertas de passagem pelos 7 marcos reais, jangadas animadas na enseada, tráfego 4 classes e HUD dedicado à orla | Falta teste interativo humano/WebGL completo do ciclo de câmera em dispositivo móvel |
| 6. Performance em tempo real | 10% | **8,5** | Chunks espaciais de `200 m` reduzem triângulos ativos de `1.098.714` para `172.176–334.474` (`-69,6%` a `-84,3%`) com continuidade entre `s=795 m` e `s=800 m` e `dispose()` limpo | FPS real em navegador com GPU não medido nesta sessão CLI (validação baseada em orçamento de drawables/triângulos e build de produção) |
| 7. Organização técnica e documentação | 5% | **9,5** | Separação limpa entre `tools/blender/`, `assets/3d/{archive_v2_2,textures,source}/`, `public/assets/models/` e 9 relatórios/manifestos SDD em `docs/3d/` | — |
| **Média Ponderada Final** | **100%** | **8,68 / 10** | Pipeline validado de ponta a ponta (`validate_assets.py`, `verify_race_v23.mjs`, `vite build`) | Recomenda-se inspeção visual final no navegador local (`http://localhost:5173/`) antes de `git push` |

---

## Pendências Conhecidas para Evoluções Futuras (Fora do Escopo v2.3)

1. Substituir ciclistas, pedestres e aves procedurais de `src/race/raceLife.js` / `raceMode.js` por personagens GLB *rigged* com ciclos de animação exportados do Blender.
2. Ingerir poligonais individuais (OSM/Geoportal) dos edifícios frontais do Meireles para variar larguras, recuos e altimetrias bloco a bloco.
3. Realizar perfilamento WebGL de GPU/frame-time em navegador real (`Chrome DevTools` / `Spector.js`) em hardware desktop e mobile.
