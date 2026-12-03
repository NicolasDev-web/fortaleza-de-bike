import * as THREE from 'three';
import { ROAD_HALF_WIDTH } from './racePhysics.js';

export const CORRIDOR_MIN_LANE = -4.92;
export const CORRIDOR_MAX_LANE = 4.82;
export const SEPARATOR_LANE = -1.90;
export const SEPARATOR_HALF_WIDTH = 0.14;

/**
 * Retorna true quando a posição longitudinal `s` cai dentro da abertura de um cruzamento
 * ou travessia elevada de pedestres (onde o meio-fio da ciclovia se abre).
 */
export function isInsideCrossStreetOpening(circuit, s, extraMargin = 0) {
  for (const st of circuit.crossStreets || []) {
    const halfGap = Math.max(4.6, st.width * 0.52) + extraMargin;
    if (Math.abs(s - st.s) <= halfGap) return true;
  }
  return false;
}

/**
 * Retorna true quando existe meio-fio físico separador da ciclovia em `s`.
 */
export function hasBikeLaneSeparatorAt(circuit, s) {
  if (s < 18 || s > circuit.length - 22) return false;
  const sm = circuit.sampleAtS(s);
  if (sm.infra !== 'v') return false;
  if (isInsideCrossStreetOpening(circuit, s, 0)) return false;
  return true;
}

/**
 * Gera a especificação determinística dos obstáculos estáticos do percurso no espaço `(s, lane)`.
 * Separada de WebGL/DOM para permitir execução idêntica em testes automatizados Node.js e no jogo.
 *
 * Regras de posicionamento:
 * - Sempre preserva corredor livre >= 2,20 m na ciclovia costeira (-4.95 .. -2.05).
 * - Na avenida, posiciona cavaletes nas ilhas de amortecimento (-1.22, +1.74, +4.52)
 *   para nunca interceptar as faixas dos veículos dinâmicos (+0.12 e +3.35).
 */
export function buildCourseObstacleSpec(circuit) {
  const L = circuit.length;
  const obstacles = [];
  let nextId = 1;

  const canPlaceAtS = (s, minClearFromStartEnd = 52) => {
    if (s < minClearFromStartEnd || s > L - 42) return false;
    return !isInsideCrossStreetOpening(circuit, s, 2.2);
  };

  // 1) Balizadores / Cones retrorrefletivos nas cabeceiras das aberturas do separador da ciclovia
  for (const st of circuit.crossStreets || []) {
    const halfGap = Math.max(4.6, st.width * 0.52);
    for (const sideS of [st.s - halfGap - 0.9, st.s + halfGap + 0.9]) {
      if (sideS < 48 || sideS > L - 28) continue;
      const sm = circuit.sampleAtS(sideS);
      if (sm.infra !== 'v') continue;
      obstacles.push({
        id: `cone_${nextId++}`,
        type: 'cone',
        label: 'balizador da ciclovia',
        s: sideS,
        lane: SEPARATOR_LANE,
        halfS: 0.24,
        halfLane: 0.24,
        cornerRadius: 0.24,
        height: 0.78,
      });
    }
  }

  // 2) Balizadores flexíveis delimitando a travessia compartilhada (s ≈ 1120..1230) e pontos de atenção
  const extraCones = [
    { s: 295, lane: -4.60, label: 'cone de sinalização' },
    { s: 625, lane: -2.32, label: 'cone da ciclovia' },
    { s: 915, lane: -4.60, label: 'cone de sinalização' },
    { s: 1122, lane: SEPARATOR_LANE, label: 'balizador AMC' },
    { s: 1152, lane: SEPARATOR_LANE, label: 'balizador AMC' },
    { s: 1188, lane: SEPARATOR_LANE, label: 'balizador AMC' },
    { s: 1228, lane: SEPARATOR_LANE, label: 'balizador AMC' },
    { s: 1385, lane: -2.32, label: 'cone da ciclovia' },
    { s: 1635, lane: -4.60, label: 'cone de sinalização' },
  ];

  for (const c of extraCones) {
    if (!canPlaceAtS(c.s, 60)) continue;
    obstacles.push({
      id: `cone_${nextId++}`,
      type: 'cone',
      label: c.label,
      s: c.s,
      lane: c.lane,
      halfS: 0.24,
      halfLane: 0.24,
      cornerRadius: 0.24,
      height: 0.78,
    });
  }

  // 3) Cavaletes bicolores AMC (laranja/branco com piscante âmbar) em ilhas de canalização e ombros largos
  const barrierCandidates = [
    { s: 215, lane: -1.24, halfLane: 0.54, label: 'cavalete AMC' },
    { s: 445, lane: -4.46, halfLane: 0.44, label: 'cavalete de obra na borda' },
    { s: 535, lane: 1.74, halfLane: 0.56, label: 'barreira sinalizadora AMC' },
    { s: 775, lane: -1.24, halfLane: 0.54, label: 'cavalete AMC' },
    { s: 1015, lane: 1.74, halfLane: 0.56, label: 'barreira sinalizadora AMC' },
    { s: 1140, lane: -1.18, halfLane: 0.54, label: 'cavalete da travessia' },
    { s: 1205, lane: 1.74, halfLane: 0.56, label: 'barreira da travessia' },
    { s: 1310, lane: -4.46, halfLane: 0.44, label: 'cavalete de evento' },
    { s: 1535, lane: -1.24, halfLane: 0.54, label: 'cavalete da Feirinha' },
    { s: 1690, lane: 1.74, halfLane: 0.56, label: 'barreira sinalizadora AMC' },
  ];

  for (const b of barrierCandidates) {
    if (!canPlaceAtS(b.s, 75)) continue;
    obstacles.push({
      id: `barrier_${nextId++}`,
      type: 'barrier',
      label: b.label,
      s: b.s,
      lane: b.lane,
      halfS: 0.30,
      halfLane: b.halfLane,
      cornerRadius: 0.14,
      height: 0.98,
    });
  }

  return obstacles;
}

function makeBarrierBoardTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f6f8fa';
  ctx.fillRect(0, 0, 256, 128);

  // Listras diagonais de alta visibilidade padrão engenharia de tráfego AMC
  ctx.fillStyle = '#ff5416';
  for (let x = -128; x < 384; x += 56) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 28, 0);
    ctx.lineTo(x - 24, 128);
    ctx.lineTo(x - 52, 128);
    ctx.closePath();
    ctx.fill();
  }

  // Moldura escura e tarja central refletiva
  ctx.strokeStyle = '#1d232a';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 122);

  ctx.fillStyle = 'rgba(20, 26, 32, 0.86)';
  ctx.fillRect(58, 42, 140, 44);
  ctx.strokeStyle = '#ffd24c';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(58, 42, 140, 44);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 21px Archivo, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ATENÇÃO', 128, 65);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeRailBannerTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, '#0c6e52');
  g.addColorStop(0.5, '#128a67');
  g.addColorStop(1, '#0c6e52');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = '#f4c44e';
  ctx.fillRect(0, 0, 256, 6);
  ctx.fillRect(0, 58, 256, 6);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 18px Archivo, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FORTALEZA DE BIKE · GP ORLA', 128, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Constrói as malhas instanciadas leves dos obstáculos estáticos e gradis laterais de corrida,
 * incluindo reação elástica visual (flexão/inclinação) quando um cone/cavalete é atingido.
 */
export function buildCourseObstacles3D({ group, circuit, track }) {
  const obstacles = buildCourseObstacleSpec(circuit);
  const cones = obstacles.filter((o) => o.type === 'cone');
  const barriers = obstacles.filter((o) => o.type === 'barrier');

  const upAxis = new THREE.Vector3(0, 1, 0);
  const m4 = new THREE.Matrix4();
  const qYaw = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const qFinal = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const sc = new THREE.Vector3(1, 1, 1);
  const tiltAxis = new THREE.Vector3(1, 0, 0);

  // Materiais compartilhados de alta leitura contra o asfalto (#383e45) e a ciclovia (#0f8761)
  const rubberMat = track(new THREE.MeshStandardMaterial({ color: '#1a1e24', roughness: 0.88 }));
  const orangeFluoMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff5216',
      emissive: '#d93800',
      emissiveIntensity: 0.14,
      roughness: 0.36,
    })
  );
  const reflectiveWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f6f9fc',
      emissive: '#dce8f2',
      emissiveIntensity: 0.22,
      roughness: 0.24,
    })
  );
  const boardTex = track(makeBarrierBoardTexture());
  const boardMat = track(
    new THREE.MeshStandardMaterial({
      map: boardTex,
      roughness: 0.34,
      metalness: 0.08,
    })
  );
  const frameDarkMat = track(
    new THREE.MeshStandardMaterial({ color: '#222830', roughness: 0.42, metalness: 0.65 })
  );
  const beaconMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffbe3b',
      emissive: '#ff9d14',
      emissiveIntensity: 1.35,
      roughness: 0.2,
    })
  );

  // 1) InstancedMesh de Cones / Balizadores (pivô na base y = 0 para inclinar naturalmente ao toque!)
  let coneBaseInst = null;
  let coneBodyInst = null;
  let coneBandInst = null;
  const coneTransforms = [];

  if (cones.length) {
    const baseGeo = track(new THREE.CylinderGeometry(0.24, 0.26, 0.055, 8));
    baseGeo.translate(0, 0.0275, 0);

    const bodyGeo = track(new THREE.CylinderGeometry(0.058, 0.195, 0.72, 12));
    bodyGeo.translate(0, 0.415, 0);

    // Duas faixas retrorrefletivas mescladas via cilindro escalonado centralizado
    const bandGeo = track(new THREE.CylinderGeometry(0.105, 0.155, 0.28, 12, 1, true));
    bandGeo.translate(0, 0.47, 0);

    coneBaseInst = new THREE.InstancedMesh(baseGeo, rubberMat, cones.length);
    coneBodyInst = new THREE.InstancedMesh(bodyGeo, orangeFluoMat, cones.length);
    coneBandInst = new THREE.InstancedMesh(bandGeo, reflectiveWhiteMat, cones.length);
    coneBodyInst.castShadow = true;
    coneBodyInst.receiveShadow = true;

    cones.forEach((c, idx) => {
      const sm = circuit.sampleAtS(c.s);
      const wx = sm.pos.x + sm.right.x * c.lane;
      const wz = sm.pos.z + sm.right.z * c.lane;
      const yaw = Math.atan2(-sm.tangent.z, sm.tangent.x);
      coneTransforms.push({
        obs: c,
        idx,
        wx,
        wz,
        yaw,
        tangent: sm.tangent.clone(),
        right: sm.right.clone(),
        wobbleTime: -1,
        wobbleAmp: 0,
        wobbleDirS: 1,
        wobbleDirL: 0,
      });

      pos.set(wx, 0.02, wz);
      qYaw.setFromAxisAngle(upAxis, yaw);
      sc.set(1, 1, 1);
      m4.compose(pos, qYaw, sc);
      coneBaseInst.setMatrixAt(idx, m4);
      coneBodyInst.setMatrixAt(idx, m4);
      coneBandInst.setMatrixAt(idx, m4);
    });

    group.add(coneBaseInst, coneBodyInst, coneBandInst);
  }

  // 2) InstancedMesh de Cavaletes Sinalizadores AMC (pés + prancha listrada + luz âmbar)
  let barrierFrameInst = null;
  let barrierBoardInst = null;
  let barrierBeaconInst = null;
  const barrierTransforms = [];

  if (barriers.length) {
    const boardGeo = track(new THREE.BoxGeometry(0.11, 0.48, 1.0));
    boardGeo.translate(0, 0.64, 0);
    const beaconGeo = track(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 10));
    beaconGeo.translate(0, 0.95, 0);
    const footGeo = track(new THREE.BoxGeometry(0.54, 0.09, 1.0));
    footGeo.translate(0, 0.045, 0);

    barrierFrameInst = new THREE.InstancedMesh(footGeo, frameDarkMat, barriers.length);
    barrierBoardInst = new THREE.InstancedMesh(boardGeo, boardMat, barriers.length);
    barrierBeaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, barriers.length);
    barrierBoardInst.castShadow = true;
    barrierBoardInst.receiveShadow = true;

    // Hastes verticais duplas para silhueta vazada autêntica de cavalete
    const postGeo = track(new THREE.BoxGeometry(0.08, 0.88, 0.08));
    postGeo.translate(0, 0.44, 0);
    const barrierPostsInst = new THREE.InstancedMesh(postGeo, frameDarkMat, barriers.length * 2);

    barriers.forEach((b, idx) => {
      const sm = circuit.sampleAtS(b.s);
      const wx = sm.pos.x + sm.right.x * b.lane;
      const wz = sm.pos.z + sm.right.z * b.lane;
      const yaw = Math.atan2(-sm.tangent.z, sm.tangent.x);
      const widthZ = b.halfLane * 2;

      barrierTransforms.push({
        obs: b,
        idx,
        wx,
        wz,
        yaw,
        widthZ,
        wobbleTime: -1,
        wobbleAmp: 0,
      });

      pos.set(wx, 0.02, wz);
      qYaw.setFromAxisAngle(upAxis, yaw);
      sc.set(1, 1, widthZ);
      m4.compose(pos, qYaw, sc);
      barrierFrameInst.setMatrixAt(idx, m4);
      barrierBoardInst.setMatrixAt(idx, m4);

      sc.set(1, 1, 1);
      m4.compose(pos, qYaw, sc);
      barrierBeaconInst.setMatrixAt(idx, m4);

      for (let side = 0; side < 2; side++) {
        const zOff = (side === 0 ? -1 : 1) * (b.halfLane - 0.12);
        pos.set(wx + sm.right.x * zOff, 0.02, wz + sm.right.z * zOff);
        m4.compose(pos, qYaw, sc);
        barrierPostsInst.setMatrixAt(idx * 2 + side, m4);
      }
    });

    group.add(barrierFrameInst, barrierPostsInst, barrierBoardInst, barrierBeaconInst);
  }

  // 3) Gradis metálicos de proteção de prova nos bordos externos das zonas de largada, cruzamentos, Feirinha e chegada
  const railSlots = [];
  const railZones = [
    [20, 128],
    [1105, 1245],
    [1495, 1640],
    [circuit.length - 125, circuit.length - 10],
  ];
  for (const st of circuit.crossStreets || []) {
    railZones.push([st.s - 22, st.s - 7], [st.s + 7, st.s + 22]);
  }

  for (let s = 22; s < circuit.length - 12; s += 3.4) {
    if (isInsideCrossStreetOpening(circuit, s, 1.5)) continue;
    const inZone = railZones.some(([a, b]) => s >= a && s <= b);
    if (!inZone) continue;
    const sm = circuit.sampleAtS(s);
    const yaw = Math.atan2(-sm.tangent.z, sm.tangent.x);
    // Borda costeira (-5.18m) e borda sul (+5.08m) alinhadas ao limite físico CORRIDOR_MIN/MAX_LANE
    for (const laneEdge of [-ROAD_HALF_WIDTH + 0.18, ROAD_HALF_WIDTH - 0.22]) {
      railSlots.push({
        wx: sm.pos.x + sm.right.x * laneEdge,
        wz: sm.pos.z + sm.right.z * laneEdge,
        yaw,
      });
    }
  }

  if (railSlots.length) {
    const railMetalMat = track(
      new THREE.MeshStandardMaterial({ color: '#cfd6dc', roughness: 0.34, metalness: 0.72 })
    );
    const railBannerMat = track(
      new THREE.MeshStandardMaterial({
        map: track(makeRailBannerTexture()),
        roughness: 0.52,
        side: THREE.DoubleSide,
      })
    );

    const topBarGeo = track(new THREE.BoxGeometry(3.15, 0.065, 0.065));
    topBarGeo.translate(0, 0.96, 0);
    const legPostGeo = track(new THREE.BoxGeometry(0.06, 0.98, 0.22));
    legPostGeo.translate(-1.45, 0.49, 0);
    const bannerBoxGeo = track(new THREE.BoxGeometry(2.86, 0.52, 0.025));
    bannerBoxGeo.translate(0, 0.60, 0);

    const railTopInst = new THREE.InstancedMesh(topBarGeo, railMetalMat, railSlots.length);
    const railLegInst = new THREE.InstancedMesh(legPostGeo, railMetalMat, railSlots.length);
    const railBannerInst = new THREE.InstancedMesh(bannerBoxGeo, railBannerMat, railSlots.length);

    sc.set(1, 1, 1);
    railSlots.forEach((r, idx) => {
      pos.set(r.wx, 0.06, r.wz);
      qYaw.setFromAxisAngle(upAxis, r.yaw);
      m4.compose(pos, qYaw, sc);
      railTopInst.setMatrixAt(idx, m4);
      railLegInst.setMatrixAt(idx, m4);
      railBannerInst.setMatrixAt(idx, m4);
    });
    group.add(railTopInst, railLegInst, railBannerInst);
  }

  const byId = new Map();
  coneTransforms.forEach((ct) => byId.set(ct.obs.id, { kind: 'cone', ref: ct }));
  barrierTransforms.forEach((bt) => byId.set(bt.obs.id, { kind: 'barrier', ref: bt }));

  function notifyObstacleHit(obstacleId, normalS = -1, normalLane = 0, intensity = 0.6) {
    const entry = byId.get(obstacleId);
    if (!entry) return;
    entry.ref.wobbleTime = 0;
    entry.ref.wobbleAmp = Math.min(1, 0.35 + intensity * 0.65);
    // O obstáculo inclina na direção OPOSTA à normal aplicada no ciclista
    entry.ref.wobbleDirS = -normalS;
    entry.ref.wobbleDirL = -normalLane;
  }

  let clock = 0;
  function update(dt) {
    clock += dt;
    // Pulso luminoso sutil nos sinalizadores âmbar dos cavaletes AMC
    beaconMat.emissiveIntensity = 0.95 + 0.65 * (0.5 + 0.5 * Math.sin(clock * 6.5));

    let conesDirty = false;
    for (const ct of coneTransforms) {
      if (ct.wobbleTime < 0) continue;
      ct.wobbleTime += dt;
      const t = ct.wobbleTime;
      if (t > 0.95) {
        ct.wobbleTime = -1;
        pos.set(ct.wx, 0.02, ct.wz);
        qYaw.setFromAxisAngle(upAxis, ct.yaw);
        sc.set(1, 1, 1);
        m4.compose(pos, qYaw, sc);
      } else {
        // Balizador flexível: inclina até ~32° no sentido do golpe e retorna amortecido
        const env = Math.exp(-t * 5.2) * Math.sin(t * 17.5);
        const ang = env * 0.56 * ct.wobbleAmp;
        // No espaço local do cone (+X = +tangent, +Z = +right):
        // rotação em torno de (-dirL, 0, dirS) inclina o topo (+Y) para (+dirS, 0, +dirL)
        tiltAxis.set(ct.wobbleDirL, 0, -ct.wobbleDirS);
        if (tiltAxis.lengthSq() < 1e-4) tiltAxis.set(0, 0, -1);
        else tiltAxis.normalize();

        qYaw.setFromAxisAngle(upAxis, ct.yaw);
        qTilt.setFromAxisAngle(tiltAxis, ang);
        qFinal.multiplyMatrices(qYaw, qTilt);
        pos.set(ct.wx, 0.02, ct.wz);
        sc.set(1, 1, 1);
        m4.compose(pos, qFinal, sc);
      }
      coneBodyInst.setMatrixAt(ct.idx, m4);
      coneBandInst.setMatrixAt(ct.idx, m4);
      conesDirty = true;
    }
    if (conesDirty) {
      coneBodyInst.instanceMatrix.needsUpdate = true;
      coneBandInst.instanceMatrix.needsUpdate = true;
    }

    let barriersDirty = false;
    for (const bt of barrierTransforms) {
      if (bt.wobbleTime < 0) continue;
      bt.wobbleTime += dt;
      const t = bt.wobbleTime;
      qYaw.setFromAxisAngle(upAxis, bt.yaw);
      if (t > 0.65) {
        bt.wobbleTime = -1;
        pos.set(bt.wx, 0.02, bt.wz);
        sc.set(1, 1, bt.widthZ);
        m4.compose(pos, qYaw, sc);
      } else {
        const shake = Math.exp(-t * 7.5) * Math.sin(t * 26.0) * 0.14 * bt.wobbleAmp;
        tiltAxis.set(0, 0, 1);
        qTilt.setFromAxisAngle(tiltAxis, shake);
        qFinal.multiplyMatrices(qYaw, qTilt);
        pos.set(bt.wx, 0.02, bt.wz);
        sc.set(1, 1, bt.widthZ);
        m4.compose(pos, qFinal, sc);
      }
      barrierBoardInst.setMatrixAt(bt.idx, m4);
      barriersDirty = true;
    }
    if (barriersDirty) {
      barrierBoardInst.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    obstacles,
    notifyObstacleHit,
    update,
  };
}
