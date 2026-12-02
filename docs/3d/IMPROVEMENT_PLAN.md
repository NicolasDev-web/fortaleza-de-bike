# Plano Priorizado de Melhorias 3D (`IMPROVEMENT_PLAN`)

Este documento especifica, no padrão Spec-Driven Development, todas as melhorias críticas, altas, médias e de acabamento projetadas e implementadas para reconstruir a Orla Beira-Mar de Fortaleza.

---

## M01 — Correção de Winding Order das Fitas Costeiras (`makeRibbonGeometry`)
- **Problema identificado:** As malhas contínuas de oceano, espuma, areia molhada, praia seca, calçadão, asfalto, ciclovia e esplanada eram invisíveis na cena WebGL.
- **Evidência:** Capturas `before_02_start_iracema.png` e `before_06_cam_low.png` mostravam apenas o plano cinza `#1b262c` sob os objetos; análise vetorial de `idx.push(base, base+2, base+1)` comprovou normais `(0, -1, 0)` descartadas por backface culling.
- **Solução técnica:** Reordenar os índices para `(base, base+1, base+2, base+1, base+3, base+2)` garantindo orientação anti-horária vista de `+Y` e normais `(0, +1, 0)`, além de inclinar sutilmente a borda oceânica distante (`+2,1 m` em `-640 m`) para leitura franca do mar a partir da câmera do ciclista.
- **Arquivos envolvidos:** `src/race/corridorWorld.js`.
- **Prioridade:** P0 — Crítica.
- **Complexidade:** Baixa.
- **Impacto esperado:** Restauração imediata de 100% das camadas geográficas costeiras (mar, arrebentação, engorda, calçadão, ciclovia e avenida).
- **Critério de aceitação:** Todas as faixas visíveis sem buracos ou inversão de face nas 3 câmeras (`chase`, `low`, `fp`).
- **Método de validação:** Inspeção visual em Chromium WebGL (`final_02` a `final_08`).

---

## M02 — Reversão Fiel da Seção Transversal da Av. Beira-Mar (Ciclovia no Lado Mar)
- **Problema identificado:** A ciclovia estava pintada no lado direito/sul (`+1,9..+4,5 m`), junto aos prédios, separada do calçadão e da praia por duas faixas de automóveis.
- **Evidência:** Código legado de `makeCoastalAsphaltPBR()` (`x = 668..972`) e `racePhysics.js` (`PROTECTED_LANE_MIN = 1.9`), contradizendo o projeto executivo da Nova Beira-Mar (SEINF/AMC).
- **Solução técnica:** Mover a ciclovia bidirecional verde-esmeralda (`2,90 m`) para `[-4,95..-2,05 m]` (lado mar/calçadão), meio-fio e tachões para `-1,90 m`, e alocar as duas faixas motorizadas em `[-1,75..+5,20 m]`, atualizando o grid, a IA do pelotão e o detector de tráfego.
- **Arquivos envolvidos:** `src/race/corridorWorld.js`, `src/race/racePhysics.js`, `src/race/raceLife.js`.
- **Prioridade:** P0 — Crítica.
- **Complexidade:** Média.
- **Impacto esperado:** Coerência geográfica imediata para qualquer morador de Fortaleza e contato visual direto com o calçadão, monumentos e oceano.
- **Critério de aceitação:** Pelotão largando e correndo junto ao calçadão à esquerda; carros restritos às faixas direitas (`+0,12 m` e `+3,35 m`).
- **Método de validação:** Capturas em pista e verificação de `playerLane = -3.5` com `0` colisões indevidas.

---

## M03 — Orientação Frontal e Assentamento Pavimentado de Quiosques e Nova Feirinha
- **Problema identificado:** Todos os quiosques SEINF e pavilhões da Nova Feirinha estavam de costas para o calçadão (`yaw - Math.PI / 2`) e flutuando sobre a areia por causa do calçadão estreito (`5,4 m`).
- **Evidência:** Em `build_assets.py`, a fachada frontal está em `+Y` (`-Z` no glTF), de modo que `yaw - π/2` apontava os balcões para `-right` (oceano).
- **Solução técnica:** Ampliar `promenadeWidth` para `13,2–14,6 m` (`21,6 m` na esplanada da Nova Feirinha) e rotacionar quiosques e pavilhões com **`yaw + Math.PI / 2`**, voltando balcões, mesas, guarda-sóis e boxes iluminados diretamente para o passeio e a ciclovia.
- **Arquivos envolvidos:** `src/race/routeBuilder.js`, `src/race/fortalezaLandmarks.js`, `src/race/corridorWorld.js`.
- **Prioridade:** P0 — Crítica.
- **Complexidade:** Baixa.
- **Impacto esperado:** Leitura arquitetônica autêntica da Nova Beira-Mar e da Feirinha de Artesanato.
- **Critério de aceitação:** Mesas/balcões voltados para a pista e 100% apoiados sobre o piso intertravado.
- **Método de validação:** Capturas `final_03_meireles_aterro_sunset.png` e `final_06_nova_feirinha_sunset.png`.

---

## M04 — Encurtamento Vitrine do Percurso (`~1,90 km`) e Saneamento Topológico
- **Problema identificado:** Percurso anterior de `3,35 km` até o Cais do Porto era longo demais (~4 min) para vitrine e continha um zigue-zague espúrio de `20,2 m` na junção `seg[29] → seg[35]`.
- **Evidência:** Inspeção de vértices de `dados.json` em `s = 1.495..1.536 m` (`-3.72573` → `-3.72591` → `-3.72573`).
- **Solução técnica:** Recortar o circuito entre o **Aterrinho / Rui Barbosa** e logo após o **Jardim Japonês Jusaku Fujita** (`1.901,7 m`, ~70–80 s), aplicando filtragem monotônica oeste → leste (`buildCleanMonotonicChain`).
- **Arquivos envolvidos:** `src/race/routeBuilder.js`, `src/race/raceHud.js`.
- **Prioridade:** P1 — Alta.
- **Complexidade:** Média.
- **Impacto esperado:** Ritmo dinâmico concentrando os maiores cartões-postais entre Praia de Iracema e Meireles sem trechos repetitivos.
- **Critério de aceitação:** Distância exibida `1,90 km`, curva limpa na Des. Moreira e chegada após o Jardim Japonês.
- **Método de validação:** Minimapa, HUD e telemetria `circuit.length = 1901.7`.

---

## M05 — Escala Real dos Espigões, Marcos do Meireles e Jardim Japonês Georreferenciado
- **Problema identificado:** Espigões tinham `42 m` e `56 m` (não chegavam ao mar), faltavam referências marcantes (*Clube Náutico*, *Landscape*, quadras de areia, ruas transversais) e o Jardim Japonês estava deslocado em `~255 m`.
- **Evidência:** Comparação com editais SEINF (`270 m` e `245 m`) e coordenada oficial do Jardim Japonês (`-3.7254, -38.4909`).
- **Solução técnica:** Expandir os espigões para `210 m` e `195 m` mar adentro com mirante circular; construir o *Clube Náutico* e as torres *Landscape* voltados para `+X` (avenida/mar); abrir 6 ruas transversais com faixas elevadas AMC; adicionar 5 quadras de beach tennis/vôlei na engorda; e reconstruir o Jardim Japonês com *Torii*, ponte *Soribashi* e espelho d'água antes da chegada.
- **Arquivos envolvidos:** `src/race/fortalezaLandmarks.js`, `src/race/corridorWorld.js`, `src/race/routeBuilder.js`.
- **Prioridade:** P1 — Alta.
- **Complexidade:** Alta.
- **Impacto esperado:** Reconhecimento imediato de cada setor da Beira-Mar sem depender de legendas.
- **Critério de aceitação:** Marcos nas posições geográficas corretas, voltados para a via e livres de colisão com a pista.
- **Método de validação:** Capturas `final_02`, `final_05`, `final_06` e `final_08`.

---

## M06 — Iluminação Solar Tropical ("Pôr do Sol no Espigão" + Seletor de Horário + PMREM Costeiro)
- **Problema identificado:** A cena usava céu noturno escuro (`#0c1f3a`) e reflexos de estúdio fechado (`RoomEnvironment`), escondendo o mar verde-esmeralda e a arquitetura praiana.
- **Evidência:** Capturas `before_02` a `before_07`.
- **Solução técnica:** Implementar `createCoastalEnvironmentManager` (PMREM costeiro procedural) e 3 presets completos em `TIME_OF_DAY_PRESETS` (`sunset` 16h50 padrão com sol dourado a oeste sobre a Praia de Iracema, `day` 10h30 "Terra da Luz" e `twilight` 18h05), com seletor no Lobby e botão/atalho `L` em tempo real.
- **Arquivos envolvidos:** `src/three/studioEnvironment.js`, `src/race/corridorWorld.js`, `src/race/raceMode.js`, `src/race/raceHud.js`, `src/styles/race.css`.
- **Prioridade:** P1 — Alta.
- **Complexidade:** Média.
- **Impacto esperado:** Identidade solar inconfundível de Fortaleza com legibilidade total da pista.
- **Critério de aceitação:** Troca instantânea entre os 3 horários no Lobby e durante a corrida (`L`).
- **Método de validação:** Capturas comparativas `sunset`, `day` e `twilight`.

---

## M07 — Otimização GPU: Deduplicação de Texturas, `InstancedMesh` Urbano e LOD2 de 2ª Fileira
- **Problema identificado:** Centenas de `.clone(true)` para edifícios, coqueiros, postes, bancos e rochas + 84 imagens PNG duplicadas nos GLBs + `castShadow = true` universal.
- **Evidência:** Inventário com `84` texturas embutidas e `1.243` drawables ativos na cena anterior.
- **Solução técnica:** Deduplicar texturas PBR idênticas por hash 8×8 no carregamento (`modelLoader.js`); converter coqueiros, torres de 1ª fileira, hotéis, postes, bancos e rochas para `createInstancedModelBatch` (`InstancedMesh`); criar 2ª fileira urbana `LOD2` em `1` draw call (`< 400` tris); e restringir `castShadow` aos objetos próximos à pista.
- **Arquivos envolvidos:** `src/race/modelLoader.js`, `src/race/fortalezaLandmarks.js`.
- **Prioridade:** P1 — Alta.
- **Complexidade:** Média.
- **Impacto esperado:** Queda drástica de draw calls e consumo de VRAM mantendo horizonte rico.
- **Critério de aceitação:** Redução superior a `70%` nos draw calls da cena e `0` vazamentos no `dispose()`.
- **Método de validação:** Telemetria `renderer.info` em `docs/3d/PERFORMANCE.md`.

---

## M08 — Correção de Artefatos de Câmera 1ª Pessoa, Toponímia HUD e Pórticos
- **Problema identificado:** `neckMesh` flutuando diante da lente em 1ª pessoa; nome `"FERROVIÁRIO"` cortado no banner; HUD marcando `'Meireles'` em pleno Aterrinho da Praia de Iracema.
- **Evidência:** Capturas `before_02_start_iracema.png` e `before_07_cam_fp.png`.
- **Solução técnica:** Ocultar `m.head.parent` (`neckGroup`) na câmera `fp`; ajustar tamanho dinâmico e `maxWidth` em `paintBannerCanvas`; e atribuir `'Praia de Iracema'` em `s < 280 m`.
- **Arquivos envolvidos:** `src/race/raceMode.js`, `src/three/crestTextures.js`, `src/race/routeBuilder.js`.
- **Prioridade:** P2 — Média.
- **Complexidade:** Baixa.
- **Impacto esperado:** Acabamento visual limpo em todas as câmeras e fidelidade toponímica.
- **Critério de aceitação:** Zero polígonos espúrios na lente `fp`, escudos/textos íntegros e bairro correto no HUD.
- **Método de validação:** Capturas `final_02` e `after_10_cam_fp.png`.
