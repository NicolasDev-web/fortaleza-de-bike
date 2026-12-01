# Direção Artística — Corredor 3D Orla Beira-Mar de Fortaleza

## 1. Visão Visual e Atmosfera

A cena retrata o **entardecer costeiro fortalezense ("golden-to-blue hour")**: sol baixo poente aquecendo o concreto aparente, as fachadas claras do Meireles e as velas das jangadas com tons dourado-âmbar, contrastando com o azul-turquesa profundo do Atlântico e a iluminação arquitetural quente (2700K–3200K) dos quiosques da Nova Beira-Mar, boxes da Feirinha, Mercado dos Peixes e janelas selecionadas das torres residenciais.

---

## 2. Paleta de Materiais e Texturas PBR (`assets/3d/textures/`)

Todos os materiais estruturais abandonam cores chapadas e adotam fluxos **Metallic-Roughness PBR** compatíveis com glTF 2.0 (`BaseColor`, `ORM [R=AO, G=Roughness, B=Metallic]`, `NormalMap`) em resolução **512×512 PNG**:

| Conjunto PBR | Uso Principal | Cor Base / Acabamento | Roughness Média | Metallic |
|---|---|---|---:|---:|
| `concreto_aparente` | Quiosques, espigões, pedestais, pilares, Farol | Cinza mineral cálido / branco arquitetônico com marcas de fôrma e leve desgaste salino | `0.78–0.88` | `0.00` |
| `fachada_meireles` | Torres Tipo A, Tipo B e Hotel Beira-Mar | Porcelanato/cerâmica claro areia-marfim com rejunte sutil | `0.52–0.65` | `0.00` |
| `madeira_brise` | Brises de torres, pergolados de quiosques, bancos | Madeira tropical cumaru/ipê acetinada com veios longitudinais | `0.58–0.72` | `0.00` |
| `madeira_piuba` | Toras, banco, mastro e espadela da jangada | Madeira rústica fibrosa acinzentada pela maresia | `0.82–0.92` | `0.00` |
| `patina_iracema` | Iracema Guardiã (1996) e acentos esculturais | Fibra/bronze escurecido com oxidação verde-cobre sutil nas reentrâncias | `0.42–0.56` | `0.35–0.55` |
| `rocha_granito` | Enrocamento dos espigões e bases rochosas | Granito cinza-escuro multifacetado com veios minerais | `0.86–0.95` | `0.00` |
| `coqueiro_casca` | Tronco anelado e bainha fibrosa do coqueiro | Marrom-acinzentado com anéis horizontais marcados e fissuras | `0.88–0.96` | `0.00` |

### Materiais Complementares (não-texturizados ou procedurais leves)
- **Vidros arquitetônicos e automotivos:** `BaseColor` azul-esverdeado/fumê escuro (`#1a3848` / `#13202b`), `Roughness 0.08–0.16`, `Metallic 0.15–0.25`, transparência controlada (`Alpha` em guarda-corpos e cúpula do farol).
- **Metais urbanos e estruturais:** alumínio escuro anodizado (`#222930`, `Metallic 0.85`, `Roughness 0.30`), aço inox do Mercado dos Peixes (`#c9d2d9`, `Metallic 0.92`, `Roughness 0.22`).
- **Membranas e velas:** tecido tensionado branco da Feirinha (`#f2f5f6`, `Roughness 0.65`, `doubleSided`) e lona `Sail` da jangada (`#f6f3ed`, `Roughness 0.68`, tintável dinamicamente em Three.js).
- **Emissivos seletivos:** iluminação interna residencial distribuída organicamente (~35% dos vãos acesos em tons quentes `#ffd58c` e neutros `#bfe7ff` com força moderada `0.65–0.90`, evitando blocos saturados).

---

## 3. Regras de Silhueta, Proporção e Legibilidade em Velocidade

Como o jogador percorre a orla de bicicleta a **20–45 km/h**, a leitura visual depende de:
1. **Macro-silhueta imediata:** o Farol branco de 71,1 m domina o horizonte leste; as velas tensionadas brancas marcam a Feirinha; a cobertura esbelta em balanço identifica o Mercado dos Peixes; o arco teso + cabelos ao vento distinguem Iracema Guardiã.
2. **Médio-detalhe real (sem geometria desnecessária):** recuos reais de varanda (1,4 m), chanfros (`Bevel`) combinados com `WeightedNormal` para reflexo nítido de quinas sem explodir o orçamento de vértices.
3. **Coerência de escala humana:** veículos ~4,2–4,5 m (e moto ~2,1 m), quiosques ~4,8 × 3,2 × 3,1 m, bancos ~1,8 m, postes ~8,5 m, coqueiros ~8,2 m, torres ~34–44 m.

---

## 4. Convenção de Eixos e Assentamento

- **Blender (`bmesh` / cena):** `+Z` = Cima, `+Y` = Trás, `+X` = Direita.  
- **Exportação (`gltf_bridge.py`):** converte `(bx, by, bz) -> (bx, bz, -by)`, resultando em `+Y` = Cima no Three.js.
- **Piso:** `min_z = 0.000 m` em todos os modelos terrestres (a jangada tem o fundo das toras em `z = 0.000 m` para facilitar posicionamento relativo ao nível da maré no Three.js).
- **Frente dos edifícios e equipamentos:** voltada para **`+Y` no Blender** (`-Z` no Three.js, que `fortalezaLandmarks.js` orienta em direção à avenida/mar via `rotation.y = yaw - Math.PI / 2`).
- **Frente de movimento / proa / orientação de fluxo:** voltada para **`+X` no Blender** (`+X` no Three.js) para `veiculo_urbano`, `estatua_iracema` (arco apontado para o mar) e `jangada_cearense`.
