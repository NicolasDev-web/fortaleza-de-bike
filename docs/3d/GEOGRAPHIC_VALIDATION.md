# Validação Geográfica — Grande Prêmio Orla Beira-Mar (Fortaleza, CE)

**Data de validação:** 2026-12-02  
**Sistema de projeção métrica local (`src/race/routeBuilder.js`):**
- Origem de referência regional: `LAT0 = -3.78°`, `LNG0 = -38.53°`
- Escalas métricas locais: `KX = 111.085,45 m/grau` (Leste `+X`), `KZ = 110.540,00 m/grau` (Sul `+Z`; Norte/Mar `-Z`)
- Origem local do circuito (`s = 0 m`): `[-3.72320, -38.50617]` (Raiz do Espigão da Av. Rui Barbosa / Aterrinho da Praia de Iracema)

---

## 1. Critérios de Classificação Epistemológica

Conforme protocolo estrito de direção geográfica:
1. **Confirmada por evidência**: coordenada, sentido viário, morfologia ou dimensão atestada por base oficial municipal (`dados.json` / Fortaleza em Mapas / SEINF / AMC), Marinha do Brasil, IPHAN/Secultfor ou OpenStreetMap.
2. **Estimada por referências**: dimensão transversal ou distribuição espacial inferida a partir de projetos executivos, ortofotos e registros fotográficos da orla.
3. **Aproximação artística**: adaptação controlada e documentada em prol da legibilidade em tempo real, jogabilidade de corrida ou orçamento WebGL, sem falsificar a posição geográfica.
4. **Não verificada**: informação sem comprovação documental suficiente (nenhuma invenção é apresentada como dado geográfico real).

---

## 2. Matriz Completa de Validação Geográfica e Urbana

| Elemento Urbano / Geográfico | Coordenada / Valor Real | Posição no Circuito (`s` / Offset) | Classificação | Evidência / Fonte | Notas de Adaptação Virtual |
|---|---|---|---|---|---|
| **Eixo viário Av. Beira-Mar (Aterrinho → Jardim Japonês)** | `[-3.72320, -38.50617]` → `[-3.72498, -38.49071]` (`~1.901,7 m` na spline) | `s = 0,0 .. 1.901,7 m` | **Confirmada por evidência** | `public/data/dados.json` (`seg[29]`, `seg[35]`, `seg[37]`, início de `seg[38]`) | Filtragem monotônica longitudinal eliminou recuo espúrio de `20,2 m` na junção `seg[29] → seg[35]` em Av. Des. Moreira. |
| **Posição da Ciclovia Bidirecional na Seção Transversal** | Lado Norte / Mar, contígua ao calçadão (`~2,6–3,0 m` de largura) | `lane = -4,95 .. -2,05 m` (`2,90 m`), meio-fio em `-1,90 m` | **Confirmada por evidência** | SEINF (Projeto Nova Beira-Mar) e AMC | Corrigida a inversão anterior que posicionava a ciclovia no lado sul junto aos edifícios. |
| **Calçadão da Nova Beira-Mar & Pista de Cooper** | Esplanada ampla em piso intertravado + faixa de corrida dedicada (`~12–22 m`) | `promenadeWidth = 13,2 .. 21,6 m` | **Confirmada por evidência** | SEINF / Prefeitura de Fortaleza | Alargamento suave até `21,6 m` em `s = 1470..1725 m` para abrigar a esplanada pavimentada da Nova Feirinha. |
| **Engorda da Praia (Rui Barbosa → Des. Moreira)** | Aterro hidráulico de `~70–80 m` de areia seca | `beachWidth = 50 .. 78 m` (Setores 1 e 2), reduzindo para `33–44 m` a leste do Náutico | **Confirmada por evidência** | SEINF (Obras de engorda 2019–2021) | Curva senoidal suave reproduzindo o arco real de sedimentação entre os dois espigões. |
| **Ponte dos Ingleses (Ponte Metálica, 1921)** | `-3.71848, -38.51696` (`1,31 km` a oeste da largada) | Externa a oeste (`latOff = -1.248 m`) | **Confirmada por evidência** | Secultfor / IPHAN | Mantida em sua coordenada métrica real no horizonte oeste sob o pôr do sol (nunca comprimida dentro do Meireles). |
| **Estátua de Iracema Guardiã (Zenon Barreto, 1996)** | `-3.72304, -38.50639` | `s = 58 m`, `latOff = -10,6 m` (calçadão do Aterrinho) | **Confirmada por evidência** | Inventário patrimonial de Fortaleza / OSM | Escultura voltada para o Atlântico (`+X` local = `-right`) junto à raiz do Espigão da Rui Barbosa. |
| **Espigão da Av. Rui Barbosa (Píer Ideal)** | `-3.72320, -38.50617`, extensão oficial `~270 m` | `s = 82 m`, `210 m` mar adentro | **Confirmada por evidência** (posição) / **Aproximação artística** (escala `0,78×`) | Editais de concessão SEINF / Prefeitura de Fortaleza | Ampliado de `42 m` para `210 m`, atravessando toda a areia e avançando francamente no oceano com mirante circular. |
| **Espigão da Av. Desembargador Moreira (Píer Náutico)** | `-3.72573, -38.49415`, extensão oficial `~245 m` | `s = 1.497,9 m`, `195 m` mar adentro | **Confirmada por evidência** (posição) / **Aproximação artística** (escala `0,80×`) | Editais SEINF / Prefeitura de Fortaleza | Ampliado de `56 m` para `195 m` mar adentro com enrocamento granítico em `InstancedMesh`. |
| **Clube Náutico Atlético Cearense** | `-3.72610, -38.49460` | `s = 1.469,6 m`, `latOff = +22,8 m` (quadra sul) | **Confirmada por evidência** | Cartografia municipal / registros históricos | Representado como volume horizontal alvinegro/azul-marinho com colunata voltada para a avenida e quadra esportiva. |
| **Seara Praia Hotel & Hotel Mareiro** | `-3.72610, -38.49310` e `-3.72504, -38.49929` | `s = 1.612,5 m` e `s = 874,8 m` (lado sul) | **Confirmada por evidência** | Estações Bicicletar (`dados.json`) e base cartográfica | Destacados com tipologia hoteleira de porte-cochère e piscina elevada no terraço. |
| **Nova Feirinha da Beira-Mar (Marina Nottingham, 2022)** | `-3.72585, -38.49320` | `s = 1.593 .. 1.668 m`, `latOff = -15,2 m` | **Confirmada por evidência** | SEINF / ArchDaily | 4 módulos de membranas tensionadas brancas assentados 100% sobre a esplanada pavimentada e voltados para a ciclovia. |
| **Condomínio Landscape Beira-Mar** | `-3.72660, -38.49120` | `s = 1.773 m`, `latOff = +25,5 m` (lado sul) | **Confirmada por evidência** (posição) / **Estimada por referências** (volumetria) | Cartografia urbana / referências arquitetônicas | Conjunto contemporâneo de duas torres esbeltas envidraçadas sobre pódio panorâmico na reta final. |
| **Jardim Japonês Jusaku Fujita (2011)** | `-3.72540, -38.49090` | `s = 1.833 m`, `latOff = -13,6 m` | **Confirmada por evidência** | Prefeitura de Fortaleza / Mapcarta | Corrigido o deslocamento anterior; inclui portal *Torii*, ponte arqueada *Soribashi*, espelho d'água e lanternas *Tōrō*. |
| **Novo Farol do Mucuripe (2017)** | `-3.72612, -38.47200`, altura real `71,1 m` | Horizonte leste (`x = +3.795 m` da largada) | **Confirmada por evidência** | Marinha do Brasil | Torre cilíndrica branca em concreto armado sobre o Morro Santa Terezinha visível ao fundo da enseada. |
| **Ruas Transversais (Rui Barbosa, João Cordeiro, Ildefonso Albano, Osvaldo Cruz, Des. Moreira, Júlio Ibiapina)** | Interseções reais com a Av. Beira-Mar | `s = 58 m, 398 m, 804 m, 1112 m, 1498 m, 1775 m` | **Confirmada por evidência** | `dados.json` (`seg[84]`, `seg[90]`, `seg[180]`, `seg[286]`) | Embocaduras viárias abertas no skyline sul com travessias elevadas vermelhas/brancas padrão AMC. |
| **Quadras de Beach Tennis / Vôlei de Praia e Jangadas** | Distribuídas ao longo do Aterro do Meireles e enseada | `s = 430..1290 m` (areia) e `s = 185..1790 m` (mar) | **Estimada por referências** | Fotografias e uso cotidiano da Nova Beira-Mar | Posicionadas nas faixas reais de lazer esportivo e navegação costeira artesanal. |
| **Variação Topográfica Longitudinal da Av. Beira-Mar** | Cota quase plana ao nível do mar (`~2,5–4,0 m` acima do NMM) | Pista plana (`y = 0,02 m`), Morro Santa Terezinha elevado a leste (`+33 m`) | **Confirmada por evidência** / **Aproximação artística** | Cartografia costeira de Fortaleza | Leve inclinação perspectiva (`+2,1 m` a `-640 m` mar adentro) aplicada apenas ao plano oceânico distante para preservar a leitura do mar a partir da altura do ciclista (`1,56–2,75 m`). |
