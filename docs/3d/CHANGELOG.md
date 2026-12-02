# Histórico de Melhorias 3D (`CHANGELOG`)

## [v3.0.0] — 2026-12-02 — Reconstrução Geográfica, Solar e Arquitetônica da Vitrine Fortaleza (`1,90 km`)

### Corrigido (Crítico)
- **`src/race/corridorWorld.js`**: corrigida a ordem de índices (winding order) em `makeRibbonGeometry` de `(base, base+2, base+1)` para `(base, base+1, base+2, base+1, base+3, base+2)`, restaurando normais `+Y` e eliminando o backface culling que ocultava o oceano, a espuma, a engorda de areia, o calçadão, o asfalto, a ciclovia e a esplanada.
- **`src/race/corridorWorld.js`, `src/race/racePhysics.js`, `src/race/raceLife.js`**: invertida a seção transversal da Av. Beira-Mar para corresponder à realidade de Fortaleza — ciclovia bidirecional verde-esmeralda movida para o **lado mar (`-4,95..-2,05 m`)** junto ao calçadão e à pista de cooper, meio-fio/tachões em `-1,90 m` e tráfego automotor nas duas faixas sul (`+0,12 m` e `+3,35 m`).
- **`src/race/fortalezaLandmarks.js`, `src/race/routeBuilder.js`**: corrigida a rotação dos quiosques padronizados SEINF e dos 4 pavilhões da Nova Feirinha para `yaw + Math.PI / 2` (frente voltada para o calçadão/ciclovia) e ampliada a largura pavimentada do calçadão (`13,2 m` a `21,6 m`), eliminando objetos flutuando na areia.

### Adicionado & Reconstruído
- **`src/race/routeBuilder.js`**: trajeto encurtado sob medida para vitrine de **`1,90 km` (~70–80 s)** entre o **Aterrinho da Praia de Iracema (`Av. Rui Barbosa`)** e o **Jardim Japonês Jusaku Fujita (`Meireles`)**, com filtragem monotônica eliminando o zigue-zague de `20 m` na junção `seg[29] → seg[35]` e correção toponímica do bairro `Praia de Iracema` no Aterrinho.
- **`src/race/fortalezaLandmarks.js`**:
  - Espigões da Rui Barbosa (`210 m`) e do Náutico / Des. Moreira (`195 m`) reconstruídos em escala costeira fiel avançando mar adentro com mirante circular e enrocamento granítico;
  - Implantação da sede do **Clube Náutico Atlético Cearense**, das torres gêmeas contemporâneas **Landscape Beira-Mar**, de **5 quadras de areia (Beach Tennis / Vôlei)** com guarda-sóis na engorda e do **Jardim Japonês Jusaku Fujita** completo (*Torii*, ponte arqueada *Soribashi*, lago e lanternas *Tōrō*) em sua coordenada real (`-3.7254, -38.4909`);
  - Abertura das 6 ruas transversais reais (*Av. Rui Barbosa*, *Rua João Cordeiro*, *Rua Ildefonso Albano*, *Rua Osvaldo Cruz*, *Av. Desembargador Moreira* e *Rua Júlio Ibiapina*) com travessias elevadas padrão AMC.
- **`src/three/studioEnvironment.js`, `src/race/corridorWorld.js`, `src/race/raceMode.js`, `src/race/raceHud.js`**: novo gerenciador PMREM costeiro procedural + 3 presets solares completos (**Pôr do Sol · 16h50** padrão, **Terra da Luz · 10h30** e **Entardecer · 18h05**) com seletor interativo no Lobby e tecla/botão `L` em corrida.
- **`src/race/modelLoader.js`, `src/race/fortalezaLandmarks.js`**: deduplicação automática de texturas PBR em VRAM e conversão de coqueiros, edifícios de 1ª fileira, hotéis, postes, bancos, rochas e 2ª fileira urbana (`LOD2`) para `InstancedMesh`.
- **`src/race/raceMode.js`, `src/three/crestTextures.js`**: eliminada a malha residual do pescoço (`neckGroup`) na câmera em 1ª pessoa e corrigido o ajuste tipográfico dos banners dos clubes nos pórticos.
- **`docs/3d/`**: criados `AUDIT.md`, `GEOGRAPHIC_VALIDATION.md`, `REFERENCES.md`, `IMPROVEMENT_PLAN.md`, `ROUTE_SPEC.md`, `ASSET_INVENTORY.md` e atualizados `PERFORMANCE.md` e `CHANGELOG.md`.

---

## [v2.3.0] — 2026-12-01 — Pipeline Paramétrico Blender 4.3.2 PBR
- Geração inicial dos 12 ativos `.glb` com UVs, mapas PBR `512×512` (`base`, `orm`, `normal`) e pivôs hierárquicos de veículos via `tools/blender/build_assets.py` e `gltf_bridge.py`.
