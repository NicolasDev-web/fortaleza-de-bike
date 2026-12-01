import * as THREE from 'three';
import { CLUBS } from '../config/clubs.js';
import { ROAD_HALF_WIDTH } from './racePhysics.js';
import { buildFortalezaLandmarks, isClearOfTrack } from './fortalezaLandmarks.js';
import { createRaceLife } from './raceLife.js';

function makeCoastalAsphaltPBR() {
  const S = 1024;
  const colC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  colC.width = colC.height = roughC.width = roughC.height = bumpC.width = bumpC.height = S;

  const ctx = colC.getContext('2d');
  const rctx = roughC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  // Asfalto costeiro cinza-escuro realista (não preto absoluto)
  ctx.fillStyle = '#2c3137';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  // Agregado mineral e micro-desgaste
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const v = 32 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
    const rv = 175 + Math.floor(Math.random() * 65);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
    const bv = 105 + Math.floor(Math.random() * 55);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Trilhos sutilmente mais lisos dos pneus
  rctx.fillStyle = 'rgba(135,135,135,0.45)';
  rctx.fillRect(108, 0, 56, S);
  rctx.fillRect(226, 0, 56, S);
  rctx.fillRect(390, 0, 56, S);
  rctx.fillRect(508, 0, 56, S);

  // Linha de bordo esquerda branca + linha tracejada central
  ctx.fillStyle = 'rgba(236, 240, 242, 0.88)';
  ctx.fillRect(24, 0, 16, S);
  ctx.fillStyle = 'rgba(235, 186, 68, 0.90)';
  for (let y = 24; y < S; y += 170) {
    ctx.fillRect(344, y, 16, 94);
  }

  // Ciclovia da Nova Beira-Mar (faixa direita 0.65..0.94)
  ctx.fillStyle = '#127d5c';
  ctx.fillRect(668, 0, 304, S);
  rctx.fillStyle = '#9c9c9c';
  rctx.fillRect(668, 0, 304, S);

  ctx.fillStyle = 'rgba(244, 248, 246, 0.92)';
  ctx.fillRect(664, 0, 14, S);
  ctx.fillRect(964, 0, 12, S);

  // Símbolo de bicicleta e seta direcional
  ctx.strokeStyle = 'rgba(244, 248, 246, 0.85)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(790, 560, 22, 0, Math.PI * 2);
  ctx.arc(854, 560, 22, 0, Math.PI * 2);
  ctx.moveTo(790, 560);
  ctx.lineTo(822, 518);
  ctx.lineTo(854, 560);
  ctx.moveTo(822, 518);
  ctx.lineTo(812, 492);
  ctx.stroke();

  const map = new THREE.CanvasTexture(colC);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap, bumpMap };
}

function makeIntertravadoNovaBeiraMarTextures() {
  // Pavimentação real da Nova Beira-Mar: piso intertravado + faixa tátil de acessibilidade + pista de cooper
  const S = 512;
  const colC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  colC.width = colC.height = bumpC.width = bumpC.height = S;
  const ctx = colC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  // Lado mar (0..180): faixa de cooper em terracota/avermelhada
  ctx.fillStyle = '#7d4437';
  ctx.fillRect(0, 0, 175, S);
  // Piso intertravado cinza-quente (175..512)
  ctx.fillStyle = '#9aa0a3';
  ctx.fillRect(175, 0, S - 175, S);
  // Faixa de piso tátil direcional amarela próxima ao meio-fio da avenida
  ctx.fillStyle = '#d4aa38';
  ctx.fillRect(435, 0, 22, S);

  bctx.fillStyle = '#929292';
  bctx.fillRect(0, 0, S, S);

  // Juntas de bloco intertravado
  const bw = 28;
  const bh = 16;
  for (let row = 0; row < S / bh + 1; row++) {
    const y = row * bh;
    const xOff = (row % 2) * (bw * 0.5);
    for (let x = 175; x < S; x += bw) {
      const shade = 144 + Math.floor(Math.random() * 20);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 1})`;
      ctx.fillRect(x + xOff + 1, y + 1, bw - 2, bh - 2);
      bctx.strokeStyle = '#505050';
      bctx.lineWidth = 2;
      bctx.strokeRect(x + xOff, y, bw, bh);
    }
  }
  // Reaplica a faixa tátil por cima das juntas
  ctx.fillStyle = '#d4aa38';
  ctx.fillRect(435, 0, 22, S);

  const map = new THREE.CanvasTexture(colC);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

function makeBeachSandTextures() {
  const S = 512;
  const colC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  colC.width = colC.height = bumpC.width = bumpC.height = S;
  const ctx = colC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  ctx.fillStyle = '#b9a684';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const v = 160 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgb(${v},${Math.round(v * 0.9)},${Math.round(v * 0.72)})`;
    ctx.fillRect(x, y, 2, 2);
    const bv = 110 + Math.floor(Math.random() * 45);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(colC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function makeOceanWaterTextures() {
  const S = 512;
  const colC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  colC.width = colC.height = bumpC.width = bumpC.height = S;
  const ctx = colC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#0a3d59');
  g.addColorStop(0.5, '#0e587a');
  g.addColorStop(1, '#08334a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = 'rgba(170, 226, 248, 0.22)';
  ctx.lineWidth = 3;
  bctx.strokeStyle = '#c8c8c8';
  bctx.lineWidth = 5;
  for (let y = 16; y < S; y += 30) {
    ctx.beginPath();
    bctx.beginPath();
    for (let x = 0; x <= S; x += 16) {
      const wy = y + Math.sin((x / S) * Math.PI * 4) * 5;
      if (x === 0) {
        ctx.moveTo(x, wy);
        bctx.moveTo(x, wy);
      } else {
        ctx.lineTo(x, wy);
        bctx.lineTo(x, wy);
      }
    }
    ctx.stroke();
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(colC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function makeUrbanEsplanadeTextures() {
  const S = 512;
  const colC = document.createElement('canvas');
  colC.width = colC.height = S;
  const ctx = colC.getContext('2d');
  ctx.fillStyle = '#2b3338';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= S; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, S);
    ctx.moveTo(0, i);
    ctx.lineTo(S, i);
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(colC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function makeRibbonGeometry(samples, leftOffFn, rightOffFn, yLeft, yRight, uvScale = 0.08, conditionFn = null) {
  const pos = [];
  const uv = [];
  const idx = [];
  let vCursor = 0;
  const getL = typeof leftOffFn === 'function' ? leftOffFn : () => leftOffFn;
  const getR = typeof rightOffFn === 'function' ? rightOffFn : () => rightOffFn;

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (conditionFn && !conditionFn(a, b, i)) continue;

    const aL = getL(a);
    const aR = getR(a);
    const bL = getL(b);
    const bR = getR(b);

    const axL = a.pos.x + a.right.x * aL;
    const azL = a.pos.z + a.right.z * aL;
    const axR = a.pos.x + a.right.x * aR;
    const azR = a.pos.z + a.right.z * aR;

    const bxL = b.pos.x + b.right.x * bL;
    const bzL = b.pos.z + b.right.z * bL;
    const bxR = b.pos.x + b.right.x * bR;
    const bzR = b.pos.z + b.right.z * bR;

    const base = vCursor;
    pos.push(axL, yLeft, azL, axR, yRight, azR, bxL, yLeft, bzL, bxR, yRight, bzR);
    const v0 = a.s * uvScale;
    const v1 = b.s * uvScale;
    uv.push(0, v0, 1, v0, 0, v1, 1, v1);
    idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    vCursor += 4;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildCorridorWorld({ scene, circuit, createCrestBannerTexture, models }) {
  const group = new THREE.Group();
  scene.add(group);

  // Chunks espaciais (200m cada) para culling suave sem popping próximo à câmera
  const CHUNK_LEN = 200;
  const numChunks = Math.ceil(circuit.length / CHUNK_LEN) + 1;
  const chunks = Array.from({ length: numChunks }, (_, idx) => {
    const cg = new THREE.Group();
    cg.name = `Chunk_${idx}`;
    cg.userData.centerS = (idx + 0.5) * CHUNK_LEN;
    group.add(cg);
    return cg;
  });
  group.userData.registerToChunk = (s, obj) => {
    const ci = Math.max(0, Math.min(numChunks - 1, Math.floor(s / CHUNK_LEN)));
    chunks[ci].add(obj);
  };

  const disposables = [];
  const track = (obj) => {
    disposables.push(obj);
    return obj;
  };

  // Atmosfera natural de Hora Azul na Orla de Fortaleza (sem neon artificial, horizonte visível)
  const skyGeo = track(new THREE.SphereGeometry(2800, 32, 20));
  const skyPos = skyGeo.attributes.position;
  const skyCols = [];
  const cTop = new THREE.Color('#0c1f3a');
  const cMid = new THREE.Color('#1d4468');
  const cHor = new THREE.Color('#d48454');
  const tmpC = new THREE.Color();
  for (let i = 0; i < skyPos.count; i++) {
    const k = Math.max(0, Math.min(1, skyPos.getY(i) / 1450));
    if (k < 0.16) {
      tmpC.copy(cHor).lerp(cMid, k / 0.16);
    } else {
      tmpC.copy(cMid).lerp(cTop, Math.pow((k - 0.16) / 0.84, 0.72));
    }
    skyCols.push(tmpC.r, tmpC.g, tmpC.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCols, 3));
  const skyMesh = new THREE.Mesh(
    skyGeo,
    track(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
  );
  skyMesh.renderOrder = -20;
  group.add(skyMesh);

  // Estrelas discretas acima do horizonte
  const starCount = 260;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.25 + Math.random() * 0.75);
    const r = 2500;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = track(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    track(new THREE.PointsMaterial({ color: '#e8eef5', size: 4.5, transparent: true, opacity: 0.65, fog: false, depthWrite: false }))
  );
  group.add(stars);

  scene.fog = new THREE.Fog('#192d44', 360, 1650);

  // Plano de apoio distante sob toda a cena (cor costeira coesa, nunca buraco vazio)
  const centerSample = circuit.sampleAtS(circuit.length * 0.5);
  const ground = new THREE.Mesh(
    track(new THREE.PlaneGeometry(16000, 16000)),
    track(new THREE.MeshStandardMaterial({ color: '#1b262c', roughness: 0.94 }))
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(centerSample.pos.x, -0.35, centerSample.pos.z);
  ground.receiveShadow = true;
  group.add(ground);

  // Zonas 1 & 2: Oceano Atlântico + Espuma + Areia Molhada + Praia com Largura Variável (Engorda vs Volta da Jurema)
  const waterTex = makeOceanWaterTextures();
  track(waterTex.map);
  track(waterTex.bumpMap);
  waterTex.map.repeat.set(16, 48);
  waterTex.bumpMap.repeat.set(16, 48);
  const waterMat = track(
    new THREE.MeshStandardMaterial({
      map: waterTex.map,
      bumpMap: waterTex.bumpMap,
      bumpScale: 0.12,
      color: '#185e80',
      roughness: 0.16,
      metalness: 0.36,
    })
  );

  const seaEdgeFn = (sm) => -(ROAD_HALF_WIDTH + sm.promenadeWidth + sm.beachWidth);
  const ocean = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, -280, (sm) => seaEdgeFn(sm) + 1.0, -0.24, -0.24, 0.015)),
    waterMat
  );
  ocean.receiveShadow = true;
  group.add(ocean);

  const foamMat = track(
    new THREE.MeshBasicMaterial({ color: '#cceaf5', transparent: true, opacity: 0.25, depthWrite: false })
  );
  const foam = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, (sm) => seaEdgeFn(sm) - 1.2, (sm) => seaEdgeFn(sm) + 1.6, -0.18, -0.16, 0.04)),
    foamMat
  );
  group.add(foam);

  // Areia molhada junto à linha d'água
  const wetSandMat = track(
    new THREE.MeshStandardMaterial({ color: '#7a6f59', roughness: 0.26, metalness: 0.08 })
  );
  group.add(
    new THREE.Mesh(
      track(makeRibbonGeometry(circuit.samples, (sm) => seaEdgeFn(sm) + 0.5, (sm) => seaEdgeFn(sm) + 5.0, -0.18, -0.06, 0.04)),
      wetSandMat
    )
  );

  // Praia de areia dourada subindo suavemente até o calçadão
  const sandTex = makeBeachSandTextures();
  track(sandTex.map);
  track(sandTex.bumpMap);
  sandTex.map.repeat.set(3, 1);
  sandTex.bumpMap.repeat.set(3, 1);
  const sandMat = track(
    new THREE.MeshStandardMaterial({
      map: sandTex.map,
      bumpMap: sandTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.92,
    })
  );
  const sandMesh = new THREE.Mesh(
    track(
      makeRibbonGeometry(
        circuit.samples,
        (sm) => seaEdgeFn(sm) + 4.8,
        (sm) => -(ROAD_HALF_WIDTH + sm.promenadeWidth),
        -0.06,
        0.04,
        0.05
      )
    ),
    sandMat
  );
  sandMesh.receiveShadow = true;
  group.add(sandMesh);

  // Zona 3: Calçadão em Piso Intertravado da Nova Beira-Mar + Pista de Cooper + Piso Tátil
  const pavTex = makeIntertravadoNovaBeiraMarTextures();
  track(pavTex.map);
  track(pavTex.bumpMap);
  const leftWalk = new THREE.Mesh(
    track(
      makeRibbonGeometry(
        circuit.samples,
        (sm) => -(ROAD_HALF_WIDTH + sm.promenadeWidth),
        -ROAD_HALF_WIDTH,
        0.08,
        0.08,
        0.22
      )
    ),
    track(
      new THREE.MeshStandardMaterial({
        map: pavTex.map,
        bumpMap: pavTex.bumpMap,
        bumpScale: 0.05,
        roughness: 0.84,
      })
    )
  );
  leftWalk.receiveShadow = true;
  group.add(leftWalk);

  // Zona 4: Asfalto PBR Costeiro + Ciclovia Esmeralda + Meio-Fio Chanfrado + Tachões
  const roadTex = makeCoastalAsphaltPBR();
  track(roadTex.map);
  track(roadTex.roughnessMap);
  track(roadTex.bumpMap);
  const roadProtected = new THREE.Mesh(
    track(
      makeRibbonGeometry(
        circuit.samples,
        -ROAD_HALF_WIDTH,
        ROAD_HALF_WIDTH,
        0.01,
        0.01,
        0.09,
        (a) => a.infra !== 'none'
      )
    ),
    track(
      new THREE.MeshStandardMaterial({
        map: roadTex.map,
        roughnessMap: roadTex.roughnessMap,
        bumpMap: roadTex.bumpMap,
        bumpScale: 0.035,
      })
    )
  );
  roadProtected.receiveShadow = true;
  group.add(roadProtected);

  const roadGap = new THREE.Mesh(
    track(
      makeRibbonGeometry(
        circuit.samples,
        -ROAD_HALF_WIDTH,
        ROAD_HALF_WIDTH,
        0.008,
        0.008,
        0.09,
        (a) => a.infra === 'none'
      )
    ),
    track(new THREE.MeshStandardMaterial({ color: '#272b30', roughness: 0.9 }))
  );
  roadGap.receiveShadow = true;
  group.add(roadGap);

  // Meio-fio separador físico da ciclovia + tachões refletores em InstancedMesh
  const curb = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, 1.65, 1.92, 0.13, 0.13, 0.2, (a) => a.infra === 'v')),
    track(new THREE.MeshStandardMaterial({ color: '#cbd1ce', roughness: 0.72 }))
  );
  curb.castShadow = true;
  curb.receiveShadow = true;
  group.add(curb);

  const studSamples = circuit.samples.filter((sm, i) => i % 2 === 0 && sm.infra !== 'none');
  if (studSamples.length) {
    const studGeo = track(new THREE.BoxGeometry(0.18, 0.045, 0.18));
    const studMat = track(
      new THREE.MeshStandardMaterial({ color: '#ffd966', emissive: '#d6a428', emissiveIntensity: 0.65, roughness: 0.3 })
    );
    const studs = new THREE.InstancedMesh(studGeo, studMat, studSamples.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3(1, 1, 1);
    studSamples.forEach((sm, idx) => {
      p.set(sm.pos.x + sm.right.x * 1.78, 0.15, sm.pos.z + sm.right.z * 1.78);
      m4.compose(p, q, sc);
      studs.setMatrixAt(idx, m4);
    });
    group.add(studs);
  }

  // Zonas 5 & 6: Calçada Leste + Esplanada Contínua dos Edifícios e Hotéis
  const rightWalk = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + 3.6, 0.08, 0.08, 0.22)),
    track(
      new THREE.MeshStandardMaterial({
        map: pavTex.map,
        bumpMap: pavTex.bumpMap,
        bumpScale: 0.04,
        roughness: 0.85,
      })
    )
  );
  rightWalk.receiveShadow = true;
  group.add(rightWalk);

  const espMap = track(makeUrbanEsplanadeTextures());
  espMap.repeat.set(8, 1);
  const esplanade = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, ROAD_HALF_WIDTH + 3.6, 130, 0.02, 0.02, 0.03)),
    track(new THREE.MeshStandardMaterial({ map: espMap, roughness: 0.9 }))
  );
  esplanade.receiveShadow = true;
  group.add(esplanade);

  // Faixas de pedestres nas principais travessias (Iracema, Náutico/Feirinha, Mucuripe)
  const crossMat = track(new THREE.MeshBasicMaterial({ color: '#e6eaed', polygonOffset: true, polygonOffsetFactor: -2 }));
  const stripeGeo = track(new THREE.BoxGeometry(0.45, 0.02, 2.2));
  for (const cs of [160, 620, 1480, 1720, 2580, 3080]) {
    const sm = circuit.sampleAtS(cs);
    const yaw = Math.atan2(sm.tangent.x, sm.tangent.z);
    for (let x = -4.2; x <= 4.2; x += 0.95) {
      const st = new THREE.Mesh(stripeGeo, crossMat);
      st.position.set(sm.pos.x + sm.right.x * x, 0.025, sm.pos.z + sm.right.z * x);
      st.rotation.y = yaw;
      group.add(st);
    }
  }

  // Estações Bicicletar
  const validStations = circuit.stations.filter((st) => {
    const sx = st.pos.x + st.right.x * st.side * (ROAD_HALF_WIDTH + 2.4);
    const sz = st.pos.z + st.right.z * st.side * (ROAD_HALF_WIDTH + 2.4);
    return isClearOfTrack(circuit, sx, sz, 7.2);
  });
  if (validStations.length) {
    const dockGeo = track(new THREE.BoxGeometry(1.3, 0.15, 4.4));
    const totemGeo = track(new THREE.BoxGeometry(0.42, 2.1, 0.42));
    const lampGeo = track(new THREE.BoxGeometry(0.5, 0.42, 0.5));
    const dockMat = track(new THREE.MeshStandardMaterial({ color: '#b4bcba', roughness: 0.7 }));
    const totemMat = track(new THREE.MeshStandardMaterial({ color: '#142621', roughness: 0.5 }));
    const lampMat = track(new THREE.MeshStandardMaterial({ color: '#f08a24', emissive: '#d87214', emissiveIntensity: 0.75 }));
    const docks = new THREE.InstancedMesh(dockGeo, dockMat, validStations.length);
    const totems = new THREE.InstancedMesh(totemGeo, totemMat, validStations.length);
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, validStations.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    validStations.forEach((st, idx) => {
      const sx = st.pos.x + st.right.x * st.side * (ROAD_HALF_WIDTH + 2.4);
      const sz = st.pos.z + st.right.z * st.side * (ROAD_HALF_WIDTH + 2.4);
      q.setFromAxisAngle(up, Math.atan2(st.tangent.x, st.tangent.z));
      v.set(sx, 0.14, sz);
      m4.compose(v, q, one);
      docks.setMatrixAt(idx, m4);
      v.set(sx + st.tangent.x * 1.9, 1.12, sz + st.tangent.z * 1.9);
      m4.compose(v, q, one);
      totems.setMatrixAt(idx, m4);
      v.set(sx + st.tangent.x * 1.9, 2.35, sz + st.tangent.z * 1.9);
      m4.compose(v, q, one);
      lamps.setMatrixAt(idx, m4);
    });
    group.add(docks, totems, lamps);
  }

  // Cones da AMC onde a ciclovia interrompe
  if (circuit.gaps.length) {
    const coneGeo = track(new THREE.ConeGeometry(0.24, 0.72, 10));
    coneGeo.translate(0, 0.36, 0);
    const coneMat = track(new THREE.MeshStandardMaterial({ color: '#f25124', emissive: '#9c260a', emissiveIntensity: 0.35 }));
    const cones = new THREE.InstancedMesh(coneGeo, coneMat, circuit.gaps.length * 2);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    circuit.gaps.forEach((gp, idx) => {
      const sm = circuit.sampleAtS(gp.s);
      [1.7, 3.8].forEach((off, k) => {
        v.set(sm.pos.x + sm.right.x * off, 0.02, sm.pos.z + sm.right.z * off);
        m4.compose(v, q, one);
        cones.setMatrixAt(idx * 2 + k, m4);
      });
    });
    group.add(cones);
  }

  // Pórticos de Largada e Chegada com os Escudos Oficiais dos 3 Clubes
  function buildArch(sDist, isFinish) {
    const sm = circuit.sampleAtS(sDist);
    const arch = new THREE.Group();
    arch.position.copy(sm.pos);
    arch.rotation.y = Math.atan2(sm.tangent.x, sm.tangent.z);
    const pillarOff = ROAD_HALF_WIDTH + 1.6;
    const pillarMat = track(new THREE.MeshStandardMaterial({ color: isFinish ? '#182024' : '#0f6e52', metalness: 0.45, roughness: 0.4 }));
    const leftP = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 7.6, 0.55)), pillarMat);
    leftP.position.set(-pillarOff, 3.8, 0);
    const rightP = leftP.clone();
    rightP.position.x = pillarOff;
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry((pillarOff + 0.35) * 2, 1.45, 0.42)), pillarMat);
    beam.position.set(0, 7.4, 0);
    const panelGeo = track(new THREE.PlaneGeometry(3.2, 1.3));
    CLUBS.forEach((club, idx) => {
      const tex = track(createCrestBannerTexture(club));
      const pMat = track(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      const pf = new THREE.Mesh(panelGeo, pMat);
      pf.position.set((idx - 1) * 3.5, 7.4, -0.23);
      pf.rotation.y = Math.PI;
      const pb = new THREE.Mesh(panelGeo, pMat);
      pb.position.set((idx - 1) * 3.5, 7.4, 0.23);
      arch.add(pf, pb);
    });
    arch.add(leftP, rightP, beam);
    group.add(arch);
  }
  buildArch(42, false);
  buildArch(circuit.length - 4, true);

  // Marcos geográficos de Fortaleza (chunks espaciais + Blender GLBs)
  const landmarks = buildFortalezaLandmarks({ group, circuit, models, track });

  // Vida Urbana Coerente (carros com rodas girando, pedestres/torcedores dessincronizados, fragatas e garças)
  const life = createRaceLife({ group, circuit, models, track });

  let waveClock = 0;
  return {
    update(dt, camPos, lifeCtx = {}) {
      waveClock += dt;
      const pS = lifeCtx.playerS ?? 0;

      // Spatial Chunk Culling ([-80m atrás, +480m à frente] com chunks de 200m e zero popping)
      for (let i = 0; i < chunks.length; i++) {
        const dS = chunks[i].userData.centerS - pS;
        chunks[i].visible = dS > -180 && dS < 580;
      }

      skyMesh.position.copy(camPos);
      stars.position.copy(camPos);
      waterTex.map.offset.x += dt * 0.03;
      waterTex.map.offset.y += dt * 0.02;
      waterTex.bumpMap.offset.copy(waterTex.map.offset);
      foamMat.opacity = 0.18 + Math.sin(waveClock * 1.9) * 0.07;

      landmarks.update(dt, camPos);
      life.update(dt, pS, lifeCtx.playerV ?? 0, Boolean(lifeCtx.isSprinting), camPos, lifeCtx.camLook);
    },
    checkTraffic: life.checkTrafficInteraction,
    getStats() {
      const visibleChunks = chunks.filter((c) => c.visible).length;
      return { totalChunks: chunks.length, visibleChunks };
    },
    dispose() {
      scene.remove(group);
      disposables.forEach((d) => {
        if (d && typeof d.dispose === 'function') d.dispose();
      });
    },
  };
}
