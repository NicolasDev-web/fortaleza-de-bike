# Fortaleza de Bike

Mapa interativo da malha cicloviária de Fortaleza e corrida 3D em pelotão pelos corredores reais da cidade: mostra onde a rede se conecta, onde ela se interrompe entre bairros e permite correr pela Orla Beira-Mar, Rota Leste e Av. Washington Soares.

## Rodando localmente

```bash
npm install
npm run dev
```

Build de produção:

```bash
npm run build
npm run preview
```

## Estrutura do projeto

- `public/data/dados.json`: base georreferenciada da malha cicloviária, bairros, rotas de lazer e estações Bicicletar.
- `public/assets/escudos/`: escudos vetoriais (SVG) de Fortaleza EC, Ceará SC e Ferroviário AC.
- `src/map/`: mapa Leaflet, narrativa hidratada e ciclistas na malha.
- `src/three/`: modelos 3D realistas dos ciclistas/bicicletas, materiais PBR, iluminação de estúdio e aplicação dos escudos nas camisas e capacetes.
- `src/transitions/`: coreografia de scroll entre seções, trilho de capítulos, interpolação de camadas e transição do modo corrida.
- `src/race/`: construtor dos circuitos reais, mundo urbano procedural em 3D, física de pelotão/vácuo, HUD e pódio.

## Fontes

- Dados: [Fortaleza em Mapas](https://mapas.fortaleza.ce.gov.br/) — SCSP 2026, AMC 2024/2026, IPLANFOR.
- Mapas: Esri, HERE, Garmin, © OpenStreetMap contributors.
- Os ciclistas animados e os uniformes com os escudos dos clubes são ilustração educativa e cultural em homenagem ao esporte local, sem vínculo comercial oficial.
