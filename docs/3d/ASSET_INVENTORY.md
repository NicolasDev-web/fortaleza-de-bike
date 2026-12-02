# Inventário de Modelos e Ativos 3D (`ASSET_INVENTORY`)

**Pipeline de origem:** Blender `4.3.2` (`tools/blender/bake_textures.py` + `tools/blender/build_assets.py` + `tools/blender/gltf_bridge.py`)  
**Diretório de fontes editáveis:** `assets/3d/source/**.blend` e `assets/3d/textures/*.png`  
**Diretório de runtime WebGL:** `public/assets/models/*.glb`  
**Validação geométrica (`docs/3d/INVENTARIO_ASSETS.json`):** `12 / 12` aprovados (`ground_offset_z = 0.000`, `meshes_without_uv = 0`)

---

## 1. Catálogo de Modelos `.glb` Carregados

| Ativo (`.glb`) | Categoria | Dimensões `[X × Y × Z]` (m) | Triângulos | Materiais | Modo de Renderização em Three.js | Orientação & Uso na Cena |
|---|---|---|---:|---:|---|---|
| `coqueiro_fortaleza.glb` | Vegetação | `5,98 × 5,55 × 8,13` | 2.276 | 5 | **`InstancedMesh` global** (`5` draw calls p/ ~145 árvores) | Coqueiro orgânico inclinado pelos alísios na borda do calçadão e jardins sul. |
| `edificio_orla_luxo.glb` | Arquitetura | `16,40 × 15,35 × 44,14` | 5.844 | 9 | **`InstancedMesh` por paleta solar** (`4` variantes claras) | Torre residencial tipo A do Meireles; frente (`+Y` Blender → `-Z` glTF) orientada com `yaw - π/2` para o mar. |
| `edificio_orla_var2.glb` | Arquitetura | `15,80 × 14,60 × 37,96` | 4.436 | 9 | **`InstancedMesh` por paleta solar** (`4` variantes claras) | Torre residencial escalonada em L com terraço ajardinado. |
| `hotel_beira_mar.glb` | Arquitetura | `18,40 × 17,10 × 33,85` | 5.000 | 10 | **`InstancedMesh` dedicado** | Hotéis da orla (*Mareiro*, *Seara* e faixa hoteleira) com porte-cochère e piscina no rooftop. |
| `quiosque_orla.glb` | Mobiliário SEINF | `7,20 × 6,20 × 3,08` | 2.976 | 8 | Chunks espaciais (`6` unidades) | Quiosque padronizado da Nova Beira-Mar; orientado com **`yaw + π/2`** voltado para o calçadão e ciclovia. |
| `feirinha_pavilhao.glb` | Marco Urbano | `18,20 × 11,40 × 7,35` | 3.336 | 6 | Chunks espaciais (`4` módulos) | Pavilhão de velas brancas tensionadas da Nova Feirinha; orientado com **`yaw + π/2`** sobre a esplanada pavimentada. |
| `estatua_iracema.glb` | Monumento | `5,50 × 5,50 × 6,11` | 2.036 | 4 | Instância única (Setor 1) | *Iracema Guardiã* (Zenon Barreto) no Aterrinho, arco em `+X` apontado para o oceano. |
| `farol_mucuripe.glb` | Monumento | `10,40 × 10,40 × 71,10` | 1.524 | 6 | Instância única (Horizonte Leste) | *Novo Farol do Mucuripe* branco (`71,1 m`) sobre o Morro Santa Terezinha. |
| `jangada_cearense.glb` | Marítimo | `7,19 × 1,56 × 6,26` | 1.510 | 5 | `8` instâncias animadas com tintura em `Sail` | Jangadas artesanais de 6 toras de piúba navegando no mar esmeralda e repousando na areia. |
| `veiculo_urbano.glb` | Tráfego | `4,72 × 1,98 × 1,78` (máx.) | 5.936 | 7 | `10` veículos animados com pivôs `Wheel_*` | Sub-nós hierárquicos `Vehicle_Sedan`, `Vehicle_Hatch`, `Vehicle_SUV` e `Vehicle_Moto` nas faixas sul. |
| `mobiliario_urbano.glb` | Kit Urbano | `3,96 × 2,00 × 8,30` | 1.546 | 9 | **`InstancedMesh`** (`Prop_PosteOrla`, `Prop_BancoOrla`, `Prop_RochaEspigao`) + `Prop_Academia` | Postes curvos sem fiação aérea, bancos, rochas dos espigões e academias ao ar livre. |
| `mercado_peixes.glb` | Reserva / Catálogo | `24,00 × 13,98 × 6,70` | 4.360 | 8 | Mantido validado no catálogo | Fora do recorte encurtado de `1,90 km` (pertence ao setor Mucuripe a `3,28 km`). |

---

## 2. Conjuntos Procedurais Complementares em Three.js (`fortalezaLandmarks.js` & `corridorWorld.js`)

| Conjunto | Localização | Técnica | Papel na Identidade de Fortaleza |
|---|---|---|---|
| **Espigões Rui Barbosa (`210 m`) & Náutico (`195 m`)** | `s = 82 m` e `s = 1.498 m` | Malhas paramétricas + `Prop_RochaEspigao` em `InstancedMesh` | Molhes reais avançando sobre o mar com passarela, iluminação e rotunda do pôr do sol. |
| **Clube Náutico Atlético Cearense** | `s = 1.470 m` (sul) | Grupo arquitetônico dedicado (`+X` frontal) | Colunata neoclássica branca, friso azul-marinho e quadra esportiva frente ao Espigão. |
| **Torres Gêmeas Landscape Beira-Mar** | `s = 1.773 m` (sul) | Grupo arquitetônico contemporâneo (`+X` frontal) | Duas torres esbeltas envidraçadas (`54 m` e `49,5 m`) com lajes brancas horizontais e pódio panorâmico. |
| **Jardim Japonês Jusaku Fujita** | `s = 1.833 m` (calçadão) | Grupo paisagístico dedicado | Portal *Torii* vermelho, ponte arqueada *Soribashi* sobre espelho d'água e lanternas *Tōrō*. |
| **Quadras de Beach Tennis / Vôlei & Guarda-Sóis** | `s = 430 .. 1.290 m` (aterro) | Geometrias compartilhadas leves | Retratam a ocupação esportiva diária da faixa de areia da Nova Beira-Mar. |
| **Skyline Urbano de 2ª Fileira (`LOD2`)** | `+54 .. +64 m` (sul) | `1` único `InstancedMesh` (`< 400` tris totais) | Fecha os vãos visuais das ruas transversais com profundidade de bairro real sem custo de GPU. |
