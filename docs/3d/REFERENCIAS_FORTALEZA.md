# Referências Arquitetônicas, Urbanísticas e Históricas — Orla de Fortaleza

Este documento registra as fontes e parâmetros reais que orientam a modelagem 3D e o posicionamento geográfico do corredor da **Orla Beira-Mar** (Aterrinho da Praia de Iracema → Meireles / Volta da Jurema → Enseada do Mucuripe), diferenciando explicitamente a configuração histórica da configuração urbana atual (**Projeto Nova Beira-Mar**).

---

## 1. Projeto Nova Beira-Mar (Prefeitura de Fortaleza / SEINF)

- **Referência institucional:** Prefeitura Municipal de Fortaleza — Secretaria Municipal da Infraestrutura (**SEINF**), projeto de requalificação da Avenida Beira-Mar (concluído em etapas entre 2019 e 2023).
- **Diferenciação histórica vs. configuração atual:**
  - *Configuração histórica (pré-2019):* faixa de areia estreita no Meireles, barracas heterogêneas e quiosques octogonais/rústicos com cobertura de palha ou amianto, calçadão fragmentado e fiação aérea em vários trechos.
  - *Configuração atual (Nova Beira-Mar):* engorda da faixa de areia entre o Espigão da Rui Barbosa e o Espigão da Desembargador Moreira; calçadão amplo em piso intertravado/concreto; ciclovia bidirecional e pista de cooper contínuas; iluminação pública com postes curvos metálicos sem fiação aérea; mobiliário padronizado (bancos em concreto e madeira, academias ao ar livre) e **quiosques padronizados**.
- **Diretrizes para os assets 3D:**
  - `quiosque_orla.glb`: volume retangular contemporâneo em concreto aparente (`~4,8 × 3,2 × 3,1 m`), cobertura em laje fina em balanço + pergolado metálico escuro com brises em madeira tropical, balcão de atendimento iluminado, placa de cardápio, 2 conjuntos de mesas com cadeiras e guarda-sóis quadrados bege/off-white, lixeira dupla e canteiro baixo integrado.
  - `mobiliario_urbano.glb`: postes curvos contemporâneos (`Prop_PosteOrla`), bancos concreto/madeira (`Prop_BancoOrla`), aparelho duplo de academia ao ar livre (`Prop_Academia`) e blocos de granito escuro dos espigões (`Prop_RochaEspigao`).

---

## 2. Nova Feirinha da Beira-Mar (Marina Nottingham / SEINF — ArchDaily)

- **Referência arquitetônica:** *Feirinha Beira-Mar*, projetada pela arquiteta **Marina Nottingham** (SEINF / Prefeitura de Fortaleza), inaugurada em 2022 e destacada no **ArchDaily** (inclusive indicada ao prêmio *Building of the Year*).
- **Características reais verificadas:**
  - Implantação linear ao longo do calçadão nas imediações do Espigão da Av. Desembargador Moreira / Náutico, ocupando mais de 8.000 m² com centenas de boxes padronizados para artesãos.
  - **Partido arquitetônico:** cobertura leve em **membranas tensionadas brancas com geometria inspirada nas velas das jangadas cearenses**, sustentadas por mastros metálicos inclinados/verticais e tirantes em aço, permitindo ventilação cruzada da brisa marítima e sombreamento amplo.
- **Tradução no asset `feirinha_pavilhao.glb`:** módulo replicável com pares de velas tensionadas brancas duplamente curvadas, mastros e tirantes metálicos escuros, piso técnico cinza e fileira de boxes de artesanato estruturados com iluminação interna quente.

---

## 3. Estátuas de Iracema (IPHAN / Secult / Prefeitura de Fortaleza)

A orla de Fortaleza possui dois monumentos distintos dedicados à personagem de José de Alencar que não devem ser confundidos:

1. **Iracema Guardiã (`estatua_iracema.glb`) — Zenon Barreto (1996)**
   - **Localização:** Aterrinho da Praia de Iracema, próximo ao Espigão da Av. Rui Barbosa (`-3.72304, -38.50639`).
   - **Autoria e contexto:** Esculpida pelo artista cearense **Zenon Barreto** (concebida nos anos 1960 e inaugurada em 1996 pelos 25 anos do bairro Praia de Iracema), em fibra de vidro e estrutura metálica com acabamento escuro patinado/bronzeado.
   - **Morfologia:** Figura feminina esguia, atlética e vigilante em pé (~3,7 m de escultura sobre pedestal escalonado de ~2,1 m), olhar voltado para o mar, longos cabelos esvoaçantes projetados para trás pelo vento leste e dois braços estendidos segurando um grande arco vertical teso à frente.

2. **Iracema do Mucuripe (`Prop_EstatuaMucuripe` em `mobiliario_urbano.glb`) — Corbiniano Lins (1965)**
   - **Localização:** Enseada do Mucuripe, próximo à foz do Riacho Maceió (`-3.72140, -38.48420`).
   - **Autoria e contexto:** Obra de **José Corbiniano Lins**, inaugurada em 24 de junho de 1965 no centenário do romance *Iracema*, em concreto/gesso sobre base de pedra.
   - **Morfologia:** Composição escultural histórica retratando Iracema, o guerreiro Martim, o filho Moacir (em cesto/samburá) e o cão Jati junto à jangada na enseada do Mucuripe.

---

## 4. Novo Farol do Mucuripe (Marinha do Brasil, 2017)

- **Referência oficial:** **Novo Farol do Mucuripe**, operado pela **Marinha do Brasil**, inaugurado em **18 de setembro de 2017** na Ponta do Mucuripe / Av. Vicente de Castro (`-3.72612, -38.47200`) em parceria com o Grupo J. Macêdo.
- **Dados reais:**
  - **Altura total:** **71,1 metros** em concreto armado — catalogado na inauguração como o maior farol tradicional das Américas.
  - **Arquitetura:** Torre cilíndrica esbelta **branca** (sem faixas vermelhas!), com anéis estruturais sutis, frestas verticais de ventilação/iluminação ao longo do fuste, edificação técnica de apoio na base, galeria superior circular com guarda-corpo metálico e cúpula envidraçada abrigando a lanterna Fresnel no topo.
  - **Diferenciação histórica:** Substituiu o antigo farol de 1958 (~22 m) e não tem relação com o farol antigo do século XIX (1846) ou com o modelo fictício listrado vermelho-e-branco de 28,2 m presente no arquivo anterior.

---

## 5. Mercado dos Peixes do Mucuripe (2016)

- **Referência arquitetônica:** Requalificação do **Mercado dos Peixes do Mucuripe** (inaugurada em março de 2016), assinada pelos arquitetos **Fausto Nilo, Ricardo Muratori e Esdras Santos**, indicada ao Prêmio Oscar Niemeyer de Arquitetura Latino-Americana.
- **Características reais:**
  - Complexo de ~2.000 m² à beira da Enseada do Mucuripe (`-3.72160, -38.47984`), composto por 45 boxes padronizados de pescados, 4 boxes de preparo/fritura e área frontal de deck e mesas voltada para o pôr do sol.
  - **Elemento emblemático:** grande **cobertura metálica/concreto escultural em balanço**, esbelta e vazada para ventilação natural e proteção solar, remetendo às ondas e velas de jangadas.
- **Tradução no asset `mercado_peixes.glb`:** módulo arquitetônico com laje/deck de passeio, pilares inclinados/esbeltos, coberturas em balanço pronunciado, sequência de boxes numerados com balcões em aço inox iluminados e área frontal de mesas.

---

## 6. Ponte dos Ingleses (Ponte Metálica, 1921) — Contexto Geográfico

- **Localização real:** Praia de Iracema (`-3.71848, -38.51696`), **1.307 metros a oeste** da Av. Rui Barbosa (`-3.72320, -38.50617`), onde se inicia o traçado da Av. Beira-Mar em `public/data/dados.json`.
- **Diferenciação arquitetônica:** Antigo píer portuário iniciado em 1921 (tombado em 1989 e requalificado nos anos 1990 por Fausto Nilo e Delberg Ponce de Leon), estruturalmente distinto dos **espigões de enrocamento de pedra** da Rui Barbosa e da Desembargador Moreira.
- **Implicação no mapa:** Não deve ser comprimida artificialmente sobre o Meireles (`s = 200 m`); no `MANIFESTO_GEOGRAFICO.json` é classificada em sua coordenada real como referência externa a oeste do ponto de largada.

---

## 7. Paisagem Urbana do Meireles, Volta da Jurema e Jangadas Tradicionais

- **Edifícios da Orla (`edificio_orla_luxo.glb`, `edificio_orla_var2.glb`, `hotel_beira_mar.glb`):** Torres verticais residenciais e hoteleiras típicas do Meireles e da Volta da Jurema (34 m a 44 m no recorte em escala de jogo), marcadas por pilotis/embasamento com guarita e gradil, varandas profundas com guarda-corpo de vidro e alumínio para contemplação do Atlântico, revestimento cerâmico/porcelanato claro (bege-areia, branco-off, cinza-mineral), brises amadeirados contra a insolação leste/oeste e ocupação noturna realista (~30–40% de janelas acesas).
- **Jangada Cearense (`jangada_cearense.glb`):** Embarcação artesanal do Mucuripe composta por **6 toras roliças de piúba** amarradas com travessas e tornos, banco de vela, carlinga, mastro inclinado, retranca, cabos de sustentação, **vela latina triangular curva** (nó `Sail` separável para tintura em Three.js), espadela (leme), samburá (cesto de pesca) e pedra *tauassu* (âncora).
- **Coqueiro Cearense (`coqueiro_fortaleza.glb`):** *Cocos nucifera* costeiro modelado organicamente com tronco encurvado anelado, raiz alargada, bainha fibrosa, 3 folhas secas inferiores pendentes, ~13 palmas verdes irregulares arqueadas pelo vento alísio e cachos de coco verde/seco.
