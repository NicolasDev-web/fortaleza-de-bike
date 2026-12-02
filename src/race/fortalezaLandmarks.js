import * as THREE from 'three';
import { ROAD_HALF_WIDTH } from './racePhysics.js';
import { cloneModelWithTint, createInstancedModelBatch, extractSubModel } from './modelLoader.js';

const SAIL_COLORS = ['#f7f8fa', '#dc3c35', '#1d6bc8', '#eead2b', '#1fa68c', '#ea6e34'];
const FACADE_SOLAR_TINTS = ['#ffffff', '#fff6e6', '#f7e9d2', '#eef3f7'];
const UMBRELLA_COLORS = ['#f5f1e6', '#e86838', '#228b78', '#2a75b8', '#ecc039'];

export function isClearOfTrack(circuit, x, z, minDist = 6.8) {
  const minD2 = minDist * minDist;
  const samples = circuit.samples;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i].pos;
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < minD2) return false;
  }
  return true;
}

function isNearCrossStreet(circuit, s, extraMargin = 4.0) {
  for (const st of circuit.crossStreets || []) {
    if (Math.abs(s - st.s) < st.width * 0.5 + extraMargin) return true;
  }
  return false;
}

function makePlaceTransform(circuit, s, lateralOffset, y = 0) {
  const sm = circuit.sampleAtS(s);
  const pos = new THREE.Vector3(
    sm.pos.x + sm.right.x * lateralOffset,
    y,
    sm.pos.z + sm.right.z * lateralOffset
  );
  const yaw = Math.atan2(sm.tangent.x, sm.tangent.z);
  return { sm, pos, yaw };
}

function makeRoadSignTexture(title, subtitle = '') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c6b45';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#f2f6f4';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(title, 256, subtitle ? 74 : 96, 464);
  if (subtitle) {
    ctx.fillStyle = '#d8ede2';
    ctx.font = '600 23px system-ui, sans-serif';
    ctx.fillText(subtitle, 256, 128, 464);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Reconstrói os Espigões da Rui Barbosa (~210m) e Desembargador Moreira (~195m) em escala real,
 * atravessando integralmente a faixa de areia da engorda e avançando mar adentro com enrocamento,
 * passarela pavimentada, iluminação de píer e rotunda contemplativa do pôr do sol.
 */
function buildEspigao({ group, track, circuit, sCenter, length, labelTitle, labelSub, rockTransforms, bulbMaterials }) {
  const sm = circuit.sampleAtS(sCenter);
  const startLat = -(ROAD_HALF_WIDTH + sm.promenadeWidth - 0.6);
  const { pos, yaw } = makePlaceTransform(circuit, sCenter, startLat, 0);
  if (!isClearOfTrack(circuit, pos.x, pos.z, 9.0)) return;

  const pier = new THREE.Group();
  pier.position.copy(pos);
  pier.rotation.y = yaw;
  // Quando rot.y = atan2(tx, tz), o eixo local +X aponta exatamente para -right (MAR ADENTRO!)

  const rockMat = track(new THREE.MeshStandardMaterial({ color: '#4c4944', roughness: 0.90 }));
  const deckMat = track(new THREE.MeshStandardMaterial({ color: '#c8c2b6', roughness: 0.80 }));
  const borderMat = track(new THREE.MeshStandardMaterial({ color: '#dfdbd2', roughness: 0.75 }));
  const railMat = track(new THREE.MeshStandardMaterial({ color: '#2e363d', roughness: 0.45, metalness: 0.65 }));
  const foamRingMat = track(
    new THREE.MeshBasicMaterial({ color: '#eafaff', transparent: true, opacity: 0.44, depthWrite: false })
  );

  // Talude trapezoidal de granito avançando sobre o Atlântico
  const baseBottom = new THREE.Mesh(track(new THREE.BoxGeometry(length + 8, 1.5, 13.8)), rockMat);
  baseBottom.position.set(length * 0.5 + 2, -0.05, 0);
  const baseMid = new THREE.Mesh(track(new THREE.BoxGeometry(length + 4, 1.25, 9.6)), rockMat);
  baseMid.position.set(length * 0.5 + 1, 0.58, 0);
  const deck = new THREE.Mesh(track(new THREE.BoxGeometry(length, 0.34, 6.0)), deckMat);
  deck.position.set(length * 0.5, 1.32, 0);
  deck.receiveShadow = true;

  // Mirante circular na ponta oceânica do espigão (ponto clássico do pôr do sol em Fortaleza)
  const tipRock = new THREE.Mesh(track(new THREE.CylinderGeometry(10.5, 13.5, 1.8, 16)), rockMat);
  tipRock.position.set(length + 4.5, 0.25, 0);
  const tipDeck = new THREE.Mesh(track(new THREE.CylinderGeometry(8.2, 8.6, 0.38, 18)), deckMat);
  tipDeck.position.set(length + 4.5, 1.34, 0);
  const tipBench = new THREE.Mesh(track(new THREE.CylinderGeometry(3.2, 3.4, 0.48, 14)), borderMat);
  tipBench.position.set(length + 4.5, 1.72, 0);

  // Espuma branca de arrebentação contornando o trecho submerso do espigão
  const waterStart = Math.max(38, sm.beachWidth - 4);
  if (length > waterStart + 12) {
    const seaSpan = length - waterStart + 14;
    const surf = new THREE.Mesh(track(new THREE.PlaneGeometry(seaSpan, 18.5)), foamRingMat);
    surf.rotation.x = -Math.PI / 2;
    surf.position.set(waterStart + seaSpan * 0.5, -0.10, 0);
    pier.add(surf);
  }

  pier.add(baseBottom, baseMid, deck, tipRock, tipDeck, tipBench);

  // Registra blocos orgânicos de granito no batch global InstancedMesh (zero draw calls extras!)
  const upAxis = new THREE.Vector3(0, 1, 0);
  const seaDir = new THREE.Vector3(-sm.right.x, 0, -sm.right.z);
  const tangDir = sm.tangent;
  for (let x = 10; x < length + 6; x += 9.5) {
    for (const z of [-5.8, 5.8]) {
      const wx = pos.x + seaDir.x * x + tangDir.x * z;
      const wz = pos.z + seaDir.z * x + tangDir.z * z;
      const q = new THREE.Quaternion().setFromAxisAngle(upAxis, yaw + (x * 0.37 + z));
      const sc = 1.45 + ((Math.round(x) * 7) % 5) * 0.25;
      rockTransforms.push({
        position: new THREE.Vector3(wx, 0.05, wz),
        quaternion: q,
        scale: new THREE.Vector3(sc, sc * 0.88, sc),
      });
    }
  }

  // Guarda-corpo metálico e postes duplos ao longo da passarela
  const postGeo = track(new THREE.CylinderGeometry(0.08, 0.1, 2.5, 6));
  const bulbGeo = track(new THREE.SphereGeometry(0.19, 8, 6));
  for (let x = 12; x <= length; x += 18) {
    for (const z of [-2.75, 2.75]) {
      const p = new THREE.Mesh(postGeo, railMat);
      p.position.set(x, 2.55, z);
      const b = new THREE.Mesh(bulbGeo, bulbMaterials.pierLampMat);
      b.position.set(x, 3.88, z);
      pier.add(p, b);
    }
  }
  const railL = new THREE.Mesh(track(new THREE.BoxGeometry(length, 0.08, 0.08)), railMat);
  railL.position.set(length * 0.5, 2.38, -2.75);
  const railR = railL.clone();
  railR.position.z = 2.75;
  pier.add(railL, railR);

  group.add(pier);

  // Placa turística bem posicionada no calçadão (fora da ciclovia, legível de frente)
  if (labelTitle) {
    const signPos = makePlaceTransform(circuit, Math.max(46, sCenter - 16), -(ROAD_HALF_WIDTH + 2.35), 0);
    if (isClearOfTrack(circuit, signPos.pos.x, signPos.pos.z, 6.8)) {
      const signGroup = new THREE.Group();
      signGroup.position.copy(signPos.pos);
      signGroup.rotation.y = signPos.yaw;
      const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.06, 2.65, 6)), railMat);
      pole.position.y = 1.32;
      const board = new THREE.Mesh(
        track(new THREE.BoxGeometry(2.15, 0.82, 0.08)),
        track(new THREE.MeshBasicMaterial({ map: track(makeRoadSignTexture(labelTitle, labelSub)) }))
      );
      board.position.set(-0.55, 2.42, 0);
      board.rotation.y = Math.PI * 0.12; // Face frontal voltada diretamente para quem vem pedalando (-tangent)
      signGroup.add(pole, board);
      group.add(signGroup);
    }
  }
}

/**
 * Reconstrói o Jardim Japonês Jusaku Fujita em sua coordenada real (-3.7254, -38.4909)
 * com portal Torii vermelho, ponte curva Soribashi sobre espelho d'água, lanternas Tōrō e muros baixos.
 */
function buildJardimJapones(group, track, circuit, sCenter) {
  const sm = circuit.sampleAtS(sCenter);
  const latCenter = -(ROAD_HALF_WIDTH + sm.promenadeWidth * 0.56);
  const { pos, yaw } = makePlaceTransform(circuit, sCenter, latCenter, 0.09);
  if (!isClearOfTrack(circuit, pos.x, pos.z, 7.2)) return;

  const jj = new THREE.Group();
  jj.position.copy(pos);
  jj.rotation.y = yaw;

  const gravelMat = track(new THREE.MeshStandardMaterial({ color: '#ddd7cb', roughness: 0.90 }));
  const wallMat = track(new THREE.MeshStandardMaterial({ color: '#f0ece2', roughness: 0.78 }));
  const roofDarkMat = track(new THREE.MeshStandardMaterial({ color: '#282d33', roughness: 0.55 }));
  const redMat = track(new THREE.MeshStandardMaterial({ color: '#bc2c22', roughness: 0.48 }));
  const woodMat = track(new THREE.MeshStandardMaterial({ color: '#6e3f26', roughness: 0.72 }));
  const pondMat = track(new THREE.MeshStandardMaterial({ color: '#147d78', roughness: 0.12, metalness: 0.25 }));
  const stoneMat = track(new THREE.MeshStandardMaterial({ color: '#9a968e', roughness: 0.85 }));
  const lanternGlowMat = track(
    new THREE.MeshStandardMaterial({ color: '#ffe6b0', emissive: '#ffae42', emissiveIntensity: 0.85 })
  );
  const blossomMat = track(new THREE.MeshStandardMaterial({ color: '#2a6e3f', roughness: 0.76 }));

  // Base de pedrisco zen + mureta oriental com telha escura ao fundo (+X = lado mar)
  const pad = new THREE.Mesh(track(new THREE.BoxGeometry(9.2, 0.14, 28.0)), gravelMat);
  pad.position.set(0, 0.07, 0);
  pad.receiveShadow = true;
  jj.add(pad);

  const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 1.45, 27.6)), wallMat);
  backWall.position.set(4.35, 0.80, 0);
  const backCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.18, 28.0)), roofDarkMat);
  backCap.position.set(4.35, 1.58, 0);
  jj.add(backWall, backCap);

  // Espelho d'água central + Ponte arqueada vermelha (Soribashi)
  const pond = new THREE.Mesh(track(new THREE.CylinderGeometry(4.2, 4.2, 0.08, 18)), pondMat);
  pond.scale.set(0.68, 1, 1.85);
  pond.position.set(0.6, 0.14, 1.5);
  jj.add(pond);

  for (let i = -4; i <= 4; i++) {
    const u = i / 4;
    const archY = 0.26 + (1 - u * u) * 0.78;
    const stepDeck = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 0.10, 0.85)), redMat);
    stepDeck.position.set(0.6, archY, 1.5 + i * 0.86);
    stepDeck.rotation.x = u * 0.28;
    jj.add(stepDeck);
  }
  for (const xOff of [-0.15, 1.35]) {
    for (const zPost of [-1.8, 0.0, 1.8, 3.6, 4.8]) {
      const u = (zPost - 1.5) / 3.5;
      const py = 0.30 + Math.max(0, 1 - u * u) * 0.75;
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.75, 6)), redMat);
      post.position.set(xOff, py + 0.35, zPost);
      jj.add(post);
    }
  }

  // Portal Torii tradicional voltado para a ciclovia/calçadão (-X local = +right = ciclovia!)
  const colGeo = track(new THREE.CylinderGeometry(0.18, 0.22, 4.2, 10));
  const cL = new THREE.Mesh(colGeo, redMat);
  cL.position.set(-3.4, 2.15, -6.2);
  const cR = new THREE.Mesh(colGeo, redMat);
  cR.position.set(-3.4, 2.15, -1.2);
  const kasagi = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.32, 7.2)), redMat);
  kasagi.position.set(-3.4, 4.25, -3.7);
  const kasagiTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 0.16, 7.6)), roofDarkMat);
  kasagiTop.position.set(-3.4, 4.46, -3.7);
  const nuki = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.20, 5.8)), woodMat);
  nuki.position.set(-3.4, 3.38, -3.7);
  jj.add(cL, cR, kasagi, kasagiTop, nuki);

  // Lanternas japonesas de pedra (Tōrō) e arbustos podados
  for (const lz of [-9.5, 8.8]) {
    const ped = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.30, 0.95, 6)), stoneMat);
    ped.position.set(-2.2, 0.55, lz);
    const box = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.36, 0.36)), lanternGlowMat);
    box.position.set(-2.2, 1.20, lz);
    const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.46, 0.28, 6)), stoneMat);
    cap.position.set(-2.2, 1.52, lz);
    jj.add(ped, box, cap);
  }
  for (const [bx, bz, r] of [[2.8, -8.5, 1.1], [2.9, 9.2, 1.25], [2.6, -2.5, 0.95]]) {
    const bush = new THREE.Mesh(track(new THREE.SphereGeometry(r, 10, 8)), blossomMat);
    bush.scale.set(1, 0.78, 1);
    bush.position.set(bx, r * 0.65, bz);
    jj.add(bush);
  }

  group.add(jj);
}

/**
 * Constrói a sede histórica do Clube Náutico Atlético Cearense na quadra sul frente ao Espigão da Des. Moreira
 * e as Torres Gêmeas contemporâneas espelhadas estilo Landscape Beira-Mar na reta final.
 * Nota geométrica verificada: com `rotation.y = yaw`, o eixo local `+X` aponta para `-right` (frente para a avenida e o mar!).
 */
function buildIconicMeirelesArchitecture({ registerToChunk, track, circuit, geo }) {
  // 1) Sede social e esportiva do Clube Náutico Atlético Cearense (fachada neoclássica alva e azul-marinho voltada para +X = avenida)
  {
    const sNautico = Math.max(1390, geo.clubeNautico.s - 22);
    const { pos, yaw } = makePlaceTransform(circuit, sNautico, 22.8, 0);
    if (isClearOfTrack(circuit, pos.x, pos.z, 15)) {
      const club = new THREE.Group();
      club.position.copy(pos);
      club.rotation.y = yaw;

      const whiteMat = track(new THREE.MeshStandardMaterial({ color: '#f5f4ef', roughness: 0.62 }));
      const navyMat = track(new THREE.MeshStandardMaterial({ color: '#163d6b', roughness: 0.48 }));
      const glassMat = track(new THREE.MeshStandardMaterial({ color: '#28648a', roughness: 0.14, metalness: 0.35 }));
      const courtMat = track(new THREE.MeshStandardMaterial({ color: '#1e7a56', roughness: 0.80 }));

      const hall = new THREE.Mesh(track(new THREE.BoxGeometry(15.5, 9.2, 30.0)), whiteMat);
      hall.position.set(-2.0, 4.6, 0);
      hall.receiveShadow = true;
      const frieze = new THREE.Mesh(track(new THREE.BoxGeometry(16.2, 1.35, 30.6)), navyMat);
      frieze.position.set(-2.0, 8.9, 0);
      const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(4.8, 0.45, 12.4)), navyMat);
      canopy.position.set(6.8, 4.4, 0);
      const glassFront = new THREE.Mesh(track(new THREE.BoxGeometry(0.25, 6.4, 22.0)), glassMat);
      glassFront.position.set(5.78, 3.6, 0);

      // Colunata frontal voltada para a Av. Beira-Mar (+X)
      const colGeo = track(new THREE.CylinderGeometry(0.26, 0.28, 8.2, 10));
      for (let z = -12; z <= 12; z += 4) {
        const col = new THREE.Mesh(colGeo, whiteMat);
        col.position.set(6.15, 4.1, z);
        club.add(col);
      }

      const court = new THREE.Mesh(track(new THREE.BoxGeometry(11.0, 0.12, 16.0)), courtMat);
      court.position.set(8.2, 0.08, -22.5);
      club.add(hall, frieze, canopy, glassFront, court);
      registerToChunk(sNautico, club);
    }
  }

  // 2) Complexo Contemporâneo de Torres Gêmeas Esbeltas "Landscape Beira-Mar" (fachada envidraçada voltada para +X = avenida/mar)
  {
    const sLand = Math.min(circuit.length - 105, geo.landscapeBeiraMar.s - 25);
    const { pos, yaw } = makePlaceTransform(circuit, sLand, 25.5, 0);
    if (isClearOfTrack(circuit, pos.x, pos.z, 16)) {
      const complex = new THREE.Group();
      complex.position.copy(pos);
      complex.rotation.y = yaw;

      const whiteSlabMat = track(new THREE.MeshStandardMaterial({ color: '#f7f8fa', roughness: 0.42 }));
      const coastalGlassMat = track(
        new THREE.MeshStandardMaterial({ color: '#1b6d86', roughness: 0.09, metalness: 0.48 })
      );
      const goldAccentMat = track(
        new THREE.MeshStandardMaterial({ color: '#cfa358', roughness: 0.32, metalness: 0.55 })
      );

      // Pódio elevado panorâmico voltado para +X (avenida/mar)
      const podium = new THREE.Mesh(track(new THREE.BoxGeometry(15.5, 5.6, 36.0)), whiteSlabMat);
      podium.position.set(-2.2, 2.8, 0);
      const podiumGlass = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 3.9, 32.5)), coastalGlassMat);
      podiumGlass.position.set(5.65, 2.85, 0);
      const marquee = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.32, 14.0)), goldAccentMat);
      marquee.position.set(6.8, 4.4, 0);
      complex.add(podium, podiumGlass, marquee);

      for (const [zOff, hTower] of [[-9.6, 54.0], [9.6, 49.5]]) {
        const core = new THREE.Mesh(track(new THREE.BoxGeometry(12.6, hTower, 13.4)), coastalGlassMat);
        core.position.set(-2.0, 5.6 + hTower * 0.5, zOff);
        complex.add(core);

        for (let y = 8.4; y <= 5.6 + hTower; y += 3.1) {
          const slab = new THREE.Mesh(track(new THREE.BoxGeometry(14.2, 0.24, 14.8)), whiteSlabMat);
          slab.position.set(-1.6, y, zOff);
          complex.add(slab);
        }
        const crown = new THREE.Mesh(track(new THREE.BoxGeometry(10.4, 2.8, 11.0)), goldAccentMat);
        crown.position.set(-2.0, 5.6 + hTower + 1.4, zOff);
        complex.add(crown);
      }

      registerToChunk(sLand, complex);
    }
  }
}

/**
 * Quadras de areia (Beach Tennis / Vôlei de Praia) e guarda-sóis coloridos ao longo da Engorda da Nova Beira-Mar.
 */
function buildBeachCourtsAndUmbrellas({ group, track, circuit }) {
  const postMat = track(new THREE.MeshStandardMaterial({ color: '#2b3238', metalness: 0.5, roughness: 0.45 }));
  const netMat = track(
    new THREE.MeshStandardMaterial({ color: '#eef2f5', transparent: true, opacity: 0.62, side: THREE.DoubleSide })
  );
  const tapeMat = track(new THREE.MeshBasicMaterial({ color: '#f5a623' }));
  const poleGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 2.45, 6));
  const netGeo = track(new THREE.PlaneGeometry(8.2, 0.95));
  const topBandGeo = track(new THREE.BoxGeometry(8.25, 0.08, 0.04));

  for (const s of [430, 650, 870, 1080, 1290]) {
    const sm = circuit.sampleAtS(s);
    const lat = -(ROAD_HALF_WIDTH + sm.promenadeWidth + 15.5);
    const { pos, yaw } = makePlaceTransform(circuit, s, lat, 0.02);
    const court = new THREE.Group();
    court.position.copy(pos);
    court.rotation.y = yaw;

    // Fitas de marcação na areia (16m x 8m)
    const lineLong = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 0.02, 0.08)), tapeMat);
    const l1 = lineLong.clone();
    l1.position.set(0, 0.02, -7.8);
    const l2 = lineLong.clone();
    l2.position.set(0, 0.02, 7.8);
    const lineSide = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.02, 15.6)), tapeMat);
    const s1 = lineSide.clone();
    s1.position.set(-4.1, 0.02, 0);
    const s2 = lineSide.clone();
    s2.position.set(4.1, 0.02, 0);

    const pL = new THREE.Mesh(poleGeo, postMat);
    pL.position.set(-4.15, 1.22, 0);
    const pR = new THREE.Mesh(poleGeo, postMat);
    pR.position.set(4.15, 1.22, 0);
    const net = new THREE.Mesh(netGeo, netMat);
    net.position.set(0, 1.85, 0);
    const band = new THREE.Mesh(topBandGeo, track(new THREE.MeshBasicMaterial({ color: '#ffffff' })));
    band.position.set(0, 2.32, 0);

    court.add(l1, l2, s1, s2, pL, pR, net, band);
    group.add(court);
  }

  // Guarda-sóis praianos na faixa de areia perto da água
  const umbStickGeo = track(new THREE.CylinderGeometry(0.03, 0.03, 2.15, 6));
  const umbCanopyGeo = track(new THREE.ConeGeometry(1.55, 0.52, 8));
  const umbMats = UMBRELLA_COLORS.map((c) =>
    track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.68, side: THREE.DoubleSide }))
  );

  for (let s = 220; s < circuit.length - 120; s += 95) {
    if (Math.abs(s - circuit.geoRefs.espigaoDesMoreira.s) < 35) continue;
    const sm = circuit.sampleAtS(s);
    const lat = -(ROAD_HALF_WIDTH + sm.promenadeWidth + sm.beachWidth * 0.62);
    const { pos, yaw } = makePlaceTransform(circuit, s, lat, -0.01);
    const ug = new THREE.Group();
    ug.position.copy(pos);
    ug.rotation.y = yaw + (s % 5) * 0.4;
    const stick = new THREE.Mesh(umbStickGeo, postMat);
    stick.position.y = 1.05;
    const canopy = new THREE.Mesh(umbCanopyGeo, umbMats[Math.floor(s / 95) % umbMats.length]);
    canopy.position.y = 2.12;
    ug.add(stick, canopy);
    group.add(ug);
  }
}

/**
 * Constrói toda a arquitetura, monumentos, mobiliário urbano, vegetação e marcos
 * georreferenciados de Fortaleza com InstancedMesh e orientação física verificada.
 */
export function buildFortalezaLandmarks({ group, circuit, models, track }) {
  const registerToChunk = group.userData.registerToChunk || ((_s, obj) => group.add(obj));
  const geo = circuit.geoRefs;
  const upAxis = new THREE.Vector3(0, 1, 0);

  const propPoste = extractSubModel(models?.mobiliario, 'Prop_PosteOrla');
  const propBanco = extractSubModel(models?.mobiliario, 'Prop_BancoOrla');
  const propAcademia = extractSubModel(models?.mobiliario, 'Prop_Academia');
  const propRocha = extractSubModel(models?.mobiliario, 'Prop_RochaEspigao');

  const pierLampMat = track(
    new THREE.MeshStandardMaterial({ color: '#ffe6b5', emissive: '#ffae42', emissiveIntensity: 0.45, roughness: 0.3 })
  );

  // Pré-gera variantes cromáticas solares para fachadas do Meireles (evita concreto cinza repetitivo)
  function makeTintedBuildingPool(baseModel) {
    if (!baseModel) return [];
    return FACADE_SOLAR_TINTS.map((hex) => {
      const variant = baseModel.clone(true);
      const tint = new THREE.Color(hex);
      variant.traverse((obj) => {
        if (obj.isMesh && obj.material && obj.material.name === 'FachadaMeireles') {
          obj.material = track(obj.material.clone());
          obj.material.color.copy(tint);
          obj.material.roughness = 0.48;
        }
      });
      return variant;
    });
  }

  const luxoVariants = makeTintedBuildingPool(models?.edificio);
  const var2Variants = makeTintedBuildingPool(models?.edificioVar2);

  // 1) Skyline Atlântico do Meireles (1ª fileira via InstancedMesh PBR + 2ª fileira LOD2 ultraleve de 1 draw call!)
  const luxoBuckets = luxoVariants.map(() => []);
  const var2Buckets = var2Variants.map(() => []);
  const hotelBucket = [];
  const secondRowTransforms = [];

  for (let s = 88; s < circuit.length - 55; s += 31) {
    if (isNearCrossStreet(circuit, s, 6.5)) continue;
    if (Math.abs(s - (geo.clubeNautico.s - 22)) < 26) continue;
    if (Math.abs(s - (geo.landscapeBeiraMar.s - 25)) < 28) continue;

    const idx = Math.floor(s / 31);
    const latOff = 22.4 + ((idx % 3) * 1.6);
    const { pos, yaw } = makePlaceTransform(circuit, s, latOff, 0);
    if (!isClearOfTrack(circuit, pos.x, pos.z, 15.5)) continue;

    const nearSeara = Math.abs(s - geo.searaHotel.s) < 24 || Math.abs(s - geo.hotelMareiro.s) < 24;
    const scXZ = nearSeara ? 1.12 : 0.94 + ((idx * 17) % 5) * 0.04;
    const scY = 0.92 + ((idx * 13) % 6) * 0.055;
    const tf = {
      position: pos,
      quaternion: new THREE.Quaternion().setFromAxisAngle(upAxis, yaw - Math.PI / 2),
      scale: new THREE.Vector3(scXZ, scY, scXZ),
    };

    if ((nearSeara || (s > 360 && idx % 3 === 1)) && models?.hotel) {
      hotelBucket.push(tf);
    } else if (idx % 2 === 0 && luxoBuckets.length) {
      luxoBuckets[idx % luxoBuckets.length].push(tf);
    } else if (var2Buckets.length) {
      var2Buckets[idx % var2Buckets.length].push(tf);
    }

    // 2ª fileira urbana LOD2 (+54m) para profundidade de skyline com custo < 400 triângulos totais!
    if (idx % 2 === 0) {
      const { pos: bPos, yaw: bYaw } = makePlaceTransform(circuit, s + 14, 54 + (idx % 3) * 5, 0);
      if (isClearOfTrack(circuit, bPos.x, bPos.z, 30)) {
        const hLod = 30 + ((idx * 11) % 5) * 5.5;
        secondRowTransforms.push({
          position: new THREE.Vector3(bPos.x, hLod * 0.5, bPos.z),
          quaternion: new THREE.Quaternion().setFromAxisAngle(upAxis, bYaw),
          scale: new THREE.Vector3(14.5, hLod, 15.5),
        });
      }
    }
  }

  luxoVariants.forEach((tpl, i) => {
    const batch = createInstancedModelBatch(tpl, luxoBuckets[i], { castShadow: false });
    if (batch) group.add(batch);
  });
  var2Variants.forEach((tpl, i) => {
    const batch = createInstancedModelBatch(tpl, var2Buckets[i], { castShadow: false });
    if (batch) group.add(batch);
  });
  if (models?.hotel && hotelBucket.length) {
    const batch = createInstancedModelBatch(models.hotel, hotelBucket, { castShadow: false });
    if (batch) group.add(batch);
  }
  if (secondRowTransforms.length) {
    const lod2Geo = track(new THREE.BoxGeometry(1, 1, 1));
    const lod2Mat = track(new THREE.MeshStandardMaterial({ color: '#e6dfd3', roughness: 0.72 }));
    const lod2Inst = new THREE.InstancedMesh(lod2Geo, lod2Mat, secondRowTransforms.length);
    const m4 = new THREE.Matrix4();
    secondRowTransforms.forEach((t, idx) => {
      m4.compose(t.position, t.quaternion, t.scale);
      lod2Inst.setMatrixAt(idx, m4);
    });
    group.add(lod2Inst);
  }

  // Marcos arquitetônicos específicos do Meireles (Clube Náutico + Torres Landscape)
  buildIconicMeirelesArchitecture({ registerToChunk, track, circuit, geo });

  // Quadras de Beach Tennis / Vôlei e guarda-sóis no Aterro da Nova Beira-Mar
  buildBeachCourtsAndUmbrellas({ group, track, circuit });

  // 2) Coqueiral Cearense via InstancedMesh (5 draw calls totais em vez de ~900!)
  const palmTransforms = [];
  for (let s = 36; s < circuit.length - 24; s += 16) {
    if (Math.abs(s - 78) < 14) continue;
    if (Math.abs(s - geo.espigaoDesMoreira.s) < 16) continue;
    if (s >= geo.feirinha.s - 35 && s <= geo.feirinha.s + 95) continue;
    if (Math.abs(s - geo.jardimJapones.s) < 20) continue;

    const sm = circuit.sampleAtS(s);
    // Fileira costeira na borda do calçadão junto à praia
    const offSea = -(ROAD_HALF_WIDTH + sm.promenadeWidth - 1.1);
    const { pos: pSea, yaw: ySea } = makePlaceTransform(circuit, s, offSea, 0.05);
    if (isClearOfTrack(circuit, pSea.x, pSea.z, 7.6)) {
      const sc = 0.90 + ((Math.floor(s) * 7) % 6) * 0.05;
      palmTransforms.push({
        position: pSea,
        quaternion: new THREE.Quaternion().setFromAxisAngle(upAxis, ySea + ((s * 0.13) % 1.2) - 0.6),
        scale: new THREE.Vector3(sc, sc, sc),
      });
    }

    // Coqueiros nos jardins dos edifícios no lado sul (fora das ruas transversais)
    if (Math.floor(s) % 32 === 0 && !isNearCrossStreet(circuit, s + 5, 5.0)) {
      const { pos: pLand, yaw: yLand } = makePlaceTransform(circuit, s + 5, 11.2, 0.05);
      if (isClearOfTrack(circuit, pLand.x, pLand.z, 8.2)) {
        const scL = 0.92 + ((Math.floor(s) * 11) % 4) * 0.05;
        palmTransforms.push({
          position: pLand,
          quaternion: new THREE.Quaternion().setFromAxisAngle(upAxis, yLand + Math.PI + ((s * 0.19) % 0.8) - 0.4),
          scale: new THREE.Vector3(scL, scL, scL),
        });
      }
    }
  }
  const palmBatch = createInstancedModelBatch(models?.coqueiro, palmTransforms, {
    castShadow: true,
    receiveShadow: true,
  });
  if (palmBatch) group.add(palmBatch);

  // 3) Quiosques Padronizados SEINF assentados SOBRE O CALÇADÃO e VOLTADOS PARA A CICLOVIA (+right -> yaw + PI/2!)
  if (models?.quiosque) {
    const kioskSlots = [235, 485, 735, 985, 1245, 1415];
    for (const s of kioskSlots) {
      const sm = circuit.sampleAtS(s);
      const lat = -(ROAD_HALF_WIDTH + sm.promenadeWidth - 4.4);
      const { pos, yaw } = makePlaceTransform(circuit, s, lat, 0.09);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 9.2)) continue;
      const q = models.quiosque.clone(true);
      q.position.copy(pos);
      // CORREÇÃO CRÍTICA: yaw + Math.PI / 2 orienta a frente (+Y Blender -> -Z glTF) para +right (calçadão/ciclovia)!
      q.rotation.y = yaw + Math.PI / 2;
      registerToChunk(s, q);
    }
  }

  // Bancos e Postes Modernos da Nova Beira-Mar em InstancedMesh
  const benchTransforms = [];
  for (let s = 95; s < circuit.length - 60; s += 68) {
    if (s >= geo.feirinha.s - 30 && s <= geo.feirinha.s + 90) continue;
    const sm = circuit.sampleAtS(s);
    const lat = -(ROAD_HALF_WIDTH + sm.promenadeWidth * 0.48);
    const { pos, yaw } = makePlaceTransform(circuit, s, lat, 0.09);
    if (!isClearOfTrack(circuit, pos.x, pos.z, 7.0)) continue;
    benchTransforms.push({
      position: pos,
      quaternion: new THREE.Quaternion().setFromAxisAngle(upAxis, yaw - Math.PI / 2), // Sentado olhando para o mar!
      scale: new THREE.Vector3(1, 1, 1),
    });
  }
  const benchBatch = createInstancedModelBatch(propBanco, benchTransforms, { castShadow: false });
  if (benchBatch) group.add(benchBatch);

  if (propAcademia) {
    for (const s of [355, 860, 1345]) {
      const sm = circuit.sampleAtS(s);
      const lat = -(ROAD_HALF_WIDTH + sm.promenadeWidth - 3.6);
      const { pos, yaw } = makePlaceTransform(circuit, s, lat, 0.09);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 8.2)) continue;
      const ac = propAcademia.clone(true);
      ac.position.copy(pos);
      ac.rotation.y = yaw;
      registerToChunk(s, ac);
    }
  }

  // Postes curvos sem fiação aérea (nos dois lados: junto ao calçadão e na calçada sul)
  const poleTransforms = [];
  for (let s = 26; s < circuit.length - 24; s += 32) {
    if (!isNearCrossStreet(circuit, s, 3.5)) {
      const { pos: pSouth, yaw: ySouth } = makePlaceTransform(circuit, s, ROAD_HALF_WIDTH + 1.35, 0.08);
      if (isClearOfTrack(circuit, pSouth.x, pSouth.z, 6.2)) {
        poleTransforms.push({
          position: pSouth,
          quaternion: new THREE.Quaternion().setFromAxisAngle(upAxis, ySouth - Math.PI / 2),
          scale: new THREE.Vector3(1, 1, 1),
        });
      }
    }
    if (Math.floor(s / 32) % 2 === 0) {
      const { pos: pSea, yaw: ySea } = makePlaceTransform(circuit, s + 12, -(ROAD_HALF_WIDTH + 0.85), 0.08);
      if (isClearOfTrack(circuit, pSea.x, pSea.z, 6.0)) {
        poleTransforms.push({
          position: pSea,
          quaternion: new THREE.Quaternion().setFromAxisAngle(upAxis, ySea + Math.PI / 2),
          scale: new THREE.Vector3(0.92, 0.92, 0.92),
        });
      }
    }
  }
  const poleBatch = createInstancedModelBatch(propPoste, poleTransforms, { castShadow: false });
  if (poleBatch) group.add(poleBatch);

  // Rochas de enrocamento costeiras na linha d'água leste (rumo à Volta da Jurema, sem invadir o calçadão!)
  const rockTransforms = [];
  for (let s = 1755; s < circuit.length - 12; s += 9.5) {
    const sm = circuit.sampleAtS(s);
    const lat = -(ROAD_HALF_WIDTH + sm.promenadeWidth + sm.beachWidth - 2.2);
    const { pos, yaw } = makePlaceTransform(circuit, s, lat, -0.16);
    const sc = 1.05 + (Math.floor(s) % 3) * 0.18;
    rockTransforms.push({
      position: pos,
      quaternion: new THREE.Quaternion().setFromAxisAngle(upAxis, yaw + s * 0.4),
      scale: new THREE.Vector3(sc, sc * 0.82, sc),
    });
  }

  // 4) Marcos Georreferenciados Oficiais de Fortaleza
  // 4a. Silhueta real da Ponte dos Ingleses a oeste (-3.71848, -38.51696) com pavilhões sobre estacas
  {
    const px = geo.ponteIngleses.x;
    const pz = geo.ponteIngleses.z;
    const ponte = new THREE.Group();
    ponte.position.set(px, 0, pz);
    const woodDeckMat = track(new THREE.MeshStandardMaterial({ color: '#634d3a', roughness: 0.85 }));
    const whitePavMat = track(new THREE.MeshStandardMaterial({ color: '#f0ede6', roughness: 0.65 }));
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(7.0, 0.8, 128)), woodDeckMat);
    deck.position.set(0, 2.2, -60);
    ponte.add(deck);
    for (const zPav of [-48, -96]) {
      const pav = new THREE.Mesh(track(new THREE.BoxGeometry(9.5, 4.2, 14)), whitePavMat);
      pav.position.set(0, 4.5, zPav);
      const roof = new THREE.Mesh(track(new THREE.ConeGeometry(8.5, 2.6, 4)), woodDeckMat);
      roof.rotation.y = Math.PI * 0.25;
      roof.position.set(0, 7.9, zPav);
      ponte.add(pav, roof);
    }
    group.add(ponte);
  }

  // 4b. Estátua de Iracema Guardiã (Zenon Barreto, 1996) + Espigão da Av. Rui Barbosa (~210m mar adentro!)
  if (models?.iracema) {
    const sIracema = 58;
    const { pos, yaw } = makePlaceTransform(circuit, sIracema, -(ROAD_HALF_WIDTH + 5.2), 0.09);
    if (isClearOfTrack(circuit, pos.x, pos.z, 8.2)) {
      const stat = models.iracema.clone(true);
      stat.position.copy(pos);
      stat.rotation.y = yaw; // Arco apontando para +X local = -right (Oceano Atlântico!)
      stat.scale.setScalar(1.12);
      group.add(stat);
    }
  }

  buildEspigao({
    group,
    track,
    circuit,
    sCenter: 82,
    length: 210,
    labelTitle: 'ESPIGÃO RUI BARBOSA',
    labelSub: 'Aterrinho · Praia de Iracema',
    rockTransforms,
    bulbMaterials: { pierLampMat },
  });

  // 4c. Espigão da Av. Des. Moreira / Píer Náutico (~195m mar adentro!)
  buildEspigao({
    group,
    track,
    circuit,
    sCenter: geo.espigaoDesMoreira.s,
    length: 195,
    labelTitle: 'ESPIGÃO DO NÁUTICO',
    labelSub: 'Av. Desembargador Moreira',
    rockTransforms,
    bulbMaterials: { pierLampMat },
  });

  // Batch único InstancedMesh para todas as rochas graníticas dos dois espigões e orla
  const rockBatch = createInstancedModelBatch(propRocha, rockTransforms, { castShadow: false });
  if (rockBatch) group.add(rockBatch);

  // 4d. Nova Feirinha da Beira-Mar (4 pavilhões de velas brancas tensionadas SOBRE a esplanada pavimentada e VOLTADOS para a ciclovia!)
  if (models?.feirinha) {
    const feirinhaBaseS = geo.feirinha.s - 12;
    for (let k = 0; k < 4; k++) {
      const fs = feirinhaBaseS + k * 25;
      const { pos, yaw } = makePlaceTransform(circuit, fs, -(ROAD_HALF_WIDTH + 9.8), 0.09);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 9.5)) continue;
      const pav = models.feirinha.clone(true);
      pav.position.copy(pos);
      // CORREÇÃO CRÍTICA: yaw + Math.PI / 2 volta os boxes iluminados para +right (passeio e ciclovia)
      pav.rotation.y = yaw + Math.PI / 2;
      registerToChunk(fs, pav);
    }
  }

  // 4e. Jardim Japonês Jusaku Fujita na coordenada real (-3.7254, -38.4909), posicionado 68m antes do pórtico final para apreciação plena!
  buildJardimJapones(group, track, circuit, Math.min(circuit.length - 68, geo.jardimJapones.s - 24));

  // 4f. Horizonte Leste Real: Morro Santa Terezinha + Novo Farol do Mucuripe (71,1m branco)
  let beaconMat = null;
  if (models?.farol) {
    const fx = geo.novoFarolMucuripe.x;
    const fz = geo.novoFarolMucuripe.z;
    const hillMat = track(new THREE.MeshStandardMaterial({ color: '#3b5241', roughness: 0.92 }));
    const hill = new THREE.Mesh(track(new THREE.ConeGeometry(130, 38, 16)), hillMat);
    hill.position.set(fx, 16, fz);
    group.add(hill);

    const farol = models.farol.clone(true);
    farol.position.set(fx, 33, fz);
    farol.scale.setScalar(1.15);
    group.add(farol);

    const beaconPivot = new THREE.Group();
    beaconPivot.position.set(fx, 112, fz);
    const beamGeo = track(new THREE.ConeGeometry(9.0, 210, 14, 1, true));
    beamGeo.translate(0, -105, 0);
    beaconMat = track(
      new THREE.MeshBasicMaterial({
        color: '#fff2c2',
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const bA = new THREE.Mesh(beamGeo, beaconMat);
    bA.rotation.z = Math.PI / 2;
    beaconPivot.add(bA);
    group.add(beaconPivot);
    group.userData.beaconPivot = beaconPivot;
  }

  // 5) Jangadas Cearenses (.glb) com velas coloridas navegando no mar verde-esmeralda
  const animatedJangadas = [];
  if (models?.jangada) {
    const jangadaSpots = [
      { s: 185, lat: -115, water: true },
      { s: 410, lat: -135, water: true },
      { s: 690, lat: -148, water: true },
      { s: 980, lat: -132, water: true },
      { s: 1260, lat: -140, water: true },
      { s: 1440, lat: -66, water: false }, // Repousando na areia junto ao Espigão do Náutico
      { s: 1620, lat: -112, water: true },
      { s: 1790, lat: -98, water: true },
    ];
    jangadaSpots.forEach((sp, idx) => {
      const sm = circuit.sampleAtS(sp.s);
      const minSeaLat = -(ROAD_HALF_WIDTH + sm.promenadeWidth + sm.beachWidth + 24);
      const lat = sp.water ? Math.min(sp.lat, minSeaLat) : -(ROAD_HALF_WIDTH + sm.promenadeWidth + sm.beachWidth * 0.55);
      const { pos, yaw } = makePlaceTransform(circuit, sp.s, lat, sp.water ? -0.16 : 0.03);
      const jg = cloneModelWithTint(models.jangada, SAIL_COLORS[idx % SAIL_COLORS.length], 'Sail');
      jg.position.copy(pos);
      jg.rotation.y = yaw + 0.3 + (idx % 3) * 0.22;
      jg.scale.setScalar(1.22); // Leitura nítida da silhueta das velas latinas ao largo
      group.add(jg);
      if (sp.water) {
        animatedJangadas.push({ mesh: jg, baseY: pos.y, phase: idx * 1.35 });
      }
    });
  }

  let clock = 0;
  return {
    setNightMode(isNight) {
      pierLampMat.emissiveIntensity = isNight ? 1.35 : 0.35;
      if (beaconMat) {
        beaconMat.opacity = isNight ? 0.18 : 0.04;
      }
    },
    update(dt) {
      clock += dt;
      if (group.userData.beaconPivot) {
        group.userData.beaconPivot.rotation.y += dt * 0.55;
      }
      for (const j of animatedJangadas) {
        j.mesh.position.y = j.baseY + Math.sin(clock * 1.45 + j.phase) * 0.09;
        j.mesh.rotation.z = Math.sin(clock * 1.15 + j.phase) * 0.04;
        j.mesh.rotation.x = Math.cos(clock * 0.95 + j.phase) * 0.03;
      }
    },
  };
}
