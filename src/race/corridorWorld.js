import * as THREE from 'three';
import { CLUBS } from '../config/clubs.js';
import { ROAD_HALF_WIDTH } from './racePhysics.js';
import { buildFortalezaLandmarks, isClearOfTrack } from './fortalezaLandmarks.js';
import { createRaceLife } from './raceLife.js';
import { buildCourseObstacles3D, isInsideCrossStreetOpening } from './raceObstacles.js';

export const TIME_OF_DAY_PRESETS = {
  sunset: {
    id: 'sunset',
    label: 'Pôr do Sol · 16h50',
    shortLabel: 'Pôr do Sol',
    skyTop: '#134b7d',
    skyMid: '#3185a8',
    skyHorizon: '#f39b56',
    skyWestGlow: '#ffd786',
    fogColor: '#d99e6e',
    fogNear: 460,
    fogFar: 2250,
    waterColor: '#0e7576',
    waterRoughness: 0.14,
    waterMetalness: 0.30,
    sandTint: '#f2dfc0',
    wetSandColor: '#9c8668',
    groundColor: '#cfc1a7',
    sunColor: 0xffcf86,
    sunIntensity: 2.45,
    hemiSky: 0x9bd4f5,
    hemiGround: 0x8c7252,
    hemiIntensity: 1.15,
    fillColor: 0x7ec4df,
    fillIntensity: 0.78,
    rimColor: 0xffd79a,
    rimIntensity: 1.15,
    exposure: 1.08,
    sunDirOffset: [-48, 19, -16], // Sol dourado baixo a oeste-noroeste sobre a Praia de Iracema / mar
    sunDiscPos: [-2150, 320, -640],
    sunDiscColor: '#ffe39e',
    cloudColor: '#ffe2bd',
    cloudOpacity: 0.68,
    starsOpacity: 0.0,
    nightLightsOn: false,
  },
  day: {
    id: 'day',
    label: 'Terra da Luz · 10h30',
    shortLabel: 'Sol do Dia',
    skyTop: '#1167b1',
    skyMid: '#48a9e6',
    skyHorizon: '#bce6fa',
    skyWestGlow: '#d7f1fd',
    fogColor: '#b7e2f7',
    fogNear: 540,
    fogFar: 2500,
    waterColor: '#0c8e8c',
    waterRoughness: 0.17,
    waterMetalness: 0.22,
    sandTint: '#fbf0d9',
    wetSandColor: '#b29d7c',
    groundColor: '#dfd2ba',
    sunColor: 0xfffaf0,
    sunIntensity: 2.55,
    hemiSky: 0xcdf0ff,
    hemiGround: 0x9c8b6e,
    hemiIntensity: 1.25,
    fillColor: 0x9cd8f7,
    fillIntensity: 0.82,
    rimColor: 0xffffff,
    rimIntensity: 0.85,
    exposure: 1.05,
    sunDirOffset: [16, 44, -24], // Sol tropical alto vindo do quadrante norte-leste marítimo
    sunDiscPos: [820, 1480, -1100],
    sunDiscColor: '#fffef5',
    cloudColor: '#ffffff',
    cloudOpacity: 0.82,
    starsOpacity: 0.0,
    nightLightsOn: false,
  },
  twilight: {
    id: 'twilight',
    label: 'Entardecer · 18h05',
    shortLabel: 'Entardecer',
    skyTop: '#0b1e3b',
    skyMid: '#1f4970',
    skyHorizon: '#d97848',
    skyWestGlow: '#f29e61',
    fogColor: '#243c58',
    fogNear: 400,
    fogFar: 1950,
    waterColor: '#10546b',
    waterRoughness: 0.15,
    waterMetalness: 0.36,
    sandTint: '#b8a68a',
    wetSandColor: '#736652',
    groundColor: '#353d42',
    sunColor: 0xffb36b,
    sunIntensity: 1.55,
    hemiSky: 0x7da9d4,
    hemiGround: 0x262c30,
    hemiIntensity: 0.98,
    fillColor: 0x6296cc,
    fillIntensity: 0.65,
    rimColor: 0xffbd82,
    rimIntensity: 1.05,
    exposure: 1.08,
    sunDirOffset: [-46, 12, -14],
    sunDiscPos: [-2250, 125, -620],
    sunDiscColor: '#ffb570',
    cloudColor: '#e89d72',
    cloudOpacity: 0.42,
    starsOpacity: 0.65,
    nightLightsOn: true,
  },
};

function makeCoastalAsphaltPBR() {
  const S = 1024;
  const colC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  colC.width = colC.height = roughC.width = roughC.height = bumpC.width = bumpC.height = S;

  const ctx = colC.getContext('2d');
  const rctx = roughC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  // Asfalto costeiro cinza-grafite realista sob luz solar (não preto chapado)
  ctx.fillStyle = '#383e45';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#d0d0d0';
  rctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  // Agregado mineral granítico e micro-desgaste
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const v = 44 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(x, y, 2, 2);
    const rv = 175 + Math.floor(Math.random() * 65);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
    const bv = 105 + Math.floor(Math.random() * 55);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Sarjeta de concreto junto ao calçadão (lado mar: u = 0..0.036)
  ctx.fillStyle = '#b9b5ac';
  ctx.fillRect(0, 0, 36, S);

  // CICLOVIA BIDIRECIONAL DA NOVA BEIRA-MAR NO LADO MAR (u = 0.036..0.312 -> -5.0m .. -2.03m)
  ctx.fillStyle = '#0f8761';
  ctx.fillRect(36, 0, 284, S);
  rctx.fillStyle = '#9e9e9e';
  rctx.fillRect(36, 0, 284, S);

  // Bordas brancas da ciclovia + eixo tracejado bidirecional amarelo-ouro
  ctx.fillStyle = 'rgba(246, 250, 248, 0.94)';
  ctx.fillRect(34, 0, 11, S);
  ctx.fillRect(312, 0, 12, S);
  ctx.fillStyle = 'rgba(242, 198, 72, 0.92)';
  for (let y = 20; y < S; y += 128) {
    ctx.fillRect(174, y, 9, 68);
  }

  // Pictograma de bicicleta + setas bidirecionais na ciclovia costeira
  ctx.strokeStyle = 'rgba(246, 250, 248, 0.88)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(108, 540, 19, 0, Math.PI * 2);
  ctx.arc(158, 540, 19, 0, Math.PI * 2);
  ctx.moveTo(108, 540);
  ctx.lineTo(133, 504);
  ctx.lineTo(158, 540);
  ctx.moveTo(133, 504);
  ctx.lineTo(124, 482);
  ctx.stroke();

  // Trilhos sutis dos pneus nas 2 faixas motorizadas da Av. Beira-Mar (u = 0.34..0.97)
  rctx.fillStyle = 'rgba(138,138,138,0.45)';
  rctx.fillRect(428, 0, 54, S);
  rctx.fillRect(558, 0, 54, S);
  rctx.fillRect(740, 0, 54, S);
  rctx.fillRect(870, 0, 54, S);

  // Linha divisória tracejada branca entre as duas faixas da avenida + linha de bordo sul
  ctx.fillStyle = 'rgba(240, 244, 246, 0.88)';
  for (let y = 28; y < S; y += 164) {
    ctx.fillRect(666, y, 14, 88);
  }
  ctx.fillRect(984, 0, 14, S);
  // Sarjeta sul junto à calçada dos hotéis
  ctx.fillStyle = '#b5b1a8';
  ctx.fillRect(998, 0, 26, S);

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
  // Seção real do amplo Calçadão da Nova Beira-Mar (u=0 borda da praia -> u=1 borda da ciclovia):
  // [0..26] mureta/borda mar -> [26..390] esplanada intertravada clara -> [390..478] pista de cooper terracota -> [478..512] piso tátil + meio-fio
  const S = 512;
  const colC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  colC.width = colC.height = bumpC.width = bumpC.height = S;
  const ctx = colC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  // Base intertravada clara calcário-areia (fiel ao novo calçadão SEINF)
  ctx.fillStyle = '#cfc9bd';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#969696';
  bctx.fillRect(0, 0, S, S);

  // Juntas do piso intertravado na esplanada (x = 24..390)
  const bw = 24;
  const bh = 14;
  for (let row = 0; row < S / bh + 1; row++) {
    const y = row * bh;
    const xOff = (row % 2) * (bw * 0.5);
    for (let x = 20; x < 392; x += bw) {
      const shade = 196 + Math.floor(Math.random() * 22);
      ctx.fillStyle = `rgb(${shade},${shade - 4},${shade - 12})`;
      ctx.fillRect(x + xOff + 1, y + 1, bw - 2, bh - 2);
      bctx.strokeStyle = '#5c5c5c';
      bctx.lineWidth = 1.6;
      bctx.strokeRect(x + xOff, y, bw, bh);
    }
  }

  // Borda de concreto junto à praia (u = 0..0.048)
  ctx.fillStyle = '#ded9ce';
  ctx.fillRect(0, 0, 24, S);

  // Pista de Cooper / Corrida terracota dedicada junto à ciclovia (x = 390..476)
  ctx.fillStyle = '#a44d3c';
  ctx.fillRect(390, 0, 86, S);
  ctx.fillStyle = 'rgba(248, 246, 242, 0.86)';
  ctx.fillRect(388, 0, 4, S);
  ctx.fillRect(474, 0, 4, S);

  // Faixa de piso tátil direcional alerta + transição para ciclovia (x = 482..502)
  ctx.fillStyle = '#dfb13b';
  ctx.fillRect(484, 0, 15, S);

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

  ctx.fillStyle = '#e2cfa8';
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const v = 205 + Math.floor(Math.random() * 42);
    ctx.fillStyle = `rgb(${v},${Math.round(v * 0.92)},${Math.round(v * 0.76)})`;
    ctx.fillRect(x, y, 2, 2);
    const bv = 112 + Math.floor(Math.random() * 42);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Ondulações sutis de vento alísio na areia seca
  ctx.strokeStyle = 'rgba(188, 165, 126, 0.20)';
  ctx.lineWidth = 2;
  for (let y = 12; y < S; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(S * 0.33, y + 4, S * 0.66, y - 4, S, y);
    ctx.stroke();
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

  // Mar verde-esmeralda / azul-atlântico característico da costa de Fortaleza
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#0f6e75');
  g.addColorStop(0.5, '#168785');
  g.addColorStop(1, '#0c5c69');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#747474';
  bctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = 'rgba(205, 248, 246, 0.26)';
  ctx.lineWidth = 3;
  bctx.strokeStyle = '#d0d0d0';
  bctx.lineWidth = 5;
  for (let y = 14; y < S; y += 26) {
    ctx.beginPath();
    bctx.beginPath();
    for (let x = 0; x <= S; x += 16) {
      const wy = y + Math.sin((x / S) * Math.PI * 4 + y * 0.05) * 5;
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
  // Lotes urbanos claros com jardins e pavimentação mineral do Meireles
  ctx.fillStyle = '#b9b4aa';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(70, 68, 62, 0.14)';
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

/**
 * Constrói fita contínua acompanhando a spline com normais voltadas para +Y (para cima!).
 * Nota matemática crítica: como `right = tangent x up`, para `leftOff < rightOff` os vértices
 * `base` (left) -> `base+1` (right) -> `base+2` (next left) formam sentido anti-horário visto de +Y.
 */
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
    // Winding CCW visto de +Y -> normal (0, +1, 0) visível com FrontSide!
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    vCursor += 4;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildCorridorWorld({ scene, circuit, createCrestBannerTexture, models, initialTimeOfDay = 'sunset' }) {
  const group = new THREE.Group();
  scene.add(group);

  // Chunks espaciais (200m cada) para objetos pontuais/arquitetura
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

  // Domo celeste com gradiente solar direcional (brilho cálido a oeste sobre a Praia de Iracema)
  const skyGeo = track(new THREE.SphereGeometry(2900, 36, 22));
  const skyPos = skyGeo.attributes.position;
  const skyCols = new Float32Array(skyPos.count * 3);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyCols, 3));
  const skyMesh = new THREE.Mesh(
    skyGeo,
    track(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
  );
  skyMesh.renderOrder = -20;
  group.add(skyMesh);

  // Disco solar + halo atmosférico costeira
  const sunDiscGroup = new THREE.Group();
  const sunCoreMat = track(new THREE.MeshBasicMaterial({ color: '#ffe39e', fog: false, depthWrite: false }));
  const sunCore = new THREE.Mesh(track(new THREE.SphereGeometry(72, 20, 16)), sunCoreMat);
  const sunHaloMat = track(
    new THREE.MeshBasicMaterial({
      color: '#ffae52',
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
    })
  );
  const sunHalo = new THREE.Mesh(track(new THREE.SphereGeometry(210, 20, 16)), sunHaloMat);
  sunDiscGroup.add(sunCore, sunHalo);
  group.add(sunDiscGroup);

  // Nuvens cúmulos costeiras leves empurradas pelos ventos alísios
  const cloudGroup = new THREE.Group();
  const cloudMat = track(
    new THREE.MeshBasicMaterial({
      color: '#ffe2bd',
      transparent: true,
      opacity: 0.68,
      fog: false,
      depthWrite: false,
    })
  );
  const puffGeo = track(new THREE.SphereGeometry(1, 10, 8));
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + 0.2;
    const dist = 1550 + (i % 3) * 280;
    const cy = 240 + (i % 4) * 65;
    const cluster = new THREE.Group();
    cluster.position.set(Math.cos(ang) * dist, cy, Math.sin(ang) * dist);
    cluster.lookAt(0, cy, 0);
    for (let k = -1; k <= 1; k++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.position.set(k * 58, (1 - Math.abs(k)) * 16, 0);
      puff.scale.set(78 - Math.abs(k) * 16, 22 - Math.abs(k) * 4, 34);
      cluster.add(puff);
    }
    cloudGroup.add(cluster);
  }
  group.add(cloudGroup);

  // Estrelas discretas visíveis apenas no modo Entardecer
  const starCount = 220;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.26 + Math.random() * 0.74);
    const r = 2600;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = track(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = track(
    new THREE.PointsMaterial({ color: '#eef3f8', size: 4.2, transparent: true, opacity: 0.0, fog: false, depthWrite: false })
  );
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  scene.fog = new THREE.Fog('#d99e6e', 460, 2250);

  // Base terrestre ao sul e espelho oceânico distante ao norte (garante horizonte marítimo contínuo da Ponte dos Ingleses ao Farol do Mucuripe)
  const centerSample = circuit.sampleAtS(circuit.length * 0.5);
  const groundMat = track(new THREE.MeshStandardMaterial({ color: '#cfc1a7', roughness: 0.94 }));
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(14000, 7000)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(centerSample.pos.x, -0.45, centerSample.pos.z + 3450);
  ground.receiveShadow = true;
  group.add(ground);

  const waterTex = makeOceanWaterTextures();
  track(waterTex.map);
  track(waterTex.bumpMap);
  waterTex.map.repeat.set(28, 56);
  waterTex.bumpMap.repeat.set(28, 56);
  const waterMat = track(
    new THREE.MeshStandardMaterial({
      map: waterTex.map,
      bumpMap: waterTex.bumpMap,
      bumpScale: 0.14,
      color: '#0e7576',
      roughness: 0.14,
      metalness: 0.30,
    })
  );

  // Oceano distante elevado suavemente no horizonte marítimo para leitura costeira franca a partir do selim (2,7m)
  const horizonSeaMat = track(
    new THREE.MeshStandardMaterial({
      map: waterTex.map,
      color: '#0e7576',
      roughness: 0.18,
      metalness: 0.26,
    })
  );
  const horizonSea = new THREE.Mesh(track(new THREE.PlaneGeometry(14000, 7000)), horizonSeaMat);
  horizonSea.rotation.x = -Math.PI / 2;
  horizonSea.position.set(centerSample.pos.x, 1.8, centerSample.pos.z - 3850);
  group.add(horizonSea);

  // Fita costeira detalhada do Oceano Atlântico acompanhando a curvatura exata da praia (leve inclinação perspectiva +2.1m em -640m)
  const seaEdgeFn = (sm) => -(ROAD_HALF_WIDTH + sm.promenadeWidth + sm.beachWidth);
  const ocean = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, -640, (sm) => seaEdgeFn(sm) + 1.4, 2.1, -0.18, 0.014)),
    waterMat
  );
  ocean.receiveShadow = true;
  group.add(ocean);

  // Duas linhas animadas de arrebentação / espuma branca das ondas de Fortaleza
  const foamMat = track(
    new THREE.MeshBasicMaterial({ color: '#eefbff', transparent: true, opacity: 0.58, depthWrite: false })
  );
  const foamInner = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, (sm) => seaEdgeFn(sm) - 1.6, (sm) => seaEdgeFn(sm) + 2.2, -0.15, -0.11, 0.04)),
    foamMat
  );
  const foamOuterMat = track(
    new THREE.MeshBasicMaterial({ color: '#dcf7fb', transparent: true, opacity: 0.34, depthWrite: false })
  );
  const foamOuter = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, (sm) => seaEdgeFn(sm) - 11.5, (sm) => seaEdgeFn(sm) - 8.4, -0.19, -0.18, 0.04)),
    foamOuterMat
  );
  group.add(foamInner, foamOuter);

  // Areia molhada espelhada junto à maré
  const wetSandMat = track(
    new THREE.MeshStandardMaterial({ color: '#9c8668', roughness: 0.22, metalness: 0.10 })
  );
  group.add(
    new THREE.Mesh(
      track(makeRibbonGeometry(circuit.samples, (sm) => seaEdgeFn(sm) + 1.2, (sm) => seaEdgeFn(sm) + 7.5, -0.12, -0.03, 0.04)),
      wetSandMat
    )
  );

  // Ampla faixa de areia dourada-clara da Engorda da Nova Beira-Mar (~50m a ~78m)
  const sandTex = makeBeachSandTextures();
  track(sandTex.map);
  track(sandTex.bumpMap);
  sandTex.map.repeat.set(4, 1);
  sandTex.bumpMap.repeat.set(4, 1);
  const sandMat = track(
    new THREE.MeshStandardMaterial({
      map: sandTex.map,
      bumpMap: sandTex.bumpMap,
      bumpScale: 0.07,
      color: '#f2dfc0',
      roughness: 0.90,
    })
  );
  const sandMesh = new THREE.Mesh(
    track(
      makeRibbonGeometry(
        circuit.samples,
        (sm) => seaEdgeFn(sm) + 7.0,
        (sm) => -(ROAD_HALF_WIDTH + sm.promenadeWidth),
        -0.03,
        0.05,
        0.045
      )
    ),
    sandMat
  );
  sandMesh.receiveShadow = true;
  group.add(sandMesh);

  // Mureta/meio-fio costeiro de contenção entre a praia e o calçadão da Nova Beira-Mar
  const seaWall = new THREE.Mesh(
    track(
      makeRibbonGeometry(
        circuit.samples,
        (sm) => -(ROAD_HALF_WIDTH + sm.promenadeWidth + 0.35),
        (sm) => -(ROAD_HALF_WIDTH + sm.promenadeWidth - 0.15),
        0.16,
        0.16,
        0.2
      )
    ),
    track(new THREE.MeshStandardMaterial({ color: '#ded8cc', roughness: 0.78 }))
  );
  group.add(seaWall);

  // Calçadão largo da Nova Beira-Mar (13,2m a 21,6m: intertravado claro + pista de cooper + piso tátil)
  const pavTex = makeIntertravadoNovaBeiraMarTextures();
  track(pavTex.map);
  track(pavTex.bumpMap);
  const leftWalk = new THREE.Mesh(
    track(
      makeRibbonGeometry(
        circuit.samples,
        (sm) => -(ROAD_HALF_WIDTH + sm.promenadeWidth),
        -ROAD_HALF_WIDTH,
        0.09,
        0.09,
        0.16
      )
    ),
    track(
      new THREE.MeshStandardMaterial({
        map: pavTex.map,
        bumpMap: pavTex.bumpMap,
        bumpScale: 0.045,
        roughness: 0.82,
      })
    )
  );
  leftWalk.receiveShadow = true;
  group.add(leftWalk);

  // Asfalto PBR Costeiro + Ciclovia Bidirecional Verde no LADO MAR (-5.0m .. -2.03m)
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
        0.02,
        0.02,
        0.085,
        (a) => a.infra !== 'none'
      )
    ),
    track(
      new THREE.MeshStandardMaterial({
        map: roadTex.map,
        roughnessMap: roadTex.roughnessMap,
        bumpMap: roadTex.bumpMap,
        bumpScale: 0.03,
      })
    )
  );
  roadProtected.receiveShadow = true;
  group.add(roadProtected);

  // Meio-fio separador físico da ciclovia no LADO MAR (-2.02m .. -1.78m) com aberturas reais nos cruzamentos + tachões refletores
  const curb = new THREE.Mesh(
    track(
      makeRibbonGeometry(
        circuit.samples,
        -2.02,
        -1.78,
        0.11,
        0.11,
        0.2,
        (a, b) =>
          a.infra === 'v' &&
          b.infra === 'v' &&
          !isInsideCrossStreetOpening(circuit, a.s, 0) &&
          !isInsideCrossStreetOpening(circuit, b.s, 0)
      )
    ),
    track(new THREE.MeshStandardMaterial({ color: '#d8ddd8', roughness: 0.70 }))
  );
  curb.receiveShadow = true;
  group.add(curb);

  const studSamples = circuit.samples.filter(
    (sm, i) => i % 2 === 0 && sm.infra !== 'none' && !isInsideCrossStreetOpening(circuit, sm.s, 0.5)
  );
  if (studSamples.length) {
    const studGeo = track(new THREE.BoxGeometry(0.18, 0.045, 0.18));
    const studMat = track(
      new THREE.MeshStandardMaterial({ color: '#ffd966', emissive: '#d6a428', emissiveIntensity: 0.55, roughness: 0.3 })
    );
    const studs = new THREE.InstancedMesh(studGeo, studMat, studSamples.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3(1, 1, 1);
    studSamples.forEach((sm, idx) => {
      p.set(sm.pos.x - sm.right.x * 1.9, 0.135, sm.pos.z - sm.right.z * 1.9);
      m4.compose(p, q, sc);
      studs.setMatrixAt(idx, m4);
    });
    group.add(studs);
  }

  // Calçada Sul (junto aos hotéis e residenciais do Meireles) + Esplanada Urbana
  const rightWalk = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + 4.2, 0.09, 0.09, 0.18)),
    track(
      new THREE.MeshStandardMaterial({
        color: '#d4cfc4',
        bumpMap: pavTex.bumpMap,
        bumpScale: 0.035,
        roughness: 0.84,
      })
    )
  );
  rightWalk.receiveShadow = true;
  group.add(rightWalk);

  const espMap = track(makeUrbanEsplanadeTextures());
  espMap.repeat.set(8, 1);
  const esplanade = new THREE.Mesh(
    track(makeRibbonGeometry(circuit.samples, ROAD_HALF_WIDTH + 4.2, 135, 0.02, 0.02, 0.03)),
    track(new THREE.MeshStandardMaterial({ map: espMap, roughness: 0.88 }))
  );
  esplanade.receiveShadow = true;
  group.add(esplanade);

  // Embocaduras das ruas transversais reais (Rui Barbosa, João Cordeiro, Ildefonso Albano, Osvaldo Cruz, Des. Moreira, Júlio Ibiapina) + Travessias elevadas AMC
  const sideRoadMat = track(new THREE.MeshStandardMaterial({ color: '#3b4148', roughness: 0.86 }));
  const crosswalkRedMat = track(new THREE.MeshStandardMaterial({ color: '#b84234', roughness: 0.82 }));
  const stripeMat = track(new THREE.MeshBasicMaterial({ color: '#f2f5f7' }));
  const stripeGeo = track(new THREE.BoxGeometry(0.46, 0.02, 2.5));

  for (const st of circuit.crossStreets || []) {
    const sm = circuit.sampleAtS(st.s);
    const yaw = Math.atan2(sm.tangent.x, sm.tangent.z);

    // Via transversal abrindo para o interior do bairro Meireles (+right)
    const sideRoad = new THREE.Mesh(track(new THREE.PlaneGeometry(92, st.width)), sideRoadMat);
    sideRoad.rotation.x = -Math.PI / 2;
    sideRoad.rotation.z = -yaw;
    // Posiciona a rua transversal de +5.4m até +97m no lado sul
    sideRoad.position.set(
      sm.pos.x + sm.right.x * (ROAD_HALF_WIDTH + 46),
      0.105,
      sm.pos.z + sm.right.z * (ROAD_HALF_WIDTH + 46)
    );
    group.add(sideRoad);

    // Travessia elevada de pedestres estilo AMC Fortaleza na Av. Beira-Mar
    const pad = new THREE.Mesh(track(new THREE.BoxGeometry(ROAD_HALF_WIDTH * 1.92, 0.018, 3.2)), crosswalkRedMat);
    pad.position.set(sm.pos.x, 0.026, sm.pos.z);
    pad.rotation.y = yaw;
    group.add(pad);

    for (let x = -4.6; x <= 4.6; x += 0.92) {
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.set(sm.pos.x + sm.right.x * x, 0.038, sm.pos.z + sm.right.z * x);
      stripe.rotation.y = yaw;
      group.add(stripe);
    }
  }

  // Estações reais do Bicicletar integradas ao calçadão/calçada
  const validStations = circuit.stations.filter((st) => {
    const lat = st.side < 0 ? -(ROAD_HALF_WIDTH + 2.2) : ROAD_HALF_WIDTH + 2.3;
    const sx = st.pos.x + st.right.x * lat;
    const sz = st.pos.z + st.right.z * lat;
    return isClearOfTrack(circuit, sx, sz, 6.8);
  });
  if (validStations.length) {
    const dockGeo = track(new THREE.BoxGeometry(1.25, 0.14, 4.4));
    const totemGeo = track(new THREE.BoxGeometry(0.42, 2.15, 0.42));
    const lampGeo = track(new THREE.BoxGeometry(0.5, 0.38, 0.5));
    const dockMat = track(new THREE.MeshStandardMaterial({ color: '#c4cbc8', roughness: 0.65 }));
    const totemMat = track(new THREE.MeshStandardMaterial({ color: '#0f6b4a', roughness: 0.45 }));
    const lampMat = track(new THREE.MeshStandardMaterial({ color: '#f59228', emissive: '#e07a16', emissiveIntensity: 0.65 }));
    const docks = new THREE.InstancedMesh(dockGeo, dockMat, validStations.length);
    const totems = new THREE.InstancedMesh(totemGeo, totemMat, validStations.length);
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, validStations.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    validStations.forEach((st, idx) => {
      const lat = st.side < 0 ? -(ROAD_HALF_WIDTH + 2.2) : ROAD_HALF_WIDTH + 2.3;
      const sx = st.pos.x + st.right.x * lat;
      const sz = st.pos.z + st.right.z * lat;
      q.setFromAxisAngle(up, Math.atan2(st.tangent.x, st.tangent.z));
      v.set(sx, 0.15, sz);
      m4.compose(v, q, one);
      docks.setMatrixAt(idx, m4);
      v.set(sx + st.tangent.x * 1.9, 1.15, sz + st.tangent.z * 1.9);
      m4.compose(v, q, one);
      totems.setMatrixAt(idx, m4);
      v.set(sx + st.tangent.x * 1.9, 2.38, sz + st.tangent.z * 1.9);
      m4.compose(v, q, one);
      lamps.setMatrixAt(idx, m4);
    });
    group.add(docks, totems, lamps);
  }

  // Pórticos de Largada (Aterrinho) e Chegada (Jardim Japonês) com os Escudos Oficiais dos 3 Clubes
  function buildArch(sDist, isFinish) {
    const sm = circuit.sampleAtS(sDist);
    const arch = new THREE.Group();
    arch.position.copy(sm.pos);
    arch.rotation.y = Math.atan2(sm.tangent.x, sm.tangent.z);
    const pillarOff = ROAD_HALF_WIDTH + 1.5;
    const pillarMat = track(
      new THREE.MeshStandardMaterial({ color: isFinish ? '#1a242b' : '#0d7556', metalness: 0.38, roughness: 0.38 })
    );
    const leftP = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 7.6, 0.52)), pillarMat);
    leftP.position.set(-pillarOff, 3.8, 0);
    leftP.castShadow = true;
    const rightP = leftP.clone();
    rightP.position.x = pillarOff;
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry((pillarOff + 0.35) * 2, 1.48, 0.44)), pillarMat);
    beam.position.set(0, 7.4, 0);
    beam.castShadow = true;
    const panelGeo = track(new THREE.PlaneGeometry(3.35, 1.32));
    CLUBS.forEach((club, idx) => {
      const tex = track(createCrestBannerTexture(club));
      const pMat = track(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      const pf = new THREE.Mesh(panelGeo, pMat);
      pf.position.set((idx - 1) * 3.65, 7.4, -0.24);
      pf.rotation.y = Math.PI;
      const pb = new THREE.Mesh(panelGeo, pMat);
      pb.position.set((idx - 1) * 3.65, 7.4, 0.24);
      arch.add(pf, pb);
    });
    arch.add(leftP, rightP, beam);
    group.add(arch);
  }
  buildArch(42, false);
  buildArch(circuit.length - 10, true);

  // Marcos geográficos de Fortaleza (InstancedMesh + GLBs PBR orientados corretamente)
  const landmarks = buildFortalezaLandmarks({ group, circuit, models, track });

  // Obstáculos físicos de pista, balizadores AMC e gradis de borda da prova
  const courseObstacles = buildCourseObstacles3D({ group, circuit, track });

  // Vida Urbana Costeira (trânsito nas faixas sul, banhistas/corredores, torcedores e aves marinhas)
  const life = createRaceLife({ group, circuit, models, track });

  function updateSkyVertexColors(preset) {
    const cTop = new THREE.Color(preset.skyTop);
    const cMid = new THREE.Color(preset.skyMid);
    const cHor = new THREE.Color(preset.skyHorizon);
    const cWest = new THREE.Color(preset.skyWestGlow);
    const sunDir = new THREE.Vector3(...preset.sunDirOffset).normalize();
    const tmp = new THREE.Color();
    const vDir = new THREE.Vector3();

    for (let i = 0; i < skyPos.count; i++) {
      vDir.set(skyPos.getX(i), skyPos.getY(i), skyPos.getZ(i)).normalize();
      const k = Math.max(0, Math.min(1, vDir.y));
      if (k < 0.20) {
        tmp.copy(cHor).lerp(cMid, k / 0.20);
      } else {
        tmp.copy(cMid).lerp(cTop, Math.pow((k - 0.20) / 0.80, 0.68));
      }
      // Brilho azimutal cálido na direção do sol (Oeste / Praia de Iracema no pôr do sol)
      const azGlow = Math.pow(Math.max(0, vDir.dot(sunDir)), 5) * (1 - k * 0.65);
      tmp.lerp(cWest, Math.min(0.68, azGlow * 0.85));
      skyCols[i * 3] = tmp.r;
      skyCols[i * 3 + 1] = tmp.g;
      skyCols[i * 3 + 2] = tmp.b;
    }
    skyGeo.attributes.color.needsUpdate = true;
  }

  let currentPreset = TIME_OF_DAY_PRESETS[initialTimeOfDay] || TIME_OF_DAY_PRESETS.sunset;

  function setTimeOfDay(presetId) {
    const p = TIME_OF_DAY_PRESETS[presetId] || TIME_OF_DAY_PRESETS.sunset;
    currentPreset = p;
    updateSkyVertexColors(p);

    scene.fog.color.set(p.fogColor);
    scene.fog.near = p.fogNear;
    scene.fog.far = p.fogFar;

    waterMat.color.set(p.waterColor);
    waterMat.roughness = p.waterRoughness;
    waterMat.metalness = p.waterMetalness;
    horizonSeaMat.color.set(p.waterColor);

    sandMat.color.set(p.sandTint);
    wetSandMat.color.set(p.wetSandColor);
    groundMat.color.set(p.groundColor);

    sunCoreMat.color.set(p.sunDiscColor);
    sunHaloMat.color.set(p.skyHorizon);
    sunHaloMat.opacity = p.id === 'day' ? 0.16 : 0.32;

    cloudMat.color.set(p.cloudColor);
    cloudMat.opacity = p.cloudOpacity;
    starMat.opacity = p.starsOpacity;

    landmarks.setNightMode?.(p.nightLightsOn);
    return p;
  }

  setTimeOfDay(initialTimeOfDay);

  let waveClock = 0;
  let trafficSteppedThisFrame = false;
  return {
    setTimeOfDay,
    getTimeOfDay: () => currentPreset,
    stepTraffic(dt, playerS = 0) {
      life.update(dt, playerS);
      trafficSteppedThisFrame = true;
    },
    update(dt, camPos, lifeCtx = {}) {
      waveClock += dt;
      const pS = lifeCtx.playerS ?? 0;

      // Culling espacial amplo para horizonte contínuo sem popping
      for (let i = 0; i < chunks.length; i++) {
        const dS = chunks[i].userData.centerS - pS;
        chunks[i].visible = dS > -220 && dS < 760;
      }

      skyMesh.position.copy(camPos);
      stars.position.copy(camPos);
      cloudGroup.position.set(camPos.x, 0, camPos.z);
      cloudGroup.rotation.y += dt * 0.004;
      sunDiscGroup.position.set(
        camPos.x + currentPreset.sunDiscPos[0],
        currentPreset.sunDiscPos[1],
        camPos.z + currentPreset.sunDiscPos[2]
      );

      waterTex.map.offset.x += dt * 0.026;
      waterTex.map.offset.y += dt * 0.018;
      waterTex.bumpMap.offset.copy(waterTex.map.offset);

      // Movimento rítmico da espuma das ondas cearenses na areia molhada
      foamMat.opacity = 0.46 + Math.sin(waveClock * 2.1) * 0.16;
      foamOuterMat.opacity = 0.24 + Math.cos(waveClock * 1.7 + 1.1) * 0.10;

      landmarks.update(dt, camPos);
      courseObstacles.update(dt);
      if (!trafficSteppedThisFrame) {
        life.update(dt, pS, lifeCtx.playerV ?? 0, Boolean(lifeCtx.isSprinting), camPos, lifeCtx.camLook);
      }
      trafficSteppedThisFrame = false;
    },
    getStaticObstacles: () => courseObstacles.obstacles,
    getTrafficColliders: () => life.getTrafficColliders(),
    notifyCollisionVisual(hit) {
      if (!hit?.obstacleId) return;
      courseObstacles.notifyObstacleHit(hit.obstacleId, hit.normalS, hit.normalLane, hit.intensity);
      life.notifyVehicleHit(hit.obstacleId, hit.normalS, hit.normalLane, hit.intensity);
    },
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
