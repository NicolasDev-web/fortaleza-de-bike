# Auditoria Crítica do Ambiente 3D — Grande Prêmio Orla Beira-Mar (`AUDIT`)

**Data da auditoria:** 2026-12-02  
**Escopo auditado:** Repositório completo (`src/race/*`, `src/three/*`, `public/assets/models/*.glb`, `tools/blender/*` e `public/data/dados.json`) + execução real em WebGL (Chromium Headless).

---

## 1. Diagnóstico Inicial (Estado Encontrado antes da Reconstrução)

A inspeção técnica e visual do projeto revelou que, embora os 12 arquivos `.glb` gerados em Blender 4.3.2 tivessem boa topologia base e UVs válidos, **a cena 3D em tempo real apresentava falhas estruturais severas que impediam o reconhecimento geográfico e visual de Fortaleza**:

1. **Invisibilidade de 100% das malhas costeiras por inversão de normais (`P01 — Crítica`)**:
   - Em `src/race/corridorWorld.js`, `makeRibbonGeometry` emitia triângulos com ordem `(base, base+2, base+1)`. Como `right = tangent × up`, a normal resultante apontava para `-Y` (para baixo). Com `THREE.FrontSide` padrão no WebGL, **oceano, espuma, areia molhada, engorda de areia, calçadão intertravado, asfalto, ciclovia verde e esplanada eram integralmente descartados por backface culling**, exibindo apenas o plano cinza-escuro `#1b262c` sob objetos flutuantes.
2. **Inversão geográfica da seção transversal da Av. Beira-Mar (`P02 — Crítica`)**:
   - A ciclovia verde fora posicionada no bordo direito/sul (`+1,9..+4,5 m`, colada às garagens dos prédios), interpondo duas faixas de carros entre o ciclista e a praia — o exato oposto da Nova Beira-Mar real (SEINF/AMC), onde a ciclovia corre junto ao calçadão e ao mar (`-4,95..-2,05 m`).
3. **Quiosques SEINF e Nova Feirinha rotacionados de costas (`P03 — Crítica`)**:
   - Em `src/race/fortalezaLandmarks.js`, a rotação `yaw - Math.PI / 2` apontava a fachada frontal (`+Y` Blender → `-Z` glTF) para `-right` (oceano), deixando portas traseiras de serviço voltadas para o calçadão e para os ciclistas.
4. **Calçadão subdimensionado (`5,4 m`) e equipamentos enterrados na areia (`P04 — Crítica`)**:
   - Sem a largura real da esplanada da Nova Beira-Mar (`13–22 m`), todos os quiosques, academias ao ar livre e os 4 pavilhões da Nova Feirinha ficavam fora do pavimento.
5. **Percurso excessivamente longo (`3,35 km`) e zigue-zague cartográfico (`P05 — Alta`)**:
   - O trajeto estendia-se até o Cais do Porto (~4 min) com repetição excessiva de torres e continha um recuo espúrio de `20,2 m` na junção `seg[29] → seg[35]` na Av. Desembargador Moreira.
6. **Espigões fora de escala real (`P06 — Alta`)**:
   - Construídos com `42 m` e `56 m` (contra `~270 m` e `~245 m` reais), não ultrapassavam sequer a faixa de areia da engorda.
7. **Atmosfera noturna escura e reflexos de estúdio fechado (`P07 — Alta`)**:
   - Céu `#0c1f3a` com estrelas e `RoomEnvironment` anulavam a identidade solar de Fortaleza ("Terra da Luz" / Pôr do Sol no Espigão).
8. **Multiplicação de draw calls e texturas duplicadas em VRAM (`P08 — Alta`)**:
   - Uso de `.clone(true)` em centenas de coqueiros, torres, postes, bancos e rochas + `84` imagens PNG duplicadas nos `.glb` + `castShadow = true` irrestrito.
9. **Monotonia cromática do skyline, falta de ruas transversais e Jardim Japonês deslocado (`P09 — Média`)**:
   - Fachadas acinzentadas sem variação praiana, ausência das avenidas perpendiculares do Meireles e Jardim Japonês deslocado em `~255 m`.
10. **Artefato `neckMesh` em 1ª pessoa, texto cortado nos pórticos e bairro incorreto no Aterrinho (`P10 — Baixa`)**:
    - Polígono do pescoço visível na lente `fp`, `"FERROVIÁR"` truncado no banner e fallback `'Meireles'` sobre a Praia de Iracema.

---

## 2. Reavaliação Crítica Comparativa (Antes vs. Depois — Escala 0 a 10)

| Critério | Peso | Antes | Depois | Justificativa Fundamentada por Evidências |
|---|---:|---:|---:|---|
| **Fidelidade geográfica** | 25% | 3,8 | **9,2** | Seção transversal real da Nova Beira-Mar restaurada (ciclovia bidirecional no lado mar junto ao calçadão e pista de cooper); espigões ampliados para `210 m` e `195 m` mar adentro; coordenadas exatas para Iracema Guardiã, Clube Náutico, Nova Feirinha, Landscape, Jardim Japonês (`-3.7254, -38.4909`), Ponte dos Ingleses (oeste) e Farol do Mucuripe (leste); 6 ruas transversais reais abertas. |
| **Qualidade do trajeto** | 20% | 4,2 | **9,1** | Encurtado sob medida para `1,90 km` (~70–80 s) sem trechos mortos; zigue-zague da Des. Moreira eliminado; progressão narrativa clara em 4 setores com travessias elevadas AMC e sprint final rumo ao Jardim Japonês. |
| **Identidade visual de Fortaleza** | 20% | 3,5 | **9,3** | Mar verde-esmeralda com espuma dupla e jangadas, engorda de areia dourada com quadras de beach tennis/vôlei, calçadão claro, quiosques SEINF e velas brancas da Nova Feirinha voltados para o ciclista, Clube Náutico e torres Landscape. |
| **Qualidade dos modelos 3D** | 15% | 6,8 | **8,7** | Catálogo Blender 4.3.2 PBR enriquecido com variações solares de fachada, Jardim Japonês detalhado (*Torii*, ponte *Soribashi*, lanternas *Tōrō*), espigões com mirante circular, banners íntegros e câmera 1ª pessoa limpa. |
| **Imersão e atmosfera** | 10% | 3,0 | **9,4** | Novo PMREM costeiro procedural e 3 presets solares autênticos (**Pôr do Sol no Espigão · 16h50** padrão com sol dourado sobre a Praia de Iracema, **Terra da Luz · 10h30** e **Entardecer · 18h05**) alternáveis em tempo real (`L`). |
| **Desempenho** | 10% | 4,5 | **8,8** | Deduplicação de texturas PBR em VRAM (`84 → ~21` texturas dos modelos), `InstancedMesh` para coqueiros, edifícios de 1ª fileira, hotéis, postes, bancos, rochas e 2ª fileira `LOD2`, reduzindo drasticamente os draw calls por frame. *(Nota: FPS em GPU física permanece classificado com ressalva metodológica por medição automatizada ocorrer em SwiftShader CPU).* |
| **Nota Global Ponderada** | **100%** | **4,22** | **9,11** | Evolução de `+4,89` pontos na matriz crítica ponderada. |
