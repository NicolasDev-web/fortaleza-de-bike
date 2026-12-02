# Especificação Técnica do Trajeto — Grande Prêmio Orla Beira-Mar (`ROUTE_SPEC`)

**Identificador do circuito:** `beira-mar`  
**Recorte geográfico:** Aterrinho da Praia de Iracema (`Av. Rui Barbosa`) → Aterro do Meireles → Espigão do Náutico (`Av. Des. Moreira`) → Nova Feirinha → Landscape & Jardim Japonês Jusaku Fujita  
**Extensão total da spline (`CatmullRomCurve3` centrípeta):** `1.901,7 m` (`1,90 km`)  
**Distância efetiva de prova (largada `s = 35 m` → pórtico final `s = 1.891,7 m`):** `1.856,7 m`  
**Duração média estimada:** `~68 a 82 segundos` (vitrine ágil focada nos cartões-postais de Fortaleza)

---

## 1. Cadeia Georreferenciada e Saneamento Topológico

O traçado é derivado diretamente das polilinhas oficiais de `public/data/dados.json` (`seg[29] → seg[35] → seg[37]` + extensão vetorial sobre os primeiros `~120 m` de `seg[38]` para posicionar a linha de chegada imediatamente após o **Jardim Japonês**).

### 1.1 Correção do Zigue-Zague Cartográfico na Av. Desembargador Moreira
Na base bruta, `seg[29]` terminava em `(-3.72573, -38.49415)` e `seg[35]` iniciava `20,2 m` ao sul em `(-3.72591, -38.49412)` antes de retornar a `(-3.72573, -38.49415)`. A função `buildCleanMonotonicChain()` em `src/race/routeBuilder.js` impõe progressão monotônica oeste → leste (`lng` estritamente crescente com passo mínimo de `14 m`), produzindo uma curva centrípeta contínua sem oscilações parasitas.

---

## 2. Seção Transversal Métrica da Nova Beira-Mar

Para um observador avançando no sentido **Oeste → Leste** (`tangent`), o vetor `right = tangent × up` aponta para o **Sul (Edifícios)** e `-right` aponta para o **Norte (Oceano Atlântico)**:

| Faixa Funcional | Intervalo Lateral (`m` a partir do eixo) | Cota `Y` (`m`) | Descrição Física e Visual |
|---|---|---|---|
| **Oceano Atlântico** | `-640,0 .. -(5,4 + P + B)` | `+2,10 → -0,18` | Água verde-esmeralda com mapa normal/especular solar e jangadas animadas. |
| **Arrebentação & Areia Molhada** | `-(5,4 + P + B) - 1,6 .. +7,5` | `-0,15 .. -0,03` | Duas faixas de espuma branca pulsante + areia úmida reflexiva. |
| **Faixa de Areia Seca (`B`)** | `-(5,4 + P + B) + 7,0 .. -(5,4 + P)` | `-0,03 .. +0,05` | Engorda dourada-clara (`50–78 m` no Meireles; `33–44 m` após o Náutico) com quadras de areia e guarda-sóis. |
| **Mureta Costeira + Calçadão (`P`)** | `-(5,4 + P) .. -5,40` | `+0,09 .. +0,16` | Passeio intertravado claro (`13,2–21,6 m`), quiosques SEINF, Nova Feirinha, pista de cooper terracota e piso tátil amarelo. |
| **Ciclovia Bidirecional (Lado Mar)** | **`-4,95 .. -2,05`** (`2,90 m`) | `+0,02` | Pintura verde-esmeralda oficial, eixo tracejado amarelo, bordas brancas e pictograma de bicicleta. |
| **Meio-Fio + Tachões Refletores** | `-2,02 .. -1,78` | `+0,12 .. +0,135` | Segregação física contínua entre ciclistas e automóveis. |
| **Faixas Motorizadas Av. Beira-Mar** | `-1,75 .. +5,20` (`6,95 m`) | `+0,02` | Duas faixas asfálticas PBR (`+0,12 m` sentido leste e `+3,35 m` sentido oeste) + travessias elevadas AMC. |
| **Calçada Sul + Skyline Meireles** | `+5,40 .. +135,0` | `+0,02 .. +0,09` | Passeio sul, embocaduras de 6 ruas transversais, hotéis, Clube Náutico, Landscape e 2ª fileira urbana. |

---

## 3. Narrativa Visual em 4 Setores Distintos

1. **Setor 01 — Aterrinho da Praia de Iracema & Espigão Rui Barbosa (`s = 0 .. 320 m`)**
   - Topônimo no HUD: `Praia de Iracema`.
   - Marcos: Pórtico de largada (`s = 42 m`), **Estátua de Iracema Guardiã** (`s = 58 m`), **Espigão da Av. Rui Barbosa** avançando `210 m` mar adentro (`s = 82 m`), cruzamento da Av. Rui Barbosa e silhueta ocidental da **Ponte dos Ingleses** na contraluz do pôr do sol.
2. **Setor 02 — Nova Beira-Mar & Engorda do Meireles (`s = 320 .. 1.380 m`)**
   - Abertura panorâmica da grande curva côncava da enseada do Meireles com até **`78 m` de areia dourada**, 5 quadras de vôlei/beach tennis, quiosques SEINF voltados para o calçadão, academias ao ar livre, estações *Bicicletar*, *Hotel Mareiro* e travessia elevada em `s = 1.120..1.230 m`.
3. **Setor 03 — Píer Náutico & Nova Feirinha da Beira-Mar (`s = 1.380 .. 1.695 m`)**
   - Ponto de inflexão urbana: **Clube Náutico Atlético Cearense** à direita (`s = 1.470 m`), **Espigão da Av. Desembargador Moreira** avançando `195 m` sobre o mar à esquerda (`s = 1.498 m`), *Seara Praia Hotel* e alargamento do calçadão para `21,6 m` recebendo os 4 pavilhões de velas brancas tensionadas da **Nova Feirinha** (`s = 1.593..1.668 m`).
4. **Setor 04 — Reta Final: Landscape & Jardim Japonês Jusaku Fujita (`s = 1.695 .. 1.901,7 m`)**
   - Sprint decisivo (`últimos 235 m`) emoldurado pelas torres gêmeas envidraçadas **Landscape Beira-Mar** à direita (`s = 1.773 m`), transição de rochas na linha d'água, **Jardim Japonês Jusaku Fujita** à esquerda (`s = 1.833 m`) e Pórtico de Chegada (`s = 1.891,7 m`) com vista franca para o **Novo Farol do Mucuripe** no horizonte leste.
