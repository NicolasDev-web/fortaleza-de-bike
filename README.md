# Fortaleza de Bike

**[Ver online →](https://fortaleza-de-bike.vercel.app)**

**Um mapa interativo da malha cicloviária de Fortaleza e uma corrida 3D pela Orla Beira-Mar.**

Explore como ciclovias, ciclofaixas e ciclorrotas conectam os bairros, onde o percurso se interrompe e como a rede se aproxima das estações do Bicicletar. A experiência combina uma narrativa guiada pelo mapa com um circuito em primeira e terceira pessoa inspirado no traçado da orla.

## O que você encontra

- **Mapa interativo.** Navegue pelos capítulos, filtre os tipos de infraestrutura e explore trechos, bairros, rotas de lazer e estações do Bicicletar. Nove ciclistas ilustram a rede e começam a pedalar ao abrir a página. A animação pode ser pausada e respeita a preferência do sistema por movimento reduzido.
- **Corrida 3D na Beira-Mar.** Dispute um circuito de cerca de 1,9 km, do Aterrinho da Praia de Iracema à região do Jardim Japonês. Escolha entre Fortaleza, Ceará e Ferroviário, corra em pelotão e alterne entre três câmeras e três horários do dia.

## Como rodar localmente

Use **Node.js 22 ou superior** e npm.

```bash
git clone https://github.com/NicolasDev-web/fortaleza-de-bike.git
cd fortaleza-de-bike
npm ci
npm run dev
```

Abra o endereço exibido pelo Vite no terminal. Na página, use **Corrida 3D** para entrar na prova. O modo corrida requer WebGL. O mapa Leaflet mantém os ciclistas em representação 2D quando WebGL está indisponível. A base geográfica acompanha o repositório, e os mapas de fundo são carregados pela internet.

### Controles da corrida

| Ação | Teclado |
| --- | --- |
| Pedalar | `W` ou `↑` |
| Frear | `S` ou `↓` |
| Desviar | `A` e `D` ou `←` e `→` |
| Ativar o turbo | `Shift` ou `Espaço` |
| Alternar a câmera | `C` |
| Alternar o horário | `L` |
| Voltar ao mapa | `Esc` |

Em telas sensíveis ao toque, o jogo oferece controles na interface.

## Desenvolvimento

O projeto usa **JavaScript com módulos ES**, **Vite** para desenvolvimento e build, **Leaflet** para o mapa e **Three.js** para a renderização 3D. Os modelos de cenário são distribuídos em GLB.

| Caminho | Conteúdo |
| --- | --- |
| [src/map/](src/map/) e [src/transitions/](src/transitions/) | Mapa, narrativa por capítulos e transições |
| [src/data/](src/data/) | Carregamento e processamento da malha cicloviária |
| [src/race/](src/race/) | Traçado da Beira-Mar, cenário, física, colisões e interface da corrida |
| [src/three/](src/three/) | Ciclistas, bicicletas, materiais e iluminação 3D |
| [public/data/dados.json](public/data/dados.json) | Base georreferenciada consumida pela aplicação |
| [public/assets/](public/assets/) e [tools/blender/](tools/blender/) | Modelos, escudos e ferramentas de produção dos ativos 3D |

### Build e testes

```bash
npm run build
npm run preview
```

O build gera os arquivos para publicação estática em `dist/`. O comando `preview` serve essa versão localmente.

Para executar os testes de regressão da geometria do terreno da corrida, use o runner nativo do Node.js.

```bash
node --test src/race/corridorTerrain.test.js
```

### Documentação 3D

- [Especificação do percurso](docs/3d/ROUTE_SPEC.md)
- [Direção artística](docs/3d/DIRECAO_ARTISTICA.md)
- [Inventário de ativos](docs/3d/ASSET_INVENTORY.md)

## Dados e créditos

- **Infraestrutura cicloviária, rotas de lazer e estações.** Camadas da SCSP e da AMC consultadas no portal da Prefeitura. [Fortaleza em Mapas](https://mapas.fortaleza.ce.gov.br/)
- **Limites de bairros.** IPLANFOR, com ano de referência de 2019. As fontes por camada estão registradas nos metadados da base. [Metadados](public/data/dados.json)
- **Mapas de fundo.** Esri, HERE, Garmin e colaboradores do OpenStreetMap, conforme as atribuições exibidas no mapa. [OpenStreetMap](https://www.openstreetmap.org/copyright)

As extensões são calculadas pelo traçado no mapa. O projeto usa critérios geométricos para identificar conexões e lacunas que podem ser investigadas em campo.

Os ciclistas e uniformes são ilustrações educativas em homenagem aos clubes locais. O projeto é independente, e as animações representam trajetos ilustrativos.

## Como contribuir

Abra uma issue para relatar problemas ou sugerir melhorias. Para questões de cartografia, inclua o trecho, o bairro e a fonte. Para bugs na corrida, informe o navegador e o que aconteceu. Antes de abrir um pull request, rode o build e, se a mudança afetar o terreno, execute o teste de geometria.
